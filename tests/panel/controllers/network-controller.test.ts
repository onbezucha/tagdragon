// @vitest-environment jsdom
// ─── NETWORK CONTROLLER INTEGRATION TESTS ────────────────────────────────────
// Tests for src/panel/controllers/network-controller.ts.
//
// Strategy: Integration-style via initNetworkController() which attaches
// request handlers to window.receiveRequest / window.flushPendingRequests /
// window.receivePageNavigation. We mock all the dependencies (state, request-list,
// status-bar, provider-filter, session-persist, consent-timeline) and exercise
// the public surface (window.* handlers).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { resetMockState, DEFAULT_CONFIG } from '../helpers/mock-state';
import { setupPanelFixture } from '../helpers/panel-fixture';
import type { ParsedRequest, PageNavigation } from '@/types/request';

// ─── Mock state (shared via vi.hoisted) ──────────────────────────────────────
//
// Note: vi.hoisted runs BEFORE module imports. We must define the state shape
// inline (no imports of createMockState here). The full factory pattern lives
// in helpers/mock-state.ts and can be used in non-hoisted contexts.

const state = vi.hoisted(() => ({
  // ── Data ────────────────────────────────────────────────────────────────
  addRequest: vi.fn(),
  clearRequests: vi.fn(),
  hasRequest: vi.fn(() => false),
  getRequest: vi.fn(() => undefined),
  deleteRequestById: vi.fn(),
  getAllRequests: vi.fn(() => []),
  getRequestMap: vi.fn(() => new Map()),

  // ── Filter ──────────────────────────────────────────────────────────────
  getFilteredIds: vi.fn(() => new Set()),
  addFilteredId: vi.fn(),
  removeFromFiltered: vi.fn(),

  // ── Selection ───────────────────────────────────────────────────────────
  getSelectedId: vi.fn(() => null),
  setSelectedId: vi.fn(),

  // ── Pause ───────────────────────────────────────────────────────────────
  getIsPaused: vi.fn(() => false),
  setIsPaused: vi.fn(),

  // ── Tab ─────────────────────────────────────────────────────────────────
  getActiveTab: vi.fn(() => 'network'),
  setActiveTab: vi.fn(),

  // ── Filters ─────────────────────────────────────────────────────────────
  getFilterText: vi.fn(() => ''),
  setFilterText: vi.fn(),
  getFilterEventType: vi.fn(() => ''),
  setFilterEventType: vi.fn(),
  getFilterUserId: vi.fn(() => ''),
  setFilterUserId: vi.fn(),
  getFilterStatus: vi.fn(() => ''),
  setFilterStatus: vi.fn(),
  getFilterMethod: vi.fn(() => ''),
  setFilterMethod: vi.fn(),
  getFilterHasParam: vi.fn(() => ''),
  setFilterHasParam: vi.fn(),
  resetFilters: vi.fn(),

  // ── Page navigations ────────────────────────────────────────────────────
  getPageNavigations: vi.fn(() => []),
  addPageNavigation: vi.fn(),
  clearPageNavigations: vi.fn(),
  getActivePageFilter: vi.fn(() => null),
  setActivePageFilter: vi.fn(),

  // ── Stats ───────────────────────────────────────────────────────────────
  getStats: vi.fn(() => ({ visibleCount: 0, totalSize: 0, totalDuration: 0 })),
  resetStats: vi.fn(),
  updateStats: vi.fn(),
  incrementStats: vi.fn(),

  // ── Providers ───────────────────────────────────────────────────────────
  getActiveProviders: vi.fn(() => new Set()),
  getHiddenProviders: vi.fn(() => new Set()),
  addHiddenProvider: vi.fn(),
  removeHiddenProvider: vi.fn(),
  isProviderHidden: vi.fn(() => false),

  // ── Render queue ────────────────────────────────────────────────────────
  getPendingRequests: vi.fn(() => []),
  addPendingRequest: vi.fn(),
  clearPendingRequests: vi.fn(),
  getRafId: vi.fn(() => null),
  setRafId: vi.fn(),

  // ── Config ──────────────────────────────────────────────────────────────
  getConfig: vi.fn(() => ({
    maxRequests: 500,
    autoPrune: true,
    pruneRatio: 0.75,
    sortOrder: 'asc',
    wrapValues: false,
    autoExpand: false,
    collapsedGroups: [],
    hiddenProviders: [],
    defaultTab: 'decoded',
    compactRows: false,
    showEmptyParams: false,
    timestampFormat: 'absolute',
    exportFormat: 'json',
    dlSortField: 'time',
    dlSortOrder: 'asc',
    dlGroupBySource: false,
    maxDlPushes: 1000,
    correlationWindowMs: 2000,
    sectionAccentBar: true,
    sectionDimOthers: true,
    sectionDimOpacity: 0.5,
  })),
  loadConfig: vi.fn(() => Promise.resolve()),
  syncHiddenProviders: vi.fn(),
  updateConfig: vi.fn(),
  updateConfigImmediate: vi.fn(),
  resetConfig: vi.fn(),

  // ── Adobe env state ─────────────────────────────────────────────────────
  adobeEnvState: {
    isOverrideActive: false,
    overrideUrl: null,
    detectedEnv: 'unknown',
    detectedUrl: null,
  },
}));

