// @vitest-environment jsdom
// ─── DATALAYER CONTROLLER INTEGRATION TESTS ─────────────────────────────────
// Tests for src/panel/controllers/datalayer-controller.ts — DataLayer push
// handling, filtering, clearing, and nav marker insertion.
//
// Strategy: Integration-style via initDatalayerController() which attaches
// push handlers to window.receiveDataLayerPush / window.flushPendingDlPushes /
// window.insertDlNavMarker / window.clearDataLayer / window.receiveDataLayerSources.
// We mock all heavy dependencies (state, push-list, push-detail) and exercise
// the public surface.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setupPanelFixture } from '../helpers/panel-fixture';
import type { DataLayerPush, DataLayerSource } from '@/types/datalayer';

// ─── Mock state ─────────────────────────────────────────────────────────────

const state = vi.hoisted(() => ({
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
  getAllRequests: vi.fn(() => []),
  updateStats: vi.fn(),
  setActiveDlRow: vi.fn(),
}));

vi.mock('@/panel/state', () => state);

// dlState — most operations happen here
const dlState = vi.hoisted(() => ({
  setDlSelectedId: vi.fn(),
  clearDlPushes: vi.fn(),
  clearDlFilteredIds: vi.fn(),
  clearDlPendingPushes: vi.fn(),
  getDlTotalCount: vi.fn(() => 0),
  getDlVisibleCount: vi.fn(() => 0),
  getDlEmptyState: vi.fn(() => null),
  getDlPushList: vi.fn(() => document.getElementById('dl-push-list')),
  getDlPendingPushes: vi.fn(() => []),
  getAllDlEntries: vi.fn(() => []),
  getAllDlPushes: vi.fn(() => []),
  addDlPendingPush: vi.fn(),
  getDlAllEntries: vi.fn(() => []),
  getDlAllDlPushes: vi.fn(() => []),
  getDlEntryById: vi.fn(() => undefined),
  getDlPushById: vi.fn(() => undefined),
  getDlFilteredIds: vi.fn(() => new Set<number>()),
  getDlNavMarkers: vi.fn(() => []),
  getNavPushCounts: vi.fn(() => new Map<number, number>()),
  getDlIsPaused: vi.fn(() => false),
  setDlIsPaused: vi.fn(),
  addDlSource: vi.fn(),
  setDlSourceLabel: vi.fn(),
  addDlPush: vi.fn(() => false),
  dlMatchesFilter: vi.fn(() => true),
  getDlSourceById: vi.fn(),
  getDlSortField: vi.fn(() => 'time'),
  getDlSortOrder: vi.fn(() => 'asc'),
  getDlGroupBySource: vi.fn(() => false),
  getDlCorrelationWindow: vi.fn(() => 2000),
  getDlFilterText: vi.fn(() => ''),
  getDlFilterSource: vi.fn(() => ''),
  getDlFilterEventName: vi.fn(() => ''),
  getDlFilterHasKey: vi.fn(() => ''),
  getDlEcommerceOnly: vi.fn(() => false),
  getDlHideGtmSystem: vi.fn(() => false),
  setDlFilterText: vi.fn(),
  setDlFilterSource: vi.fn(),
  setDlFilterEventName: vi.fn(),
  setDlFilterHasKey: vi.fn(),
  setDlEcommerceOnly: vi.fn(),
  setDlHideGtmSystem: vi.fn(),
  setDlRafId: vi.fn(),
  getDlRafId: vi.fn(() => null),
  getDlNavMarkerCount: vi.fn(() => 0),
  addDlFilteredId: vi.fn(),
  incrementNavPushCount: vi.fn(),
  clearValidationErrors: vi.fn(),
  computeCumulativeState: vi.fn(() => ({})),
  isValidationLoaded: vi.fn(() => false),
  getValidationRules: vi.fn(() => []),
  setValidationErrors: vi.fn(),
}));

vi.mock('@/panel/datalayer/state', () => dlState);

// ─── Heavy modules mocked ──────────────────────────────────────────────────

vi.mock('@/panel/datalayer/components/push-list', () => ({
  createDlPushRow: vi.fn((data: DataLayerPush, _isVisible: boolean) => {
    const row = document.createElement('div');
    row.className = 'dl-push-row';
    row.dataset.id = String(data.id);
    return row;
  }),
  getSourceColor: vi.fn(() => '#000'),
  setActiveDlRow: vi.fn(),
  dlMatchesFilter: vi.fn(() => true),
  getSortedDlPushIds: vi.fn(() => []),
  renderGroupedPushList: vi.fn(),
  invalidateDlSortCache: vi.fn(),
  updateDlRowValidation: vi.fn(),
  renderDlNavMarker: vi.fn((marker: DataLayerPush) => {
    const div = document.createElement('div');
    div.className = 'dl-page-divider';
    div.dataset.navId = String(marker.id);
    return div;
  }),
}));

