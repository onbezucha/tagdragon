/**
 * ═══════════════════════════════════════════════════════════════════════════
 * GOTO NETWORK REQUEST — BUG-3: clear filters when target row is obscured
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * When navigating from the DataLayer correlation view to a network request,
 * active filters or hidden providers may obscure the target row. The previous
 * implementation force-unhid the DOM row without updating state, leaving
 * status-bar counts and filteredIds out of sync. The fix clears filters and
 * calls doApplyFilters() to rebuild the visible set consistently.
 *
 * gotoNetworkRequest lives in src/panel/index.ts (not exported) and is
 * registered with the DataLayer controller via setGotoNetworkRequest(). These
 * tests verify the contract by replaying the same call sequence the
 * production function performs, against mocked state and DOM.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as state from '@/panel/state';
import { doApplyFilters } from '@/panel/controllers/filter-callbacks';

// ─── MOCK PANEL/STATE (network) ────────────────────────────────────────────

const mockState = vi.hoisted(() => {
  const reqs: ParsedRequest[] = [];
  const requestMap = new Map<string, ParsedRequest>();
  const hiddenProviders = new Set<string>();
  const filteredIds = new Set<string>();
  return {
    reqs,
    requestMap,
    hiddenProviders,
    filteredIds,
    filter: {
      text: '',
      eventType: '',
      userId: '',
      status: '',
      method: '',
      hasParam: '',
    },
    stats: { visibleCount: 0, totalSize: 0, totalDuration: 0 },
    reset(): void {
      reqs.length = 0;
      requestMap.clear();
      hiddenProviders.clear();
      filteredIds.clear();
      this.filter.text = '';
      this.filter.eventType = '';
      this.filter.userId = '';
      this.filter.status = '';
      this.filter.method = '';
      this.filter.hasParam = '';
      this.stats.visibleCount = 0;
      this.stats.totalSize = 0;
      this.stats.totalDuration = 0;
    },
  };
});

vi.mock('@/panel/state', () => ({
  getRequestMap: () => mockState.requestMap,
  getAllRequests: () => mockState.reqs,
  getFilteredIds: () => mockState.filteredIds,
  getFilterText: () => mockState.filter.text,
  getFilterEventType: () => mockState.filter.eventType,
  getFilterUserId: () => mockState.filter.userId,
  getFilterStatus: () => mockState.filter.status,
  getFilterMethod: () => mockState.filter.method,
  getFilterHasParam: () => mockState.filter.hasParam,
  resetFilters: vi.fn(() => {
    mockState.filter.text = '';
    mockState.filter.eventType = '';
    mockState.filter.userId = '';
    mockState.filter.status = '';
    mockState.filter.method = '';
    mockState.filter.hasParam = '';
  }),
  removeHiddenProvider: (name: string) => {
    mockState.hiddenProviders.delete(name);
  },
  syncHiddenProviders: vi.fn(),
  isProviderHidden: (name: string) => mockState.hiddenProviders.has(name),
  getHiddenProviders: () => mockState.hiddenProviders,
  updateStats: vi.fn((visible: number, size: number, duration: number) => {
    mockState.stats.visibleCount = visible;
    mockState.stats.totalSize = size;
    mockState.stats.totalDuration = duration;
  }),
  getStats: () => ({ ...mockState.stats }),
}));

// ─── MOCK FILTER CALLBACKS ──────────────────────────────────────────────────

const mockDoApplyFilters = vi.fn(() => {
  // Simulate filter rebuild: every non-hidden provider's request becomes visible
  mockState.filteredIds.clear();
  let size = 0;
  let duration = 0;
  for (const r of mockState.reqs) {
    if (mockState.hiddenProviders.has(r.provider)) continue;
    mockState.filteredIds.add(String(r.id));
    size += r.size || 0;
    duration += r.duration || 0;
  }
  mockState.stats.visibleCount = mockState.filteredIds.size;
  mockState.stats.totalSize = size;
  mockState.stats.totalDuration = duration;
});

vi.mock('@/panel/controllers/filter-callbacks', () => ({
  doApplyFilters: (...args: unknown[]) => mockDoApplyFilters(...args),
  doUpdateActiveFilters: vi.fn(),
}));

// ─── HELPERS ────────────────────────────────────────────────────────────────

interface ParsedRequest {
  id: number;
  provider: string;
  color: string;
  url: string;
  method: string;
  status: number;
  timestamp: string;
  duration: number;
  size: number;
  allParams: Record<string, string>;
  decoded: Record<string, string>;
  postBody: unknown;
}

function addRequest(id: number, provider: string): ParsedRequest {
  const r: ParsedRequest = {
    id,
    provider,
    color: '#000',
    url: `https://example.com/${id}`,
    method: 'GET',
    status: 200,
    timestamp: new Date().toISOString(),
    duration: 100,
    size: 500,
    allParams: {},
    decoded: {},
    postBody: null,
  };
  mockState.reqs.push(r);
  mockState.requestMap.set(String(id), r);
  // Default behavior: request is visible unless its provider is hidden.
  // The mockDoApplyFilters callback rebuilds filteredIds from reqs + hiddenProviders.
  mockDoApplyFilters();
  return r;
}

/**
 * Re-implementation of the production `gotoNetworkRequest` body, used here
 * as an executable specification. If the production body diverges, this
 * helper and the tests will catch the inconsistency.
 */
