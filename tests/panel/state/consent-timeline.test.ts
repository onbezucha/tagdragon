// @vitest-environment jsdom
// ─── CONSENT TIMELINE STORE TESTS ──────────────────────────────────────────────
// Pure unit tests for the snapshot store (no Chrome API). The store is the
// data backbone of the Phase 4 `consent` pivot.

import { describe, it, expect, beforeEach } from 'vitest';
import {
  recordConsentPending,
  resolveConsentData,
  failConsentSnapshot,
  captureConsentSnapshot,
  getConsentByNavId,
  getConsentAtTime,
  getAllConsentSnapshots,
  getConsentSnapshotCount,
  subscribeConsentTimeline,
  clearConsentTimeline,
  _resetConsentTimelineForTests,
} from '@/panel/state/consent-timeline';
import type { ConsentData } from '@/types/consent';

// ─── HELPERS ──────────────────────────────────────────────────────────────────

function makeConsent(overrides: Partial<ConsentData> = {}): ConsentData {
  return {
    cmp: { name: 'OneTrust', type: 'onetrust', isActive: true, hasTCF: false },
    categories: [],
    googleConsentMode: {
      ad_storage: 'granted',
      analytics_storage: 'granted',
    },
    tcf: null,
    timestamp: new Date().toISOString(),
    source: 'api',
    ...overrides,
  };
}

beforeEach(() => {
  _resetConsentTimelineForTests();
});

// ─── READS / WRITES ───────────────────────────────────────────────────────────

describe('recordConsentPending + resolveConsentData', () => {
  it('stores a pending snapshot and resolves to captured', () => {
    recordConsentPending('nav-1', 'https://example.com/', '2025-01-01T10:00:00.000Z');

    const snap = getConsentByNavId('nav-1');
    expect(snap).not.toBeNull();
    expect(snap?.status).toBe('pending');
    expect(snap?.data).toBeNull();
    expect(snap?.url).toBe('https://example.com/');
    expect(snap?.timestamp).toBe('2025-01-01T10:00:00.000Z');

    resolveConsentData('nav-1', makeConsent());
    const resolved = getConsentByNavId('nav-1');
    expect(resolved?.status).toBe('captured');
    expect(resolved?.data?.googleConsentMode?.ad_storage).toBe('granted');
  });

  it('sorts snapshots chronologically by timestamp on write', () => {
    recordConsentPending('a', 'https://a/', '2025-01-01T10:00:00.000Z');
    recordConsentPending('b', 'https://b/', '2025-01-01T09:00:00.000Z'); // earlier!
    recordConsentPending('c', 'https://c/', '2025-01-01T11:00:00.000Z');

    const all = getAllConsentSnapshots();
    expect(all.map((s) => s.navId)).toEqual(['b', 'a', 'c']);
    // navId index is rebuilt after sort, so lookups remain canonical:
    expect(getConsentByNavId('b')?.navId).toBe('b');
  });

  it('replace existing snapshot keeps timestamp from the original', () => {
    // A reload (same navId) updates URL+resets status but keeps the original
    // timestamp so chronology stays stable.
    recordConsentPending('nav-1', 'https://example.com/v1', '2025-01-01T10:00:00.000Z');
    resolveConsentData('nav-1', makeConsent());

    // Reload — same navId
    recordConsentPending('nav-1', 'https://example.com/v2', '2025-01-01T10:05:00.000Z');
    const snap = getConsentByNavId('nav-1');
    expect(snap?.url).toBe('https://example.com/v2');
    expect(snap?.timestamp).toBe('2025-01-01T10:00:00.000Z'); // unchanged
    expect(snap?.status).toBe('pending');
  });

  it('ignore resolve for unknown navId (snapshot was cleared meanwhile)', () => {
    resolveConsentData('nonexistent', makeConsent());
    expect(getConsentByNavId('nonexistent')).toBeNull();
  });
});

// ─── TIME-BASED QUERIES ───────────────────────────────────────────────────────

describe('getConsentAtTime', () => {
  it('returns null when no snapshot exists', () => {
    expect(getConsentAtTime('2025-01-01T10:00:00.000Z')).toBeNull();
  });

  it('returns the snapshot whose timestamp <= request timestamp', () => {
    recordConsentPending('a', 'https://a/', '2025-01-01T08:00:00.000Z');
    resolveConsentData('a', makeConsent());
    recordConsentPending('b', 'https://b/', '2025-01-01T10:00:00.000Z');
    resolveConsentData('b', makeConsent());

    // Request at 10:30 → snapshot from "b" (10:00) is the latest ≤10:30
    const matched = getConsentAtTime('2025-01-01T10:30:00.000Z');
    expect(matched?.navId).toBe('b');
  });

  it('skips snapshots whose status is not captured (pending/failed)', () => {
    recordConsentPending('a', 'https://a/', '2025-01-01T08:00:00.000Z');
    // Do NOT resolve — stays 'pending'
    recordConsentPending('b', 'https://b/', '2025-01-01T10:00:00.000Z');
    resolveConsentData('b', makeConsent());

    // Looking for snapshot at 10:30 → b (captured) wins, a (pending) ignored
    expect(getConsentAtTime('2025-01-01T10:30:00.000Z')?.navId).toBe('b');
  });

  it('returns null when no captured snapshot is ≤ the timestamp', () => {
    recordConsentPending('a', 'https://a/', '2025-01-01T08:00:00.000Z');
    resolveConsentData('a', makeConsent());

    // Request at 06:00 — too early for any snapshot
    expect(getConsentAtTime('2025-01-01T06:00:00.000Z')).toBeNull();
  });
});

