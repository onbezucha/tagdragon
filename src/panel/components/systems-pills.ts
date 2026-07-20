// ─── SYSTEMS PILLS (Row 3) ───────────────────────────────────────────────────
// Renders provider pills with count badges in the toolbar's Row 3.
// Each pill shows the provider name, a brand-colored dot, and a request count.
// Clicking a pill toggles the provider's hidden state (A1 — inverse toggle).

import { escapeHtml } from '@/shared/escape';
import { computeProviderStats, type ProviderStat } from '../utils/provider-stats';
import { getAllRequests, getHiddenProviders } from '../state';
import { getProviderColor, getProviderGlow } from '@/shared/provider-brand-colors';
import { toggleProviderByName } from './provider-filter';

const MAX_PILLS = 12; // Limit to prevent overflow on narrow panels

/**
 * Callbacks passed in from the panel init (avoids circular import with filter-callbacks.ts).
 */
let _applyFilters: () => void = () => {};
let _updateActiveFilters: () => void = () => {};

/**
 * Render systems pills into the Row 3 container.
 * Each pill shows the provider name, a colored dot, and a count badge.
 * Active state reflects the current hiddenProviders set (active = visible).
 * Called whenever the request list updates.
 */
export function renderSystemsPills(): void {
  const container = document.getElementById('systems-pills-container');
  if (!container) return;

  const requests = getAllRequests();
  if (requests.length === 0) {
    container.innerHTML = '';
    return;
  }

  const hiddenProviders = getHiddenProviders();
  const stats = computeProviderStats(requests).slice(0, MAX_PILLS);

  const html = stats
    .map((stat) => {
      const color = getProviderColor(stat.name);
      const glow = getProviderGlow(stat.name);
      // Active = provider is VISIBLE (not in hiddenProviders).
      const isActive = !hiddenProviders.has(stat.name);
      const errorBadge =
        stat.errorCount > 0 ? `<span class="systems-pill-errors">${stat.errorCount}</span>` : '';
      return `
        <div class="systems-pill ${isActive ? 'active' : 'inactive'}"
             data-provider="${escapeHtml(stat.name)}"
             style="--provider-color: ${color}; --provider-glow: ${glow};"
             title="${escapeHtml(stat.name)} — click to toggle visibility">
          <span class="systems-pill-dot"></span>
          <span class="systems-pill-name">${escapeHtml(stat.name)}</span>
          <span class="systems-pill-count">${stat.count}</span>
          ${errorBadge}
        </div>
      `;
    })
    .join('');

  container.innerHTML = html;
}

/**
 * Initialize systems pills click actions.
 * Clicking a pill toggles the provider's hidden state via toggleProviderByName,
 * which triggers the full filter pipeline (request list, status bar, filter bar,
 * provider popover, badge). The pills themselves re-render automatically via
 * renderSystemsPills() which is called from updateStatusBar().
 *
 * @param applyFiltersCallback    doApplyFilters from filter-callbacks.ts
 * @param updateActiveFiltersCallback doUpdateActiveFilters from filter-callbacks.ts
 */
export function initSystemsPillsActions(
  applyFiltersCallback: () => void,
  updateActiveFiltersCallback: () => void
): void {
  _applyFilters = applyFiltersCallback;
  _updateActiveFilters = updateActiveFiltersCallback;

  const container = document.getElementById('systems-pills-container');
  container?.addEventListener('click', (e: MouseEvent) => {
    const pill = (e.target as HTMLElement).closest('.systems-pill') as HTMLElement | null;
    if (!pill) return;
    const providerName = pill.dataset.provider;
    if (!providerName) return;

    // Toggle the provider's hidden state. This triggers the full filter pipeline,
    // which in turn calls updateStatusBar() → renderSystemsPills() to re-render
    // the pills with fresh active/inactive state.
    toggleProviderByName(providerName, _applyFilters, _updateActiveFilters);
  });
}

// Re-export ProviderStat for any consumers that might need the type.
export type { ProviderStat };
