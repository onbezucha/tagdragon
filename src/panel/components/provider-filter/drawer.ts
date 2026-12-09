// ═══════════════════════════════════════════════════════════════════════════
// PROVIDERS DRAWER — collapsible left panel with provider toggles + HTTP filters.
// "Open" means expanded; collapsed it stays visible as a narrow icon rail.
// ═══════════════════════════════════════════════════════════════════════════

import { DOM, qsa } from '../../utils/dom';
import { loadPanelSetting, savePanelSetting } from '../../utils/persistence';
import {
  getActiveProviders,
  getHiddenProviders,
  syncHiddenProviders,
  getFilterStatus,
  setFilterStatus,
  getFilterMethod,
  setFilterMethod,
  getAllRequests,
} from '../../state';
import { updateGroupStates, updateHiddenBadge, updateFooterSummary } from './pill-dom-updates';

// ─── TYPES ────────────────────────────────────────────────────────────────

export interface ProviderFilterContext {
  doApplyFilters: () => void;
  doUpdateActiveFilters: () => void;
}

// ─── STATE ────────────────────────────────────────────────────────────────

let ctx: ProviderFilterContext | null = null;
let drawerOpen = false;
let drawerTouched = false; // user toggled before the persisted state loaded

const DRAWER_SETTING_KEY = 'providers-drawer';
/** Below this window width the drawer starts collapsed unless the user opened it before. */
const DRAWER_AUTO_OPEN_MIN_WIDTH = 1100;

// ─── HTTP FILTER CONSTANTS ───────────────────────────────────────────────

const STATUS_PREFIXES = ['2xx', '3xx', '4xx', '5xx'] as const;
const METHODS: readonly ('GET' | 'POST')[] = ['GET', 'POST'];

/**
 * Count requests by status prefix.
 */
function countByStatusPrefix(): Record<string, number> {
  const counts: Record<string, number> = {};
  getAllRequests().forEach((req) => {
    const prefix = req.status ? String(req.status)[0] + 'xx' : null;
    if (prefix) counts[prefix] = (counts[prefix] || 0) + 1;
  });
  return counts;
}

/**
 * Count requests by method.
 */
function countByMethod(): Record<string, number> {
  const counts: Record<string, number> = {};
  getAllRequests().forEach((req) => {
    counts[req.method] = (counts[req.method] || 0) + 1;
  });
  return counts;
}

/**
 * Render status and method filter pills in the popover.
 */
function renderHttpFilterPills(): void {
  // ─── Status pills ──────────────────────────────────────────────────────
  const statusContainer = document.getElementById('http-status-pills');
  if (!statusContainer) return;

  statusContainer.innerHTML = '';
  const statusCounts = countByStatusPrefix();
  const activeStatus = getFilterStatus();

  STATUS_PREFIXES.forEach((prefix) => {
    const pill = document.createElement('div');
    pill.className = `hpill${activeStatus === prefix ? ' active' : ''}`;
    pill.dataset.prefix = prefix;
    pill.innerHTML = `${prefix} <span class="hpill-count">${statusCounts[prefix] || 0}</span>`;
    pill.addEventListener('click', () => {
      const current = getFilterStatus();
      setFilterStatus(current === prefix ? '' : prefix);
      refreshHttpFilterPillStates();
      ctx?.doApplyFilters();
      ctx?.doUpdateActiveFilters();
    });
    statusContainer.appendChild(pill);
  });

  // ─── Method pills ──────────────────────────────────────────────────────
  const methodContainer = document.getElementById('http-method-pills');
  if (!methodContainer) return;

  methodContainer.innerHTML = '';
  const methodCounts = countByMethod();
  const activeMethod = getFilterMethod();

  METHODS.forEach((method) => {
    const pill = document.createElement('div');
    pill.className = `hpill${activeMethod === method ? ' active' : ''}`;
    pill.dataset.method = method;
    pill.innerHTML = `${method} <span class="hpill-count">${methodCounts[method] || 0}</span>`;
    pill.addEventListener('click', () => {
      const current = getFilterMethod();
      setFilterMethod(current === method ? '' : method);
      refreshHttpFilterPillStates();
      ctx?.doApplyFilters();
      ctx?.doUpdateActiveFilters();
    });
    methodContainer.appendChild(pill);
  });
}

/**
 * Refresh active states and counts on HTTP filter pills.
 * Called after filter changes and after new requests arrive.
 */
export function refreshHttpFilterPillStates(): void {
  const activeStatus = getFilterStatus();
  const activeMethod = getFilterMethod();
  const statusCounts = countByStatusPrefix();
  const methodCounts = countByMethod();

  // Status pills
  document.querySelectorAll('#http-status-pills .hpill').forEach((pill) => {
    const el = pill as HTMLElement;
    const prefix = el.dataset.prefix;
    el.classList.toggle('active', activeStatus === prefix);
    const countEl = el.querySelector('.hpill-count');
    if (countEl) countEl.textContent = String(statusCounts[prefix || ''] || 0);
  });

  // Method pills
  document.querySelectorAll('#http-method-pills .hpill').forEach((pill) => {
    const el = pill as HTMLElement;
    const method = el.dataset.method;
    el.classList.toggle('active', activeMethod === method);
    const countEl = el.querySelector('.hpill-count');
    if (countEl) countEl.textContent = String(methodCounts[method || ''] || 0);
  });
}

