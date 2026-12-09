// ─── FILTER CALLBACKS TESTS ──────────────────────────────────────────────────
// Tests for src/panel/controllers/filter-callbacks.ts — small wiring module
// (23 lines) that chains filter application to status bar, pills, view manager.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Mocks ──────────────────────────────────────────────────────────────────

const applyFilters = vi.fn();
const updateRowVisibility = vi.fn();
const updateStatusBar = vi.fn();
const refreshHttpFilterPillStates = vi.fn();
const updateActiveFilters = vi.fn();
const notifyFilterChange = vi.fn();
const getViewModeManager = vi.fn();

vi.mock('@/panel/utils/filter', () => ({
  applyFilters: (...args: unknown[]): unknown => applyFilters(...args),
}));

vi.mock('@/panel/components/request-list', () => ({
  updateRowVisibility: (...args: unknown[]): unknown => updateRowVisibility(...args),
}));

vi.mock('@/panel/components/status-bar', () => ({
  updateStatusBar: (...args: unknown[]): unknown => updateStatusBar(...args),
}));

vi.mock('@/panel/components/provider-filter', () => ({
  refreshHttpFilterPillStates: (...args: unknown[]): unknown =>
    refreshHttpFilterPillStates(...args),
}));

vi.mock('@/panel/components/filter-bar', () => ({
  updateActiveFilters: (...args: unknown[]): unknown => updateActiveFilters(...args),
}));

vi.mock('@/panel/views/view-mode-accessor', () => ({
  getViewModeManager: (): unknown => getViewModeManager(),
}));

// ─── Import under test ──────────────────────────────────────────────────────

import { doApplyFilters, doUpdateActiveFilters } from '@/panel/controllers/filter-callbacks';

// ─── Setup ──────────────────────────────────────────────────────────────────

beforeEach(() => {
  applyFilters.mockReset();
  updateRowVisibility.mockReset();
  updateStatusBar.mockReset();
  refreshHttpFilterPillStates.mockReset();
  updateActiveFilters.mockReset();
  notifyFilterChange.mockReset();
  getViewModeManager.mockReset();
});

// ─── doApplyFilters ─────────────────────────────────────────────────────────

describe('doApplyFilters', () => {
  it('chains applyFilters → refreshPills → notifyFilterChange', () => {
    getViewModeManager.mockReturnValue({ notifyFilterChange });

    doApplyFilters();

    expect(applyFilters).toHaveBeenCalledTimes(1);
    expect(refreshHttpFilterPillStates).toHaveBeenCalledTimes(1);
    expect(notifyFilterChange).toHaveBeenCalledTimes(1);
  });

  it('passes 2 callbacks to applyFilters (updateRowVisibility, updateStatusBar)', () => {
    getViewModeManager.mockReturnValue({ notifyFilterChange });

    doApplyFilters();

    // applyFilters is wrapped through vi.mock, so we cannot use toHaveBeenCalledWith
    // with exact identity. Assert structural: exactly 2 args, both are functions.
    const args = applyFilters.mock.calls[0];
    expect(args).toHaveLength(2);
    expect(typeof args[0]).toBe('function');
    expect(typeof args[1]).toBe('function');
  });

  it('does not call notifyFilterChange when view mode manager is missing', () => {
    getViewModeManager.mockReturnValue(null);

    doApplyFilters();

    expect(notifyFilterChange).not.toHaveBeenCalled();
    // Other functions still run
    expect(applyFilters).toHaveBeenCalled();
    expect(refreshHttpFilterPillStates).toHaveBeenCalled();
  });

  // Note: When the view mode manager exists but doesn't implement notifyFilterChange,
  // production code at filter-callbacks.ts:17 invokes the missing method via `?.()`
  // which throws TypeError. This is a latent bug but out of scope for Phase 4.
  // Documenting current behavior so a future fix has a regression anchor:
  it('documents current TypeError when manager exists without notifyFilterChange', () => {
    getViewModeManager.mockReturnValue({});
    expect(() => doApplyFilters()).toThrow(TypeError);
  });

  it('calls applyFilters before notifyFilterChange (state must be fresh)', () => {
    const callOrder: string[] = [];
    applyFilters.mockImplementation(() => callOrder.push('applyFilters'));
    refreshHttpFilterPillStates.mockImplementation(() =>
      callOrder.push('refreshHttpFilterPillStates')
    );
    notifyFilterChange.mockImplementation(() => callOrder.push('notifyFilterChange'));
    getViewModeManager.mockReturnValue({ notifyFilterChange });

    doApplyFilters();

    expect(callOrder.indexOf('applyFilters')).toBeLessThan(callOrder.indexOf('notifyFilterChange'));
  });
});

// ─── doUpdateActiveFilters ──────────────────────────────────────────────────

describe('doUpdateActiveFilters', () => {
  it('calls updateActiveFilters with doApplyFilters as the onRemove callback', () => {
    doUpdateActiveFilters();

    expect(updateActiveFilters).toHaveBeenCalledTimes(1);
    // First argument should be a function (the doApplyFilters reference)
    const arg = updateActiveFilters.mock.calls[0][0];
    expect(typeof arg).toBe('function');
  });

  it('the passed callback triggers full filter pipeline when invoked', () => {
    getViewModeManager.mockReturnValue({ notifyFilterChange });

    doUpdateActiveFilters();
    // Manually invoke the callback that was passed
    const callback = updateActiveFilters.mock.calls[0][0] as () => void;
    callback();

    expect(applyFilters).toHaveBeenCalled();
    expect(refreshHttpFilterPillStates).toHaveBeenCalled();
    expect(notifyFilterChange).toHaveBeenCalled();
  });
});