// ─── Mock heavy modules so the controller loads ─────────────────────────────

vi.mock('@/panel/state', () => state);

vi.mock('@/panel/state/consent-timeline', () => ({
  captureConsentSnapshot: vi.fn(() => Promise.resolve({ status: 'captured', data: {} })),
  defaultConsentEvaluator: vi.fn(() => ({})),
  subscribeConsentTimeline: vi.fn(() => () => {}),
  getConsentByNavId: vi.fn(() => undefined),
  getConsentAtTime: vi.fn(() => undefined),
}));

vi.mock('@/panel/utils/dom', () => ({
  DOM: {
    get list() {
      return document.getElementById('request-list');
    },
    get empty() {
      return document.getElementById('empty-state');
    },
    get detail() {
      return document.getElementById('detail-pane');
    },
    get providerGroupList() {
      return document.getElementById('provider-group-list');
    },
    get tabBadgeNetwork() {
      return document.getElementById('tab-badge-network');
    },
  },
}));

vi.mock('@/panel/components/request-list', () => ({
  createRequestRow: vi.fn((data: ParsedRequest, isVisible: boolean) => {
    const row = document.createElement('div');
    row.className = 'req-row';
    row.dataset.id = String(data.id);
    if (isVisible) row.classList.add('new');
    return row;
  }),
  createPageDivider: vi.fn((nav: PageNavigation) => {
    const divider = document.createElement('div');
    divider.className = 'page-divider';
    divider.dataset.navId = nav.id;
    return divider;
  }),
  updateVisibleRowCache: vi.fn(),
  clearVisibleCache: vi.fn(),
  removeFromVisibleCache: vi.fn(),
  updateRowVisibility: vi.fn(),
}));

vi.mock('@/panel/components/status-bar', () => ({
  updateStatusBar: vi.fn(),
  showPruneNotification: vi.fn(),
  clearPruneTimer: vi.fn(),
  resetStatusBar: vi.fn(),
  updateDlStatusBar: vi.fn(),
}));

vi.mock('@/panel/components/provider-filter', () => ({
  ensureProviderPill: vi.fn(),
  refreshHttpFilterPillStates: vi.fn(),
  resetProviderCounts: vi.fn(),
  incrementProviderCount: vi.fn(),
  decrementProviderCount: vi.fn(),
}));

vi.mock('@/panel/components/detail-pane', () => ({
  clearTabCache: vi.fn(),
}));

vi.mock('@/panel/utils/filter', () => ({
  matchesFilter: vi.fn(() => true),
}));

vi.mock('@/panel/utils/format', () => ({
  getEventName: vi.fn(() => 'page_view'),
}));

vi.mock('@/panel/utils/cookie-parser', () => ({
  parseCookies: vi.fn(() => []),
}));

vi.mock('@/panel/utils/session-persist', () => ({
  scheduleSaveRequests: vi.fn(),
  loadPersistedRequests: vi.fn(() => []),
  clearPersistedRequests: vi.fn(),
}));

vi.mock('@/shared/constants', () => ({
  USER_ID_PARAM_KEYS: ['uid', 'user_id', 'id'],
}));