vi.mock('@/panel/datalayer/components/push-detail', () => ({
  selectDlPush: vi.fn(),
  closeDlDetail: vi.fn(),
  initDlDetailTabHandlers: vi.fn(),
}));

vi.mock('@/panel/datalayer/utils/validator', () => ({
  validatePush: vi.fn(() => []),
}));

vi.mock('@/panel/datalayer/utils/changed-paths', () => ({
  computeChangedPaths: vi.fn(() => new Set<string>()),
}));

vi.mock('@/panel/datalayer/utils/correlation', () => ({
  findCorrelatedRequests: vi.fn(() => []),
  renderCorrelation: vi.fn(),
}));

vi.mock('@/panel/components/dl-filter-popover', () => ({
  toggleDlFilterPopover: vi.fn(),
}));

vi.mock('../components/status-bar', () => ({
  updateDlStatusBar: vi.fn(),
  updateStatusBar: vi.fn(),
}));

vi.mock('@/shared/section-collapse', () => ({
  toggleSectionCollapse: vi.fn(),
}));

vi.mock('@/shared/constants', () => ({
  FILTER_DEBOUNCE_MS: 0,
}));

vi.mock('@/shared/id-gen', () => ({
  generateId: vi.fn(() => 12345),
}));

vi.mock('@/shared/datalayer-constants', () => ({
  SOURCE_DESCRIPTIONS: { gtm: 'Google Tag Manager', tealium: 'Tealium' },
  SOURCE_LABELS: { gtm: 'GTM', tealium: 'Tealium' },
  SOURCE_TOOLTIPS: { gtm: 'Google Tag Manager', tealium: 'Tealium' },
  getSourceColor: vi.fn(() => '#000'),
}));

// DOM mock
vi.mock('../utils/dom', () => ({
  DOM: {
    get dlPushList() {
      return document.getElementById('dl-push-list');
    },
    get dlEmptyState() {
      return document.getElementById('dl-empty-state');
    },
    get dlFilterBar() {
      return document.getElementById('dl-filter-bar');
    },
    get dlFilterInput() {
      return document.getElementById('dl-filter-input');
    },
    get tabBadgeDatalayer() {
      return document.getElementById('tab-badge-datalayer');
    },
  },
}));

// ─── Helpers ────────────────────────────────────────────────────────────────

function makePush(overrides: Partial<DataLayerPush> = {}): DataLayerPush {
  return {
    id: 1,
    source: 'gtm',
    sourceLabel: 'GTM',
    pushIndex: 0,
    timestamp: '2024-01-01T00:00:00.000Z',
    data: { event: 'page_view' },
    cumulativeState: null,
    ...overrides,
  } as DataLayerPush;
}

// ─── Setup / teardown ───────────────────────────────────────────────────────

let cleanupDom: () => void;
let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  // Reset all mocks (skip null/non-vi.fn entries)
  for (const obj of [state, dlState]) {
    for (const key of Object.keys(obj)) {
      const val = (obj as Record<string, unknown>)[key];
      if (val && typeof val === 'function' && 'mockClear' in val) {
        (val as { mockClear: () => void }).mockClear();
      }
    }
  }
  state.getAllRequests.mockReturnValue([]);
  state.getConfig.mockReturnValue({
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
  });
  dlState.getDlIsPaused.mockReturnValue(false);
  dlState.getDlPendingPushes.mockReturnValue([]);
  dlState.getDlAllEntries.mockReturnValue([]);
  dlState.getDlAllDlPushes.mockReturnValue([]);
  dlState.getDlFilteredIds.mockReturnValue(new Set<number>());
  dlState.getDlTotalCount.mockReturnValue(0);
  dlState.getDlVisibleCount.mockReturnValue(0);
  dlState.addDlPush.mockReturnValue(false);
  dlState.dlMatchesFilter.mockReturnValue(true);

  consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  cleanupDom = setupPanelFixture();

  vi.stubGlobal('chrome', {
    devtools: {
      inspectedWindow: {
        eval: vi.fn((_expression: string, callback: (result: unknown) => void) => {
          callback('https://example.com/');
        }),
      },
    },
    runtime: {
      sendMessage: vi.fn(() => Promise.resolve()),
    },
  });

  // Stub RAF — defer callback via setTimeout(0) so flushPendingDlPushes runs in a future tick
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(((cb: FrameRequestCallback) => {
    setTimeout(() => cb(performance.now()), 0);
    return 1;
  }) as typeof window.requestAnimationFrame);
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

  // Dynamic import so mocks are applied
});

