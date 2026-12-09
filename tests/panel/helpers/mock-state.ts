// ─── MOCK STATE FACTORY ──────────────────────────────────────────────────────
// Shared factory for mocking `@/panel/state` in panel integration tests.
//
// Why: `request-list-dom.test.ts` and `full-panel-workflow.test.ts` each
// maintain ~200 lines of `vi.hoisted()` mock collectors for state. This
// factory provides a single source of truth that controllers (Phase 4) and
// any future integration tests can reuse.
//
// Usage:
//   const state = createMockState();
//   installMockState(state);
//   state.getAllRequests.mockReturnValue([makeRequest()]);
//
//   beforeEach(() => resetMockState(state));

import { vi } from 'vitest';
import type { AppConfig } from '@/shared/constants';
import type { ParsedRequest, PageNavigation } from '@/types/request';
import type { StatsState } from '@/panel/state';

// ─── Default config (matches request-list-dom.test.ts pattern) ───────────────

export const DEFAULT_CONFIG: AppConfig = {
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
};

const DEFAULT_STATS: StatsState = {
  visibleCount: 0,
  totalSize: 0,
  totalDuration: 0,
};

// ─── Panel state mock shape ──────────────────────────────────────────────────

export interface PanelStateMock {
  // ── Data ────────────────────────────────────────────────────────────────
  addRequest: ReturnType<typeof vi.fn>;
  clearRequests: ReturnType<typeof vi.fn>;
  hasRequest: ReturnType<typeof vi.fn>;
  getRequest: ReturnType<typeof vi.fn>;
  deleteRequestById: ReturnType<typeof vi.fn>;
  getAllRequests: ReturnType<typeof vi.fn>;
  getRequestMap: ReturnType<typeof vi.fn>;

  // ── Filter ─────────────────────────────────────────────────────────────
  getFilteredIds: ReturnType<typeof vi.fn>;
  addFilteredId: ReturnType<typeof vi.fn>;
  removeFromFiltered: ReturnType<typeof vi.fn>;

  // ── Selection ──────────────────────────────────────────────────────────
  getSelectedId: ReturnType<typeof vi.fn>;
  setSelectedId: ReturnType<typeof vi.fn>;

  // ── Pause ──────────────────────────────────────────────────────────────
  getIsPaused: ReturnType<typeof vi.fn>;
  setIsPaused: ReturnType<typeof vi.fn>;

  // ── Tab ────────────────────────────────────────────────────────────────
  getActiveTab: ReturnType<typeof vi.fn>;
  setActiveTab: ReturnType<typeof vi.fn>;

  // ── Filters (text/type/user/status/method/hasParam) ───────────────────
  getFilterText: ReturnType<typeof vi.fn>;
  setFilterText: ReturnType<typeof vi.fn>;
  getFilterEventType: ReturnType<typeof vi.fn>;
  setFilterEventType: ReturnType<typeof vi.fn>;
  getFilterUserId: ReturnType<typeof vi.fn>;
  setFilterUserId: ReturnType<typeof vi.fn>;
  getFilterStatus: ReturnType<typeof vi.fn>;
  setFilterStatus: ReturnType<typeof vi.fn>;
  getFilterMethod: ReturnType<typeof vi.fn>;
  setFilterMethod: ReturnType<typeof vi.fn>;
  getFilterHasParam: ReturnType<typeof vi.fn>;
  setFilterHasParam: ReturnType<typeof vi.fn>;
  resetFilters: ReturnType<typeof vi.fn>;

  // ── Page navigations ───────────────────────────────────────────────────
  getPageNavigations: ReturnType<typeof vi.fn>;
  addPageNavigation: ReturnType<typeof vi.fn>;
  clearPageNavigations: ReturnType<typeof vi.fn>;
  getActivePageFilter: ReturnType<typeof vi.fn>;
  setActivePageFilter: ReturnType<typeof vi.fn>;

