// ─── CONSENT TIMELINE (Phase 4) ───────────────────────────────────────────────
// Snapshot store mapping page navigations to consent states captured at the
// moment the navigation event fired. Powers the `consent` pivot in the
// GroupedView — requests group by the consent state that was active when
// they were captured.
//
// Design:
//  - Snapshots are captured ON EVERY PAGE NAVIGATION via
//    `recordConsentForNav()` (called from `receivePageNavigation` in
//    `network-controller.ts`). The actual read of consent state is async
//    (chrome.devtools.inspectedWindow.eval) so the store accepts snapshots
//    by ID with deferred `consent` data — once the eval resolves we
//    patch the snapshot with the real data and notify reindex subscribers.
//  - Each snapshot carries `navId` (maps to ParsedRequest._pageNavId) and
//    `timestamp` (request timestamps compare lexicographically to it).
//  - Queries:
//      - `getConsentByNavId(navId)` → snapshot for that specific page
//      - `getConsentAtTime(timestamp)` → latest snapshot whose timestamp ≤ request.timestamp
//
// Why two methods:
//   - `getConsentByNavId` is precise (a request knows which nav it belongs to
//     via `_pageNavId`). The GroupedView pivot uses this in `request` row
//     correlation (Phase 4.3).
//   - `getConsentAtTime` is a fallback for sessions where the panel is
//     mounted before navigations arrive, or for late-arriving requests that
//     fall in a navigation gap.
//
// Lifecycle: in-memory only (session-scoped). Same model as request list —
// when the user clears via `clearConsentTimeline()`, the store is empty.
//
// Testability: the store is pure data (no Chrome API). The async eval is
// encapsulated in `captureConsentSnapshot()` which is a thin wrapper
// around the injected `Evaluator`. Tests inject a mock Evaluator.

import type { ConsentData } from '@/types/consent';
import { GET_CONSENT_DATA_SCRIPT } from '@/shared/cmp-detection';

// ─── TYPES ────────────────────────────────────────────────────────────────────

/**
 * A single consent snapshot bound to a page navigation. Once `data` is
 * populated by the async evaluator, `status` flips to `'captured'`. While
 * the eval is in flight, the snapshot stays in `'pending'` so callers can
 * distinguish "we have a snapshot, but no data yet" from "no snapshot".
 */
export interface ConsentSnapshot {
  /** Page navigation ID (string for DOM dataset compat). */
  readonly navId: string;
  /** URL of the navigated page (mutable — may update on post-redirect re-snap). */
  url: string;
  /** ISO 8601 timestamp of the navigation event. Used for time-range queries. */
  readonly timestamp: string;
  /** Consent state captured. `null` while in `'pending'` status. */
  data: ConsentData | null;
  /** `'pending'` until the eval resolves, then `'captured'` / `'failed'`. */
  status: 'pending' | 'captured' | 'failed';
}

/**
 * Async evaluator that captures a consent snapshot from the inspected page.
 * Production code injects the wrapper around
 * `chrome.devtools.inspectedWindow.eval(GET_CONSENT_DATA_SCRIPT, ...)`.
 * Tests inject a synchronous stub.
 */
export type ConsentEvaluator = (navId: string) => Promise<ConsentData | null>;

// ─── STORE ────────────────────────────────────────────────────────────────────

/**
 * In-memory store of consent snapshots keyed by `navId` and indexed
 * chronologically for `getConsentAtTime()` lookups. The chronological
 * index is rebuilt on writes (sweep over the map) — kept simple because
 * the snapshot count is bounded by the navigation count of a session
 * (typically <100).
 *
 * Subscribers fire on any successful `record*` write so other modules
 * (e.g. request indexer in Phase 4.3) can re-correlate.
 */
let _snapshots: ConsentSnapshot[] = [];
let _indexByNavId = new Map<string, ConsentSnapshot>();