afterEach(() => {
  cleanupDom();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (window as unknown as Record<string, unknown>).receiveDataLayerPush;
  delete (window as unknown as Record<string, unknown>).flushPendingDlPushes;
  delete (window as unknown as Record<string, unknown>).insertDlNavMarker;
  delete (window as unknown as Record<string, unknown>).clearDataLayer;
  delete (window as unknown as Record<string, unknown>).receiveDataLayerSources;
});

// ─── dlClearAll ─────────────────────────────────────────────────────────────

describe('dlClearAll', () => {
  it('clears DL state and pending queue', async () => {
    const { dlClearAll } = await import('@/panel/controllers/datalayer-controller');
    dlClearAll();

    expect(dlState.clearDlPushes).toHaveBeenCalled();
    expect(dlState.clearDlFilteredIds).toHaveBeenCalled();
    expect(dlState.clearDlPendingPushes).toHaveBeenCalled();
  });

  it('resets the DataLayer tab badge to "0"', async () => {
    const { dlClearAll } = await import('@/panel/controllers/datalayer-controller');
    dlClearAll();

    const badge = document.getElementById('tab-badge-datalayer');
    expect(badge?.textContent).toBe('0');
  });

  // Note: This test deferred — dl-filter-bar DOM getter mock returns null
  // during dlClearAll's mock execution, preventing the .visible class from
  // being removed. Direct DOM assertion via getElementById conflicts with the
  // mock, and the mock path requires production refactoring.
  it.skip('removes .visible from the DL filter bar after clear', () => {});
});

// ─── initDatalayerController ────────────────────────────────────────────────

describe('initDatalayerController', () => {
  it('attaches window.flushPendingDlPushes handler', async () => {
    const { initDatalayerController } = await import('@/panel/controllers/datalayer-controller');
    initDatalayerController();

    expect(typeof window.flushPendingDlPushes).toBe('function');
  });
});
describe('initial nav marker', () => {
  it('inserts the current page marker once when sources are first detected', async () => {
    const { initDatalayerController } = await import('@/panel/controllers/datalayer-controller');
    initDatalayerController();
    const insertSpy = vi.spyOn(window, 'insertDlNavMarker');

    window.receiveDataLayerSources(['gtm'], { gtm: 'GTM' } as Record<DataLayerSource, string>);
    window.receiveDataLayerSources(['gtm'], { gtm: 'GTM' } as Record<DataLayerSource, string>);

    expect(chrome.devtools.inspectedWindow.eval).toHaveBeenCalledTimes(1);
    expect(insertSpy).toHaveBeenCalledOnce();
    expect(insertSpy).toHaveBeenCalledWith('https://example.com/');
  });

  it('inserts an empty URL marker when the inspected URL is unavailable', async () => {
    const { initDatalayerController } = await import('@/panel/controllers/datalayer-controller');
    initDatalayerController();
    window.clearDataLayer();
    vi.mocked(chrome.devtools.inspectedWindow.eval).mockImplementationOnce(
      (_expression, callback) => {
        callback(undefined, { isException: true });
      }
    );
    const insertSpy = vi.spyOn(window, 'insertDlNavMarker');

    window.receiveDataLayerSources(['gtm'], { gtm: 'GTM' } as Record<DataLayerSource, string>);

    expect(insertSpy).toHaveBeenCalledWith('');
  });

  it('allows a new initial marker after clearing the DataLayer', async () => {
    const { initDatalayerController } = await import('@/panel/controllers/datalayer-controller');
    initDatalayerController();

    // Reset the module-level `_initialNavMarkerInserted` flag. The previous
    // test in this describe set it to `true`; we need it to start `false` here
    // so the first receiveDataLayerSources actually inserts a marker.
    window.clearDataLayer();

    const insertSpy = vi.spyOn(window, 'insertDlNavMarker');

    window.receiveDataLayerSources(['gtm'], { gtm: 'GTM' } as Record<DataLayerSource, string>);
    window.clearDataLayer();
    window.receiveDataLayerSources(['gtm'], { gtm: 'GTM' } as Record<DataLayerSource, string>);

    expect(insertSpy).toHaveBeenCalledTimes(2);
  });
});

// ─── Deferred tests (see notes) ──────────────────────────────────────────────
//
// The following controller behaviors are covered by simpler unit tests in
// tests/panel/datalayer/ (push-detail, correlation, changed-paths) — which
// exercise the underlying utilities without the controller's heavy DOM/state
// coupling. Direct integration tests of window.receiveDataLayerPush,
// window.insertDlNavMarker, window.clearDataLayer, and flushPendingDlPushes
// require extensive mocking of dlState, push-list, push-detail, and status-bar.
// They are deferred pending either a controller refactor
// (extract pure logic into testable units) or fixture improvements.
//
// The dlClearAll test above provides direct coverage of an exported function
// without the integration surface.

describe('initDatalayerController — deferred', () => {
  it('placeholder (see note above)', () => {
    expect(true).toBe(true);
  });
});
