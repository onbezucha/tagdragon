// ─── GROUPED PIVOT ────────────────────────────────────────────────────────────
// Pivot dimensions and pivotRequests() — pure functions that group ParsedRequest[]
// into GroupNode[] for the GroupedView. No DOM access here.

import type { ParsedRequest } from '@/types/request';

export type PivotDimension =
  | 'tool'
  | 'consent'
  | 'eventName'
  | 'page'
  | 'dataLayer'
  | 'endpoint'
  | 'cookie'
  | 'identity';

export interface GroupNode {
  key: string;
  label: string;
  count: number;
  requests: ParsedRequest[];
  metadata?: Record<string, unknown>;
}

/** Stable sort comparator — descending by count, then by label for determinism. */
function sortByCountDesc(a: GroupNode, b: GroupNode): number {
  if (b.count !== a.count) return b.count - a.count;
  return a.label.localeCompare(b.label);
}

// ─── INDIVIDUAL PIVOTS ────────────────────────────────────────────────────────

/** Group by provider (e.g. "GA4", "Meta Pixel"). Sorted by count desc. */
function pivotByTool(requests: ParsedRequest[]): GroupNode[] {
  const groups = new Map<string, ParsedRequest[]>();
  for (const req of requests) {
    const key = req.provider || 'Unknown';
    const list = groups.get(key) ?? [];
    list.push(req);
    groups.set(key, list);
  }
  const nodes: GroupNode[] = [];
  for (const [key, list] of groups) {
    nodes.push({ key, label: key, count: list.length, requests: list });
  }
  return nodes.sort(sortByCountDesc);
}

/**
 * Consent pivot — graceful fallback MVP.
 * There is currently no consent timeline infrastructure in the panel
 * (no snapshot capture in src/panel/components/consent-panel.ts).
 * Until a timeline exists, all requests land in a single "Unknown" group.
 */
function pivotByConsent(requests: ParsedRequest[]): GroupNode[] {
  if (requests.length === 0) return [];
  return [
    {
      key: 'unknown',
      label: 'Unknown consent state',
      count: requests.length,
      requests: [...requests],
      metadata: {
        reason: 'Consent data unavailable (no timeline)',
        note: 'Consent timeline not yet implemented — see Phase 2 risk note.',
      },
    },
  ];
}

/** Group by _eventName. Untagged requests land in "(no event)". Sorted by count desc. */
function pivotByEventName(requests: ParsedRequest[]): GroupNode[] {
  const groups = new Map<string, ParsedRequest[]>();
  for (const req of requests) {
    const key = req._eventName || '(no event)';
    const list = groups.get(key) ?? [];
    list.push(req);
    groups.set(key, list);
  }
  const nodes: GroupNode[] = [];
  for (const [key, list] of groups) {
    nodes.push({ key, label: key, count: list.length, requests: list });
  }
  return nodes.sort(sortByCountDesc);
}

/**
 * Group by page navigation. Chronological order is preserved (groups appear in
 * the order they were first encountered — matches arrival order of the first
 * request in each page).
 */
function pivotByPage(requests: ParsedRequest[]): GroupNode[] {
  const groups = new Map<string, ParsedRequest[]>();
  const firstSeen = new Map<string, number>();
  for (let i = 0; i < requests.length; i++) {
    const req = requests[i];
    const key = req._pageNavId || 'unknown';
    const list = groups.get(key) ?? [];
    list.push(req);
    groups.set(key, list);
    if (!firstSeen.has(key)) firstSeen.set(key, i);
  }
  const nodes: GroupNode[] = [];
  for (const [key, list] of groups) {
    // Label = first request's _pageUrl, or "Unknown page"
    const label = list[0]?._pageUrl ?? 'Unknown page';
    nodes.push({ key, label, count: list.length, requests: list });
  }
  // Sort by first-seen index to preserve chronological order
  return nodes.sort((a, b) => (firstSeen.get(a.key) ?? 0) - (firstSeen.get(b.key) ?? 0));
}