const _subscribers = new Set<
  (reason: 'recorded' | 'data-resolved' | 'cleared', navId?: string) => void
>();

/**
 * Returns the snapshot for a given navId, or null when the panel never
 * saw the navigation or the snapshot was cleared. Pure read — no side
 * effects, safe to call from anywhere.
 */
export function getConsentByNavId(navId: string): ConsentSnapshot | null {
  return _indexByNavId.get(navId) ?? null;
}

/**
 * Returns the latest snapshot whose `timestamp <= {timestamp}`. Returns
 * `null` when no snapshot has been captured yet (e.g. first request of the
 * session before the initial navigation). Used as a fallback path when the
 * pivot needs to correlate a request without a `_pageNavId` (legacy
 * requests from before nav tracking was added).
 */
export function getConsentAtTime(timestamp: string): ConsentSnapshot | null {
  let latest: ConsentSnapshot | null = null;
  for (const snap of _snapshots) {
    if (snap.timestamp > timestamp) continue; // not yet — skip
    if (snap.status !== 'captured') continue; // never store has race-y data
    if (latest === null || snap.timestamp > latest.timestamp) {
      latest = snap;
    }
  }
  return latest;
}

/**
 * Returns all captured snapshots in chronological order. Used by tests
 * and (potentially) by export features later.
 */
export function getAllConsentSnapshots(): readonly ConsentSnapshot[] {
  return _snapshots;
}

/**
 * Returns the count of snapshots currently held — exposed for tests and
 * for status-bar counters in follow-ups.
 */
export function getConsentSnapshotCount(): number {
  return _snapshots.length;
}

// ─── WRITES ───────────────────────────────────────────────────────────────────

/**
 * Records a fresh 'pending' snapshot for a navigation. Called from
 * `network-controller.ts:receivePageNavigation()` immediately. The actual
 * consent data lands later via `resolveConsentData()` once the evaluator
 * promise resolves.
 *
 * If a snapshot already exists for `navId`, we replace it (rare — happens
 * when a reload fires without clearing state). The replacement keeps the
 * original timestamp so chronology is preserved.
 */
export function recordConsentPending(navId: string, url: string, timestamp: string): void {
  const existing = _indexByNavId.get(navId);
  if (existing) {
    // Keep timestamp/url from the existing record, but flip back to pending
    // so callers can re-subscribe to the resolution. Only url is allowed
    // to update (post-redirect URL).
    existing.url = url;
    existing.data = null;
    existing.status = 'pending';
    notifySubscribers('recorded', navId);
    return;
  }

  const snap: ConsentSnapshot = {
    navId,
    url,
    timestamp,
    data: null,
    status: 'pending',
  };
  _snapshots.push(snap);
  _indexByNavId.set(navId, snap);
  _snapshots.sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1));
  // Rebuild index after sort so values stay canonical.
  _indexByNavId = new Map(_snapshots.map((s) => [s.navId, s]));
  notifySubscribers('recorded', navId);
}

/**
 * Resolves a pending snapshot with real consent data, or marks it as
 * `failed` when the eval returns null/error. No-op if the navId has no
 * pending snapshot (the page was cleared in the meantime).
 */
export function resolveConsentData(navId: string, data: ConsentData | null): void {
  const snap = _indexByNavId.get(navId);
  if (!snap || snap.status !== 'pending') return;

  if (data) {
    snap.data = data;
    snap.status = 'captured';
  } else {
    snap.status = 'failed';
  }
  notifySubscribers('data-resolved', navId);
}

/**
 * Marks a pending snapshot as failed without a reason. Convenience wrapper
 * around `resolveConsentData(navId, null)`.
 */
export function failConsentSnapshot(navId: string): void {
  resolveConsentData(navId, null);
}

// ─── SUBSCRIPTIONS ────────────────────────────────────────────────────────────