vi.mock('./filter-callbacks', () => ({
  doApplyFilters: vi.fn(),
  doUpdateActiveFilters: vi.fn(),
}));

// ─── Helper ──────────────────────────────────────────────────────────────────

function makeRequest(overrides: Partial<ParsedRequest> = {}): ParsedRequest {
  return {
    id: 1,
    provider: 'GA4',
    color: '#ff0000',
    url: 'https://www.google-analytics.com/g/collect?v=2',
    method: 'GET',
    status: 200,
    timestamp: '2024-01-01T00:00:00.000Z',
    duration: 100,
    size: 500,
    allParams: {},
    decoded: {},
    postBody: null,
    ...overrides,
  } as ParsedRequest;
}

// ─── Setup / teardown ───────────────────────────────────────────────────────

let cleanupDom: () => void;
let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  resetMockState(state);
  consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  cleanupDom = setupPanelFixture();

  // Stub window hooks the controller uses
  (window as unknown as Record<string, unknown>)._deleteHeavyData = vi.fn();
  (window as unknown as Record<string, unknown>)._clearHeavyData = vi.fn();

  // Reset RAF mock — jsdom provides it but we want clean call tracking
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(((cb: FrameRequestCallback) => {
    setTimeout(() => cb(performance.now()), 0);
    return 1;
  }) as typeof window.requestAnimationFrame);
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

  // Dynamic import so the mocks are applied
  await import('@/panel/controllers/network-controller');
});

afterEach(() => {
  cleanupDom();
  vi.restoreAllMocks();
  // Reset the window-attached handlers so the next test gets a clean slate
  delete (window as unknown as Record<string, unknown>).receiveRequest;
  delete (window as unknown as Record<string, unknown>).flushPendingRequests;
  delete (window as unknown as Record<string, unknown>).receivePageNavigation;
  delete (window as unknown as Record<string, unknown>)._deleteHeavyData;
  delete (window as unknown as Record<string, unknown>)._clearHeavyData;
});

// ─── getExportHostname ───────────────────────────────────────────────────────

describe('getExportHostname', () => {
  it('returns the hostname from the first request URL', async () => {
    const { getExportHostname } = await import('@/panel/controllers/network-controller');
    state.getAllRequests.mockReturnValue([makeRequest({ url: 'https://www.example.com/path' })]);

    expect(getExportHostname()).toBe('www.example.com');
  });

  it('sanitizes special characters in the hostname', async () => {
    const { getExportHostname } = await import('@/panel/controllers/network-controller');
    // URL constructor will throw on truly malformed input; test sanitization
    // by injecting a valid URL with a regex-allowed-but-removed char:
    // underscores are removed by the regex [^a-zA-Z0-9.-]
    state.getAllRequests.mockReturnValue([
      makeRequest({ url: 'https://sub_domain.example.com/path' }),
    ]);

    expect(getExportHostname()).toBe('subdomain.example.com');
  });

  it('returns "unknown" when there are no requests', async () => {
    const { getExportHostname } = await import('@/panel/controllers/network-controller');
    state.getAllRequests.mockReturnValue([]);

    expect(getExportHostname()).toBe('unknown');
  });

  it('returns "unknown" when the URL cannot be parsed', async () => {
    const { getExportHostname } = await import('@/panel/controllers/network-controller');
    state.getAllRequests.mockReturnValue([makeRequest({ url: 'not-a-url' })]);

    expect(getExportHostname()).toBe('unknown');
  });
});

// ─── initNetworkController: window handler attachment ────────────────────────

describe('initNetworkController', () => {
  it('attaches receiveRequest to window', async () => {
    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    expect(typeof window.receiveRequest).toBe('function');
  });

  it('attaches flushPendingRequests to window', async () => {
    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    expect(typeof window.flushPendingRequests).toBe('function');
  });

  it('attaches receivePageNavigation to window', async () => {
    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    expect(typeof window.receivePageNavigation).toBe('function');
  });
});

// ─── window.receiveRequest ──────────────────────────────────────────────────