/** Group by whether the request was triggered by a dataLayer push. */
function pivotByDataLayer(requests: ParsedRequest[]): GroupNode[] {
  const withPush: ParsedRequest[] = [];
  const withoutPush: ParsedRequest[] = [];
  for (const req of requests) {
    if (req._triggeringPush) withPush.push(req);
    else withoutPush.push(req);
  }
  const nodes: GroupNode[] = [];
  if (withPush.length > 0) {
    nodes.push({
      key: 'triggered',
      label: 'Triggered by DataLayer',
      count: withPush.length,
      requests: withPush,
    });
  }
  if (withoutPush.length > 0) {
    nodes.push({
      key: 'not-triggered',
      label: 'Not triggered by DataLayer',
      count: withoutPush.length,
      requests: withoutPush,
    });
  }
  return nodes.sort(sortByCountDesc);
}

/** Group by URL hostname. Invalid URLs fall into "invalid". Sorted by count desc. */
function pivotByEndpoint(requests: ParsedRequest[]): GroupNode[] {
  const groups = new Map<string, ParsedRequest[]>();
  for (const req of requests) {
    let key: string;
    try {
      key = new URL(req.url).hostname || 'invalid';
    } catch {
      key = 'invalid';
    }
    const list = groups.get(key) ?? [];
    list.push(req);
    groups.set(key, list);
  }
  const nodes: GroupNode[] = [];
  for (const [key, list] of groups) {
    nodes.push({ key, label: key, count: list.length, requests: list });
  }
  return nodes.sort(sortByCountDesc);
}

/**
 * Cookie pivot — graceful fallback.
 * Cookies are NOT currently extracted from requests in the decode pipeline.
 * Returns a single placeholder group so the pivot still appears in the selector
 * but is empty/labeled as unavailable.
 */
function pivotByCookie(requests: ParsedRequest[]): GroupNode[] {
  if (requests.length === 0) return [];
  return [
    {
      key: 'unavailable',
      label: 'Cookie data not available',
      count: requests.length,
      requests: [...requests],
      metadata: {
        reason: 'Cookie data not extracted from requests',
        note: 'Cookies are not decoded by the current provider pipeline.',
      },
    },
  ];
}

/** Group by presence of user ID. Sorted by count desc. */
function pivotByIdentity(requests: ParsedRequest[]): GroupNode[] {
  const withId: ParsedRequest[] = [];
  const withoutId: ParsedRequest[] = [];
  for (const req of requests) {
    if (req._hasUserId === true) withId.push(req);
    else withoutId.push(req);
  }
  const nodes: GroupNode[] = [];
  if (withId.length > 0) {
    nodes.push({
      key: 'with-user-id',
      label: 'With User ID',
      count: withId.length,
      requests: withId,
    });
  }
  if (withoutId.length > 0) {
    nodes.push({
      key: 'without-user-id',
      label: 'Without User ID',
      count: withoutId.length,
      requests: withoutId,
    });
  }
  return nodes.sort(sortByCountDesc);
}

// ─── PUBLIC API ───────────────────────────────────────────────────────────────

/**
 * Pivot a list of requests by the given dimension.
 * Returns an array of GroupNode sorted according to each pivot's rules.
 */
export function pivotRequests(requests: ParsedRequest[], dimension: PivotDimension): GroupNode[] {
  switch (dimension) {
    case 'tool':
      return pivotByTool(requests);
    case 'consent':
      return pivotByConsent(requests);
    case 'eventName':
      return pivotByEventName(requests);
    case 'page':
      return pivotByPage(requests);
    case 'dataLayer':
      return pivotByDataLayer(requests);
    case 'endpoint':
      return pivotByEndpoint(requests);
    case 'cookie':
      return pivotByCookie(requests);
    case 'identity':
      return pivotByIdentity(requests);
  }
}