/**
 * Subscribes to store mutations. The callback receives a coarse reason
 * plus the navId for `'recorded'` and `'data-resolved'` events (omit for
 * `'cleared'` since the wipe applies to all snapshots).
 *
 * Used in Phase 4.3 to trigger `indexRequest()` re-correlation when a
 * late snapshot resolves with data we already routed requests to
 * 'unknown'.
 */
export function subscribeConsentTimeline(
  cb: (reason: 'recorded' | 'data-resolved' | 'cleared', navId?: string) => void
): () => void {
  _subscribers.add(cb);
  return () => _subscribers.delete(cb);
}

function notifySubscribers(reason: 'recorded' | 'data-resolved' | 'cleared', navId?: string): void {
  for (const cb of _subscribers) {
    try {
      cb(reason, navId);
    } catch {
      // Subscriber errors must never break the timeline write.
    }
  }
}

// ─── ASYNC WRAPPER ────────────────────────────────────────────────────────────

/**
 * Async helper that pairs `recordConsentPending` with an async evaluator
 * (production: `chrome.devtools.inspectedWindow.eval`; tests: a sync stub).
 *
 * Call site:
 *   captureConsentSnapshot(eval, navId, url, timestamp)
 *     .then(() => /* snapshot written + data resolved *\/)
 *
 * Internally:
 *   1. record a 'pending' snapshot immediately (UI can see the navId)
 *   2. call the evaluator
 *   3. on success → resolveConsentData(snap.navId, data)
 *   4. on error/throw → resolveConsentData(snap.navId, null) → status = 'failed'
 *
 * Errors from the evaluator are intentionally swallowed: a failed consent
 * read must not break page navigation handling. The failure surface is
 * the snapshot's `status === 'failed'` field, which the pivot reads to
 * bucket requests into the "Consent unknown" group.
 */
export async function captureConsentSnapshot(
  evaluator: ConsentEvaluator,
  navId: string,
  url: string,
  timestamp: string
): Promise<void> {
  recordConsentPending(navId, url, timestamp);
  try {
    const data = await evaluator(navId);
    resolveConsentData(navId, data);
  } catch {
    resolveConsentData(navId, null);
  }
}

// ─── DEFAULT EVALUATOR (Chrome DevTools bridge) ────────────────────────────────

/**
 * Production evaluator — wraps `chrome.devtools.inspectedWindow.eval()` to
 * read the live consent state from the inspected page. Returns the parsed
 * `ConsentData`, or `null` if the eval fails (defensive — Chrome API can
 * throw when the page is being navigated or scripts are restricted).
 *
 * Tested in production only; the timeline store itself is unit-tested with
 * a stub evaluator injected via `captureConsentSnapshot(evaluator, ...)`.
 */
export function defaultConsentEvaluator(): Promise<ConsentData | null> {
  return new Promise((resolve) => {
    chrome.devtools.inspectedWindow.eval(GET_CONSENT_DATA_SCRIPT, (result: unknown) => {
      // The script returns null/false on failure or `consentData` on success.
      if (!result || typeof result !== 'object') {
        resolve(null);
        return;
      }
      resolve(result as ConsentData);
    });
  });
}

// ─── CLEAR ────────────────────────────────────────────────────────────────────

/**
 * Wipes the timeline. Called from `Clear all data` (already wired up to
 * wipe requests / pushes) so consent history is consistent with request
 * history. After clearing, all pivots collapse into `'Consent unknown'`.
 */
export function clearConsentTimeline(): void {
  _snapshots = [];
  _indexByNavId = new Map();
  notifySubscribers('cleared');
}

// ─── TEST HOOKS ───────────────────────────────────────────────────────────────
// (Don't use in production — these reset internal state for test isolation.)

/**
 * Test-only: forcibly reset the module without firing subscribers. Lets
 * each test start from a clean slate without leaking prior state.
 */
export function _resetConsentTimelineForTests(): void {
  _snapshots = [];
  _indexByNavId = new Map();
  _subscribers.clear();
}