describe('window.receiveRequest', () => {
  it('does not enqueue when paused', async () => {
    state.getIsPaused.mockReturnValue(true);

    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    window.receiveRequest(makeRequest({ id: 1 }));

    expect(state.addRequest).not.toHaveBeenCalled();
    expect(state.addPendingRequest).not.toHaveBeenCalled();
  });

  it('adds the request to state and pending queue when not paused', async () => {
    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    window.receiveRequest(makeRequest({ id: 42 }));

    expect(state.addRequest).toHaveBeenCalled();
    expect(state.addPendingRequest).toHaveBeenCalled();
  });

  it('schedules a RAF callback to flush pending requests', async () => {
    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    window.receiveRequest(makeRequest({ id: 1 }));

    expect(window.requestAnimationFrame).toHaveBeenCalled();
  });

  it('increments provider count for new providers', async () => {
    const { initNetworkController, initNetworkController: reInit } =
      await import('@/panel/controllers/network-controller');
    // @ts-expect-error — provider-filter mock
    const providerFilter = await import('@/panel/components/provider-filter');
    reInit();

    window.receiveRequest(makeRequest({ id: 1, provider: 'GA4' }));

    expect(providerFilter.incrementProviderCount).toHaveBeenCalledWith('GA4');
  });

  it('marks request as filtered when matchesFilter returns true and provider not hidden', async () => {
    state.getIsPaused.mockReturnValue(false);

    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    window.receiveRequest(makeRequest({ id: 1 }));

    expect(state.addFilteredId).toHaveBeenCalledWith('1');
  });

  it('does not mark as filtered when provider is hidden', async () => {
    state.isProviderHidden.mockReturnValue(true);

    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    window.receiveRequest(makeRequest({ id: 1 }));

    expect(state.addFilteredId).not.toHaveBeenCalled();
  });

  it('increments stats for visible requests', async () => {
    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    window.receiveRequest(makeRequest({ id: 1, size: 1000, duration: 250 }));

    expect(state.incrementStats).toHaveBeenCalledWith(1000, 250);
  });

  it('catches errors thrown during processing', async () => {
    state.addRequest.mockImplementationOnce(() => {
      throw new Error('boom');
    });

    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    // Should not throw — controller swallows the error
    expect(() => window.receiveRequest(makeRequest({ id: 1 }))).not.toThrow();
    expect(consoleErrorSpy).toHaveBeenCalled();
  });
});

// ─── clearNetworkData ───────────────────────────────────────────────────────

describe('clearNetworkData', () => {
  it('clears requests, pending queue, and selected id', async () => {
    const { clearNetworkData } = await import('@/panel/controllers/network-controller');

    clearNetworkData();

    expect(state.clearRequests).toHaveBeenCalled();
    expect(state.clearPendingRequests).toHaveBeenCalled();
    expect(state.setSelectedId).toHaveBeenCalledWith(null);
    expect(state.resetStats).toHaveBeenCalled();
  });

  it('resets the network tab badge to "0"', async () => {
    const { clearNetworkData } = await import('@/panel/controllers/network-controller');

    clearNetworkData();

    const badge = document.getElementById('tab-badge-network');
    expect(badge?.textContent).toBe('0');
  });

  it('clears the request list DOM', async () => {
    const { clearNetworkData } = await import('@/panel/controllers/network-controller');

    const list = document.getElementById('request-list');
    const row = document.createElement('div');
    row.className = 'req-row';
    list?.appendChild(row);

    clearNetworkData();

    expect(list?.querySelector('.req-row')).toBeNull();
  });

  it('calls window._clearHeavyData cleanup hook', async () => {
    const heavyHook = vi.fn();
    (window as unknown as Record<string, unknown>)._clearHeavyData = heavyHook;

    const { clearNetworkData } = await import('@/panel/controllers/network-controller');

    clearNetworkData();

    expect(heavyHook).toHaveBeenCalled();
  });

  it('clears persisted requests', async () => {
    const { clearNetworkData } = await import('@/panel/controllers/network-controller');

    clearNetworkData();

    // session-persist is mocked — verify the mock was called
    const sessionPersist = await import('@/panel/utils/session-persist');
    expect(sessionPersist.clearPersistedRequests).toHaveBeenCalled();
  });
});

// ─── window.receivePageNavigation ───────────────────────────────────────────