  // ── Stats ──────────────────────────────────────────────────────────────
  getStats: ReturnType<typeof vi.fn>;
  resetStats: ReturnType<typeof vi.fn>;
  updateStats: ReturnType<typeof vi.fn>;
  incrementStats: ReturnType<typeof vi.fn>;

  // ── Providers ──────────────────────────────────────────────────────────
  getActiveProviders: ReturnType<typeof vi.fn>;
  getHiddenProviders: ReturnType<typeof vi.fn>;
  addHiddenProvider: ReturnType<typeof vi.fn>;
  removeHiddenProvider: ReturnType<typeof vi.fn>;
  isProviderHidden: ReturnType<typeof vi.fn>;

  // ── Render queue ───────────────────────────────────────────────────────
  getPendingRequests: ReturnType<typeof vi.fn>;
  addPendingRequest: ReturnType<typeof vi.fn>;
  clearPendingRequests: ReturnType<typeof vi.fn>;
  getRafId: ReturnType<typeof vi.fn>;
  setRafId: ReturnType<typeof vi.fn>;

  // ── Config ─────────────────────────────────────────────────────────────
  getConfig: ReturnType<typeof vi.fn>;
  loadConfig: ReturnType<typeof vi.fn>;
  syncHiddenProviders: ReturnType<typeof vi.fn>;
  updateConfig: ReturnType<typeof vi.fn>;
  updateConfigImmediate: ReturnType<typeof vi.fn>;
  resetConfig: ReturnType<typeof vi.fn>;

  // ── Adobe env state ────────────────────────────────────────────────────
  adobeEnvState: {
    isOverrideActive: boolean;
    overrideUrl: string | null;
    detectedEnv: 'dev' | 'acc' | 'prod' | 'unknown';
    detectedUrl: string | null;
  };
}

// ─── Factory ─────────────────────────────────────────────────────────────────

export function createMockState(overrides?: Partial<PanelStateMock>): PanelStateMock {
  return {
    // ── Data ──────────────────────────────────────────────────────────────
    addRequest: vi.fn(),
    clearRequests: vi.fn(),
    hasRequest: vi.fn(() => false),
    getRequest: vi.fn(() => undefined),
    deleteRequestById: vi.fn(),
    getAllRequests: vi.fn(() => [] as ParsedRequest[]),
    getRequestMap: vi.fn(() => new Map<string, ParsedRequest>()),

    // ── Filter ────────────────────────────────────────────────────────────
    getFilteredIds: vi.fn(() => new Set<string>()),
    addFilteredId: vi.fn(),
    removeFromFiltered: vi.fn(),

    // ── Selection ─────────────────────────────────────────────────────────
    getSelectedId: vi.fn(() => null),
    setSelectedId: vi.fn(),

    // ── Pause ──────────────────────────────────────────────────────────────
    getIsPaused: vi.fn(() => false),
    setIsPaused: vi.fn(),

    // ── Tab ────────────────────────────────────────────────────────────────
    getActiveTab: vi.fn(() => 'network' as const),
    setActiveTab: vi.fn(),

    // ── Filters ────────────────────────────────────────────────────────────
    getFilterText: vi.fn(() => ''),
    setFilterText: vi.fn(),
    getFilterEventType: vi.fn(() => ''),
    setFilterEventType: vi.fn(),
    getFilterUserId: vi.fn(() => ''),
    setFilterUserId: vi.fn(),
    getFilterStatus: vi.fn(() => ''),
    setFilterStatus: vi.fn(),
    getFilterMethod: vi.fn(() => '' as const),
    setFilterMethod: vi.fn(),
    getFilterHasParam: vi.fn(() => ''),
    setFilterHasParam: vi.fn(),
    resetFilters: vi.fn(),

    // ── Page navigations ──────────────────────────────────────────────────
    getPageNavigations: vi.fn(() => [] as PageNavigation[]),
    addPageNavigation: vi.fn(),
    clearPageNavigations: vi.fn(),
    getActivePageFilter: vi.fn(() => null),
    setActivePageFilter: vi.fn(),

    // ── Stats ──────────────────────────────────────────────────────────────
    getStats: vi.fn(() => DEFAULT_STATS),
    resetStats: vi.fn(),
    updateStats: vi.fn(),
    incrementStats: vi.fn(),

    // ── Providers ─────────────────────────────────────────────────────────
    getActiveProviders: vi.fn(() => new Set<string>()),
    getHiddenProviders: vi.fn(() => new Set<string>()),
    addHiddenProvider: vi.fn(),
    removeHiddenProvider: vi.fn(),
    isProviderHidden: vi.fn(() => false),

    // ── Render queue ──────────────────────────────────────────────────────
    getPendingRequests: vi.fn(() => []),
    addPendingRequest: vi.fn(),
    clearPendingRequests: vi.fn(),
    getRafId: vi.fn(() => null),
    setRafId: vi.fn(),

    // ── Config ────────────────────────────────────────────────────────────
    getConfig: vi.fn(() => DEFAULT_CONFIG),
    loadConfig: vi.fn(() => Promise.resolve()),
    syncHiddenProviders: vi.fn(),
    updateConfig: vi.fn(),
    updateConfigImmediate: vi.fn(),
    resetConfig: vi.fn(),

    // ── Adobe env state ───────────────────────────────────────────────────
    adobeEnvState: {
      isOverrideActive: false,
      overrideUrl: null,
      detectedEnv: 'unknown',
      detectedUrl: null,
    },

    ...overrides,
  };
}

