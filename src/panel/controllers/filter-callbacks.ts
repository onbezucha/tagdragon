// ─── SHARED FILTER CALLBACKS ──────────────────────────────────────────────────
// Centralized filter callback definitions used by both network and toolbar controllers.

import { applyFilters } from '../utils/filter';
import { updateRowVisibility } from '../components/request-list';
import { updateStatusBar } from '../components/status-bar';
import { refreshHttpFilterPillStates } from '../components/provider-filter';
import { updateActiveFilters } from '../components/filter-bar';
import { getViewModeManager } from '../views/view-mode-accessor';

export function doApplyFilters(): void {
  applyFilters(updateRowVisibility, updateStatusBar);
  refreshHttpFilterPillStates();
  // Notify the active view mode so views like Grouped/Script Tree/Stack
  // can refresh against the fresh filter state. Must run AFTER applyFilters
  // has updated state.getFilteredIds() so the views read fresh data.
  getViewModeManager()?.notifyFilterChange();
}

export function doUpdateActiveFilters(): void {
  updateActiveFilters(doApplyFilters);
}