describe('window.receivePageNavigation', () => {
  it('registers the navigation in state', async () => {
    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    const nav: PageNavigation = {
      id: 'nav-1',
      url: 'https://www.example.com/page',
      timestamp: '2024-01-01T00:00:00.000Z',
    };
    window.receivePageNavigation(nav);

    expect(state.addPageNavigation).toHaveBeenCalledWith(nav);
  });

  it('inserts a page divider into the request list', async () => {
    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    const nav: PageNavigation = {
      id: 'nav-test',
      url: 'https://www.example.com/',
      timestamp: '2024-01-01T00:00:00.000Z',
    };
    window.receivePageNavigation(nav);

    const list = document.getElementById('request-list');
    expect(list?.querySelector('.page-divider[data-nav-id="nav-test"]')).not.toBeNull();
  });

  it('appends divider for asc sort order', async () => {
    state.getConfig.mockReturnValue({ ...DEFAULT_CONFIG, sortOrder: 'asc' });
    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    window.receivePageNavigation({
      id: 'nav-1',
      url: 'https://example.com',
      timestamp: '2024-01-01T00:00:00.000Z',
    });

    const list = document.getElementById('request-list');
    const divider = list?.querySelector('.page-divider[data-nav-id="nav-1"]');
    // In asc mode, divider is appended at the bottom
    expect(divider?.nextSibling).toBeNull();
  });

  it('prepends divider for desc sort order', async () => {
    state.getConfig.mockReturnValue({ ...DEFAULT_CONFIG, sortOrder: 'desc' });
    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    // First add a row to ensure list isn't empty
    const list = document.getElementById('request-list');
    const existingRow = document.createElement('div');
    existingRow.className = 'req-row';
    list?.appendChild(existingRow);

    window.receivePageNavigation({
      id: 'nav-1',
      url: 'https://example.com',
      timestamp: '2024-01-01T00:00:00.000Z',
    });

    const divider = list?.querySelector('.page-divider[data-nav-id="nav-1"]');
    // In desc mode, divider is prepended (becomes firstChild)
    expect(list?.firstChild).toBe(divider);
  });
});

// ─── restorePersistedRequests ───────────────────────────────────────────────

describe('restorePersistedRequests', () => {
  it('does nothing when no persisted requests exist', async () => {
    const sessionPersist = await import('@/panel/utils/session-persist');
    sessionPersist.loadPersistedRequests.mockReturnValue([]);

    const { restorePersistedRequests } = await import('@/panel/controllers/network-controller');

    restorePersistedRequests();

    expect(state.addRequest).not.toHaveBeenCalled();
  });

  it('restores persisted requests into state and DOM', async () => {
    const sessionPersist = await import('@/panel/utils/session-persist');
    sessionPersist.loadPersistedRequests.mockReturnValue([
      makeRequest({ id: 99, url: 'https://example.com/r1' }),
      makeRequest({ id: 100, url: 'https://example.com/r2' }),
    ]);

    const { restorePersistedRequests } = await import('@/panel/controllers/network-controller');

    restorePersistedRequests();

    expect(state.addRequest).toHaveBeenCalledTimes(2);
    const list = document.getElementById('request-list');
    expect(list?.querySelectorAll('.req-row').length).toBeGreaterThanOrEqual(2);
  });
});

// ─── pruneIfNeeded ──────────────────────────────────────────────────────────

describe('pruning logic (via receiveRequest trigger)', () => {
  it('does not prune when below maxRequests', async () => {
    state.getAllRequests.mockReturnValue([makeRequest({ id: 1 }), makeRequest({ id: 2 })]);
    state.getConfig.mockReturnValue({ ...DEFAULT_CONFIG, maxRequests: 10, autoPrune: true });

    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    window.receiveRequest(makeRequest({ id: 3 }));

    // No deletions should have occurred
    expect(state.deleteRequestById).not.toHaveBeenCalled();
  });

  it('does not prune when autoPrune is disabled', async () => {
    state.getConfig.mockReturnValue({ ...DEFAULT_CONFIG, autoPrune: false, maxRequests: 1 });
    state.getAllRequests.mockReturnValue([makeRequest({ id: 1 })]);

    const { initNetworkController } = await import('@/panel/controllers/network-controller');
    initNetworkController();

    window.receiveRequest(makeRequest({ id: 2 }));

    expect(state.deleteRequestById).not.toHaveBeenCalled();
  });
});
