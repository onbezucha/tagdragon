// @vitest-environment jsdom
// ─── GROUPED PIVOT TESTS ───────────────────────────────────────────────────────
// Unit tests for the 8 pivot dimensions in grouped-pivot.ts.
// Pure functions — no DOM mocking needed.

import { describe, it, expect } from 'vitest';
import type { ParsedRequest } from '@/types/request';
import { pivotRequests, type PivotDimension } from '@/panel/views/grouped-pivot';

// ─── HELPERS ──────────────────────────────────────────────────────────────────

let _idCounter = 0;

function makeRequest(overrides: Partial<ParsedRequest> = {}): ParsedRequest {
  const id = ++_idCounter;
  return {
    id,
    provider: 'GA4',
    color: '#e37400',
    url: 'https://www.google-analytics.com/g/collect',
    method: 'GET',
    status: 200,
    timestamp: new Date().toISOString(),
    duration: 100,
    size: 100,
    allParams: {},
    decoded: {},
    postBody: null,
    ...overrides,
  };
}

// ─── pivotRequests dispatch ───────────────────────────────────────────────────

describe('pivotRequests', () => {
  it('dispatches all 8 dimensions without throwing', () => {
    const requests = [makeRequest({ provider: 'GA4' }), makeRequest({ provider: 'Meta Pixel' })];
    const dims: PivotDimension[] = [
      'tool',
      'consent',
      'eventName',
      'page',
      'dataLayer',
      'endpoint',
      'cookie',
      'identity',
    ];
    for (const dim of dims) {
      expect(() => pivotRequests(requests, dim)).not.toThrow();
      const groups = pivotRequests(requests, dim);
      expect(Array.isArray(groups)).toBe(true);
    }
  });

  it('returns empty array for empty request list', () => {
    expect(pivotRequests([], 'tool')).toEqual([]);
    expect(pivotRequests([], 'consent')).toEqual([]);
  });
});

// ─── pivotByTool ──────────────────────────────────────────────────────────────

describe('pivotByTool', () => {
  it('groups by provider and sorts by count desc', () => {
    const requests = [
      makeRequest({ provider: 'GA4' }),
      makeRequest({ provider: 'GA4' }),
      makeRequest({ provider: 'Meta Pixel' }),
    ];
    const groups = pivotRequests(requests, 'tool');
    expect(groups.length).toBe(2);
    expect(groups[0].key).toBe('GA4');
    expect(groups[0].count).toBe(2);
    expect(groups[1].key).toBe('Meta Pixel');
    expect(groups[1].count).toBe(1);
  });

  it('falls back to "Unknown" when provider is empty string', () => {
    const groups = pivotRequests([makeRequest({ provider: '' })], 'tool');
    expect(groups[0].key).toBe('Unknown');
    expect(groups[0].label).toBe('Unknown');
  });

  it('preserves all requests in each group', () => {
    const r1 = makeRequest({ provider: 'GA4' });
    const r2 = makeRequest({ provider: 'GA4' });
    const groups = pivotRequests([r1, r2], 'tool');
    expect(groups[0].requests).toHaveLength(2);
    expect(groups[0].requests[0].id).toBe(r1.id);
    expect(groups[0].requests[1].id).toBe(r2.id);
  });
});

// ─── pivotByConsent (fallback) ────────────────────────────────────────────────

describe('pivotByConsent', () => {
  it('returns a single "Unknown consent state" group when requests exist', () => {
    const requests = [makeRequest(), makeRequest(), makeRequest()];
    const groups = pivotRequests(requests, 'consent');
    expect(groups.length).toBe(1);
    expect(groups[0].key).toBe('unknown');
    expect(groups[0].label).toBe('Unknown consent state');
    expect(groups[0].count).toBe(3);
  });

  it('returns empty array when there are no requests', () => {
    expect(pivotRequests([], 'consent')).toEqual([]);
  });

  it('includes metadata explaining fallback', () => {
    const groups = pivotRequests([makeRequest()], 'consent');
    expect(groups[0].metadata).toBeDefined();
    expect(groups[0].metadata?.reason).toContain('Consent data unavailable');
  });
});

// ─── pivotByEventName ─────────────────────────────────────────────────────────

describe('pivotByEventName', () => {
  it('groups by _eventName with count-desc sort', () => {
    const requests = [
      makeRequest({ _eventName: 'page_view' }),
      makeRequest({ _eventName: 'page_view' }),
      makeRequest({ _eventName: 'click' }),
    ];
    const groups = pivotRequests(requests, 'eventName');
    expect(groups[0].key).toBe('page_view');
    expect(groups[0].count).toBe(2);
    expect(groups[1].key).toBe('click');
  });

  it('groups untagged requests into "(no event)"', () => {
    const groups = pivotRequests([makeRequest()], 'eventName');
    expect(groups[0].key).toBe('(no event)');
    expect(groups[0].label).toBe('(no event)');
  });
});

