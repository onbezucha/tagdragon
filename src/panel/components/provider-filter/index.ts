// ═══════════════════════════════════════════════════════════════════════════
// PROVIDER FILTER — Public API
// Re-exports from pill-rendering and the providers drawer.
// ═══════════════════════════════════════════════════════════════════════════

import { updateGroupStates, updateFooterSummary, updateHiddenBadge } from './pill-dom-updates';

// ─── FROM PILL-RENDERING ──────────────────────────────────────────────────────

export {
  ensureProviderPill,
  resetProviderCounts,
  incrementProviderCount,
  decrementProviderCount,
  updateFilterBarVisibility,
} from './pill-rendering';

// ─── FROM DRAWER ─────────────────────────────────────────────────────────────

export {
  initProvidersDrawer,
  toggleProviderFilter,
  refreshHttpFilterPillStates,
  type ProviderFilterContext,
} from './drawer';

// ─── INIT PROVIDER BAR ────────────────────────────────────────────────────────

/**
 * Initialize provider bar UI state (tri-state indicators, footer, badge).
 * Safe to call at any time — reads current state and updates DOM.
 */
export function initProviderBar(): void {
  updateGroupStates();
  updateFooterSummary();
  updateHiddenBadge();
}