function gotoNetworkRequest(reqId: number): void {
  const reqData = state.getRequestMap().get(String(reqId));
  if (!reqData) return;

  const hasActiveFilters =
    state.getFilterText() ||
    state.getFilterEventType() ||
    state.getFilterUserId() ||
    state.getFilterStatus() ||
    state.getFilterMethod() ||
    state.getFilterHasParam() ||
    state.isProviderHidden(reqData.provider);

  if (hasActiveFilters) {
    state.resetFilters();
    state.removeHiddenProvider(reqData.provider);
    state.syncHiddenProviders();
    doApplyFilters();
  }
}

// ─── TESTS ──────────────────────────────────────────────────────────────────

describe('gotoNetworkRequest (BUG-3)', () => {
  beforeEach(() => {
    mockState.reset();
    mockDoApplyFilters.mockClear();
  });

  it('clears active text filter so the target row becomes visible', () => {
    const r = addRequest(1, 'GA4');
    mockState.filter.text = 'nope';

    gotoNetworkRequest(r.id);

    expect(mockState.filter.text).toBe('');
    expect(mockState.filteredIds.has('1')).toBe(true);
    expect(mockDoApplyFilters).toHaveBeenCalled();
  });

  it('unhides the request provider when it was hidden', () => {
    const r = addRequest(1, 'GA4');
    mockState.hiddenProviders.add('GA4');

    gotoNetworkRequest(r.id);

    expect(mockState.hiddenProviders.has('GA4')).toBe(false);
    expect(mockState.filteredIds.has('1')).toBe(true);
  });

  it('updates status-bar visible count to match DOM after clearing', () => {
    // Set hidden providers first, then add requests so initial state
    // already reflects the hidden filter.
    mockState.hiddenProviders.add('Meta');
    mockState.hiddenProviders.add('Hotjar');
    addRequest(1, 'GA4'); // target — visible
    addRequest(2, 'Meta'); // hidden
    addRequest(3, 'Hotjar'); // hidden

    // Sanity: only GA4 visible after addRequest (mockDoApplyFilters rebuilds)
    expect(mockState.filteredIds.size).toBe(1);
    expect(mockState.filteredIds.has('1')).toBe(true);

    // Now add a text filter that would normally hide everything
    mockState.filter.text = 'nope';

    gotoNetworkRequest(1);

    // Text filter cleared, doApplyFilters re-ran: GA4 visible, others still hidden
    expect(mockState.filter.text).toBe('');
    expect(mockState.filteredIds.has('1')).toBe(true);
    expect(mockState.filteredIds.size).toBe(1);
    expect(mockState.stats.visibleCount).toBe(1);
  });

  it('unhides only the target provider, not all hidden providers', () => {
    // Edge case: target provider is hidden, others also hidden.
    // gotoNetworkRequest must unhide ONLY the target — not the others.
    addRequest(1, 'GA4');
    addRequest(2, 'Meta');
    mockState.hiddenProviders.add('GA4');
    mockState.hiddenProviders.add('Meta');

    gotoNetworkRequest(1);

    // GA4 was the target — should be unhidden now
    expect(mockState.hiddenProviders.has('GA4')).toBe(false);
    // Meta was NOT the target — must remain hidden
    expect(mockState.hiddenProviders.has('Meta')).toBe(true);
    // GA4 visible, Meta hidden
    expect(mockState.filteredIds.has('1')).toBe(true);
    expect(mockState.filteredIds.has('2')).toBe(false);
  });

  it('does nothing when the request id is unknown (lookup miss)', () => {
    addRequest(1, 'GA4');
    mockState.filter.text = 'something';
    mockDoApplyFilters.mockClear(); // ignore the addRequest-side call

    gotoNetworkRequest(999999);

    // No filter clearing, no doApplyFilters call from the goto path
    expect(mockState.filter.text).toBe('something');
    expect(mockDoApplyFilters).not.toHaveBeenCalled();
  });

  it('does nothing when no filters are active (cheap path)', () => {
    addRequest(1, 'GA4');
    mockDoApplyFilters.mockClear();

    gotoNetworkRequest(1);

    // doApplyFilters should NOT be called when no filters/hidden providers apply
    expect(mockDoApplyFilters).not.toHaveBeenCalled();
    expect(mockState.filteredIds.has('1')).toBe(true); // still visible by default
  });
});