// ─── FAILURE PATH ────────────────────────────────────────────────────────────

describe('failConsentSnapshot', () => {
  it('marks a pending snapshot as failed (status flips, data stays null)', () => {
    recordConsentPending('nav-1', 'url', '2025-01-01T10:00:00.000Z');
    failConsentSnapshot('nav-1');

    const snap = getConsentByNavId('nav-1');
    expect(snap?.status).toBe('failed');
    expect(snap?.data).toBeNull();
  });

  it('null data via resolveConsentData also flips to failed', () => {
    recordConsentPending('nav-1', 'url', '2025-01-01T10:00:00.000Z');
    resolveConsentData('nav-1', null);
    expect(getConsentByNavId('nav-1')?.status).toBe('failed');
  });
});

// ─── ASYNC WRAPPER ────────────────────────────────────────────────────────────

describe('captureConsentSnapshot', () => {
  it('records pending → evaluates → resolves with data', async () => {
    const data = makeConsent();
    const evaluator = vi.fn().mockResolvedValue(data);
    await captureConsentSnapshot(evaluator, 'nav-1', 'url', '2025-01-01T10:00:00.000Z');
    expect(evaluator).toHaveBeenCalledWith('nav-1');
    const snap = getConsentByNavId('nav-1');
    expect(snap?.status).toBe('captured');
    expect(snap?.data).toBe(data);
  });

  it('swallows evaluator errors → status=failed', async () => {
    const evaluator = vi.fn().mockRejectedValue(new Error('eval broken'));
    await captureConsentSnapshot(evaluator, 'nav-1', 'url', '2025-01-01T10:00:00.000Z');
    expect(getConsentByNavId('nav-1')?.status).toBe('failed');
  });
});

// ─── SUBSCRIPTIONS ────────────────────────────────────────────────────────────

describe('subscribeConsentTimeline', () => {
  it('fires on record with navId', () => {
    const events: Array<{ reason: string; navId?: string }> = [];
    subscribeConsentTimeline((reason, navId) => events.push({ reason, navId }));

    recordConsentPending('nav-1', 'url', 'ts');
    expect(events).toEqual([{ reason: 'recorded', navId: 'nav-1' }]);
  });

  it('fires on data-resolved with navId (and not on null-data resolve to failed)', () => {
    const events: Array<{ reason: string; navId?: string }> = [];
    subscribeConsentTimeline((reason, navId) => events.push({ reason, navId }));

    recordConsentPending('nav-1', 'url', 'ts');
    resolveConsentData('nav-1', makeConsent());
    expect(events.map((e) => `${e.reason}${e.navId ? `(${e.navId})` : ''}`)).toEqual([
      'recorded(nav-1)',
      'data-resolved(nav-1)',
    ]);
  });

  it('unsubscribe stops further events', () => {
    const cb = vi.fn();
    const unsub = subscribeConsentTimeline(cb);
    unsub();

    recordConsentPending('nav-1', 'url', 'ts');
    resolveConsentData('nav-1', makeConsent());
    expect(cb).not.toHaveBeenCalled();
  });

  it('subscriber exceptions do not break the timeline write', () => {
    subscribeConsentTimeline(() => {
      throw new Error('bad subscriber');
    });
    expect(() => recordConsentPending('nav-1', 'url', 'ts')).not.toThrow();
    expect(getConsentByNavId('nav-1')).not.toBeNull();
  });
});

// ─── CLEAR ────────────────────────────────────────────────────────────────────

describe('clearConsentTimeline', () => {
  it('wipes all snapshots and fires the cleared event', () => {
    recordConsentPending('a', 'url', 'ts');
    recordConsentPending('b', 'url', 'ts');
    expect(getConsentSnapshotCount()).toBe(2);

    const events: string[] = [];
    subscribeConsentTimeline((reason) => events.push(reason));
    clearConsentTimeline();

    expect(getConsentSnapshotCount()).toBe(0);
    expect(getConsentByNavId('a')).toBeNull();
    expect(events).toContain('cleared');
  });
});