// ─── SHOW/HIDE BUTTON STATES ──────────────────────────────────────────────

/**
 * Update disabled states for Show All / Hide All buttons based on current provider visibility.
 */
function updateShowHideButtons(): void {
  const hiddenProviders = getHiddenProviders();
  const activeProviders = getActiveProviders();
  const $showAll = document.getElementById('btn-show-all-providers') as HTMLButtonElement;
  const $hideAll = document.getElementById('btn-hide-all-providers') as HTMLButtonElement;

  if ($showAll) {
    $showAll.disabled = hiddenProviders.size === 0;
    $showAll.classList.toggle('disabled-action', hiddenProviders.size === 0);
  }
  if ($hideAll) {
    $hideAll.disabled = activeProviders.size > 0 && hiddenProviders.size === activeProviders.size;
    $hideAll.classList.toggle('disabled-action', hiddenProviders.size === activeProviders.size);
  }
}

/**
 * Update show/hide button states when a provider pill is toggled.
 * Exported so pill-rendering.ts can call it after toggleProvider.
 */
export function onProviderPillToggled(): void {
  updateShowHideButtons();
}

// ─── PUBLIC API ────────────────────────────────────────────────────────────

export function initProvidersDrawer(context: ProviderFilterContext): void {
  ctx = context;

  // Search input — filter pills in real-time
  DOM.providerSearchInput?.addEventListener('input', () => {
    const q = DOM.providerSearchInput!.value.toLowerCase();
    document.querySelectorAll('.ppill').forEach((pill) => {
      const name = ((pill as HTMLElement).dataset.provider ?? '').toLowerCase();
      pill.classList.toggle('search-hidden', !name.includes(q));
    });
    // Hide/show groups that have no visible pills
    document.querySelectorAll('.pgroup').forEach((group) => {
      const visiblePills = group.querySelectorAll('.ppill:not(.search-hidden)');
      group.classList.toggle('search-empty', visiblePills.length === 0);
    });
  });

  // Show all button
  document.getElementById('btn-show-all-providers')?.addEventListener('click', () => {
    const hiddenProviders = getHiddenProviders();
    hiddenProviders.clear();
    // Update all pills to active state
    qsa('.ppill').forEach((p) => {
      p.classList.remove('inactive');
      p.classList.add('active');
      const iconEl = p.querySelector('.ppill-icon');
      iconEl?.classList.remove('icon-hidden');
    });
    syncHiddenProviders();
    updateGroupStates();
    updateFooterSummary();
    updateHiddenBadge();
    updateShowHideButtons();
    ctx?.doApplyFilters();
    ctx?.doUpdateActiveFilters();
  });

  // Hide all button
  document.getElementById('btn-hide-all-providers')?.addEventListener('click', () => {
    const hiddenProviders = getHiddenProviders();
    const activeProviders = getActiveProviders();
    for (const p of activeProviders) hiddenProviders.add(p);
    // Update all pills to inactive state
    qsa('.ppill').forEach((p) => {
      p.classList.remove('active');
      p.classList.add('inactive');
      const iconEl = p.querySelector('.ppill-icon');
      iconEl?.classList.add('icon-hidden');
    });
    syncHiddenProviders();
    updateGroupStates();
    updateFooterSummary();
    updateHiddenBadge();
    updateShowHideButtons();
    ctx?.doApplyFilters();
    ctx?.doUpdateActiveFilters();
  });

  // Render HTTP filter pills
  renderHttpFilterPills();

  void restoreDrawerState();
}

/** Restore the persisted open/closed state; default to open on wide panels. */
async function restoreDrawerState(): Promise<void> {
  let saved: string | null = null;
  try {
    saved = await loadPanelSetting(DRAWER_SETTING_KEY);
  } catch {
    // storage unavailable — fall back to the width-based default
  }
  if (drawerTouched) return;
  const shouldOpen = saved ? saved === 'open' : window.innerWidth >= DRAWER_AUTO_OPEN_MIN_WIDTH;
  if (shouldOpen && !drawerOpen) setDrawerOpen(true);
}

function setDrawerOpen(open: boolean): void {
  drawerOpen = open;
  DOM.providersDrawer?.classList.toggle('visible', open);
  DOM.main?.classList.toggle('drawer-open', open); // reserves the left gutter in #main
  document.getElementById('btn-providers-toggle')?.setAttribute('aria-expanded', String(open));
  if (open) {
    refreshHttpFilterPillStates();
    updateShowHideButtons();
  }
}

function openProviderFilter(): void {
  drawerTouched = true;
  setDrawerOpen(true);
  void savePanelSetting(DRAWER_SETTING_KEY, 'open');
}

export function closeProviderFilter(): void {
  drawerTouched = true;
  setDrawerOpen(false);
  void savePanelSetting(DRAWER_SETTING_KEY, 'closed');
  // Clear search input on close
  if (DOM.providerSearchInput) {
    DOM.providerSearchInput.value = '';
    // Reset pill visibility
    qsa('.ppill').forEach((pill) => {
      pill.classList.remove('search-hidden');
    });
    qsa('.pgroup').forEach((group) => {
      group.classList.remove('search-empty');
    });
  }
}

export function toggleProviderFilter(): void {
  if (drawerOpen) {
    closeProviderFilter();
  } else {
    openProviderFilter();
  }
}

/**
 * Check if the providers drawer is currently expanded.
 */
export function isProviderFilterOpen(): boolean {
  return drawerOpen;
}