/**
 * Install the mock state module. Call once at module top-level with
 * vi.mock hoisting via vi.hoisted().
 *
 * Pattern:
 *   const state = vi.hoisted(() => createMockState());
 *   vi.mock('@/panel/state', () => state);
 */
export function installMockState(state: PanelStateMock): void {
  vi.doMock('@/panel/state', () => state);
}

/**
 * Reset all state mock return values to their factory defaults.
 * Call in `beforeEach` to ensure test isolation.
 */
export function resetMockState(state: PanelStateMock): void {
  // Reset return values (not call history — vi.clearAllMocks handles that)
  state.hasRequest.mockImplementation(() => false);
  state.getRequest.mockImplementation(() => undefined);
  state.getAllRequests.mockImplementation(() => [] as ParsedRequest[]);
  state.getRequestMap.mockImplementation(() => new Map<string, ParsedRequest>());
  state.getFilteredIds.mockImplementation(() => new Set<string>());
  state.getSelectedId.mockImplementation(() => null);
  state.getIsPaused.mockImplementation(() => false);
  state.getActiveTab.mockImplementation(() => 'network' as const);
  state.getFilterText.mockImplementation(() => '');
  state.getFilterEventType.mockImplementation(() => '');
  state.getFilterUserId.mockImplementation(() => '');
  state.getFilterStatus.mockImplementation(() => '');
  state.getFilterMethod.mockImplementation(() => '' as const);
  state.getFilterHasParam.mockImplementation(() => '');
  state.getPageNavigations.mockImplementation(() => [] as PageNavigation[]);
  state.getActivePageFilter.mockImplementation(() => null);
  state.getStats.mockImplementation(() => DEFAULT_STATS);
  state.getActiveProviders.mockImplementation(() => new Set<string>());
  state.getHiddenProviders.mockImplementation(() => new Set<string>());
  state.isProviderHidden.mockImplementation(() => false);
  state.getPendingRequests.mockImplementation(() => []);
  state.getRafId.mockImplementation(() => null);
  state.getConfig.mockImplementation(() => DEFAULT_CONFIG);
  state.adobeEnvState = {
    isOverrideActive: false,
    overrideUrl: null,
    detectedEnv: 'unknown',
    detectedUrl: null,
  };

  vi.clearAllMocks();
}