// ─── pivotByPage ─────────────────────────────────────────────────────────────

describe('pivotByPage', () => {
  it('groups by _pageNavId with chronological order preserved', () => {
    const requests = [
      makeRequest({ _pageNavId: 'nav-2', _pageUrl: 'https://example.com/b' }),
      makeRequest({ _pageNavId: 'nav-1', _pageUrl: 'https://example.com/a' }),
      makeRequest({ _pageNavId: 'nav-1', _pageUrl: 'https://example.com/a' }),
    ];
    const groups = pivotRequests(requests, 'page');
    expect(groups.length).toBe(2);
    // nav-2 first-seen at index 0, nav-1 first-seen at index 1 → nav-2 comes first
    expect(groups[0].key).toBe('nav-2');
    expect(groups[1].key).toBe('nav-1');
  });

  it('labels each group with the first request _pageUrl', () => {
    const groups = pivotRequests(
      [makeRequest({ _pageNavId: 'n1', _pageUrl: 'https://foo.com/x' })],
      'page'
    );
    expect(groups[0].label).toBe('https://foo.com/x');
  });

  it('falls back to "Unknown page" label when _pageUrl missing', () => {
    const groups = pivotRequests([makeRequest({ _pageNavId: 'n1' })], 'page');
    expect(groups[0].label).toBe('Unknown page');
  });

  it('groups requests without _pageNavId under "unknown" key', () => {
    const groups = pivotRequests([makeRequest()], 'page');
    expect(groups[0].key).toBe('unknown');
  });
});

// ─── pivotByDataLayer ────────────────────────────────────────────────────────

describe('pivotByDataLayer', () => {
  it('separates requests with and without _triggeringPush', () => {
    const withPush = makeRequest({ _triggeringPush: { event: 'page_view' } });
    const withoutPush = makeRequest();
    const groups = pivotRequests([withPush, withoutPush], 'dataLayer');
    expect(groups.length).toBe(2);
    const triggered = groups.find((g) => g.key === 'triggered');
    const notTriggered = groups.find((g) => g.key === 'not-triggered');
    expect(triggered?.requests[0].id).toBe(withPush.id);
    expect(notTriggered?.requests[0].id).toBe(withoutPush.id);
  });

  it('omits empty groups', () => {
    const groups = pivotRequests([makeRequest()], 'dataLayer');
    expect(groups.some((g) => g.key === 'triggered')).toBe(false);
  });
});

// ─── pivotByEndpoint ──────────────────────────────────────────────────────────

describe('pivotByEndpoint', () => {
  it('groups by hostname', () => {
    const requests = [
      makeRequest({ url: 'https://www.google-analytics.com/g/collect?v=2' }),
      makeRequest({ url: 'https://www.googletagmanager.com/gtm.js?id=1' }),
      makeRequest({ url: 'https://www.google-analytics.com/g/collect?v=3' }),
    ];
    const groups = pivotRequests(requests, 'endpoint');
    expect(groups.length).toBe(2);
    expect(groups[0].key).toBe('www.google-analytics.com');
    expect(groups[0].count).toBe(2);
  });

  it('falls back to "invalid" key when URL parsing fails', () => {
    const groups = pivotRequests([makeRequest({ url: 'not-a-valid-url' })], 'endpoint');
    expect(groups[0].key).toBe('invalid');
  });
});

// ─── pivotByCookie (fallback) ─────────────────────────────────────────────────

describe('pivotByCookie', () => {
  it('returns a single placeholder group', () => {
    const groups = pivotRequests([makeRequest(), makeRequest()], 'cookie');
    expect(groups.length).toBe(1);
    expect(groups[0].key).toBe('unavailable');
    expect(groups[0].label).toBe('Cookie data not available');
    expect(groups[0].metadata?.reason).toContain('Cookie data not extracted');
  });

  it('returns empty array for empty input', () => {
    expect(pivotRequests([], 'cookie')).toEqual([]);
  });
});

// ─── pivotByIdentity ─────────────────────────────────────────────────────────

describe('pivotByIdentity', () => {
  it('separates by _hasUserId flag', () => {
    const withId = makeRequest({ _hasUserId: true });
    const withoutId = makeRequest({ _hasUserId: false });
    const groups = pivotRequests([withId, withoutId], 'identity');
    const withGroup = groups.find((g) => g.key === 'with-user-id');
    const withoutGroup = groups.find((g) => g.key === 'without-user-id');
    expect(withGroup?.requests[0].id).toBe(withId.id);
    expect(withoutGroup?.requests[0].id).toBe(withoutId.id);
  });

  it('treats undefined _hasUserId as without-user-id', () => {
    const groups = pivotRequests([makeRequest()], 'identity');
    expect(groups[0].key).toBe('without-user-id');
  });
});
