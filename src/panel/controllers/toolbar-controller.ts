// ═══════════════════════════════════════════════════════════════════════════
// TOOLBAR CONTROLLER
// Handles all toolbar event wiring, quick actions, pause UI, and search/filter.
// Extracted from src/panel/index.ts
// ═══════════════════════════════════════════════════════════════════════════

import * as state from '../state';
import * as dlState from '../datalayer/state';
import { DOM } from '../utils/dom';
import { selectRequest, closeDetailPane } from '../components/detail-pane';

import { clearAllCookies, clearConsentOverride } from '../components/consent-panel';
import { closeInfoPopover } from '../components/info-popover';
import { toggleSettings } from '../components/settings-drawer';
import { toggleProviderFilter } from '../components/provider-filter';
import { closeDlFilterPopover } from '../components/dl-filter-popover';
import { closeSessionModal } from '../session/session-ui';
import { setActiveDlRow, exportDlJson } from '../datalayer/components/push-list';
import { selectDlPush } from '../datalayer/components/push-detail';
import { dlClearAll } from './datalayer-controller';
import { clearNetworkData, getExportRequests, getExportHostname } from './network-controller';
import { downloadJson } from '../utils/export';

import { doApplyFilters, doUpdateActiveFilters } from './filter-callbacks';
import { FILTER_DEBOUNCE_MS } from '@/shared/constants';

// ─── HELPER: get active view from DOM (state.getActiveView() does not exist) ───
function getActiveView(): 'network' | 'datalayer' {
  const dlCtx = document.getElementById('datalayer-context');
  return dlCtx && dlCtx.style.display !== 'none' ? 'datalayer' : 'network';
}

// ─── TIMING CONSTANTS ───────────────────────────────────────────────────────

const COOKIE_RESET_TIMEOUT_MS = 2000;

// ─── CALLBACKS ───────────────────────────────────────────────────────────────

import { getGotoNetworkRequest } from './datalayer-controller';

function doSelectRequest(data: import('@/types/request').ParsedRequest, row: HTMLElement): void {
  selectRequest(data, row);
}

function doSelectPush(push: import('@/types/datalayer').DataLayerPush, row: HTMLElement): void {
  dlState.setDlSelectedId(push.id);
  setActiveDlRow(row);
  selectDlPush(push, row, getGotoNetworkRequest()!);
}

// ─── PAUSE UI SYNC ───────────────────────────────────────────────────────────

/**
 * Toggle pause/play icon and text visibility on a pause button.
 */
function togglePauseButtonState(
  btn: HTMLElement | null,
  paused: boolean,
  tooltipActive: string,
  tooltipInactive: string
): void {
  if (!btn) return;
  btn.classList.toggle('active', paused);
  const pauseIcon = btn.querySelector('.pause-icon') as HTMLElement;
  const playIcon = btn.querySelector('.play-icon') as HTMLElement;
  const pauseText = btn.querySelector('.pause-text') as HTMLElement;
  const playText = btn.querySelector('.play-text') as HTMLElement;
  if (pauseIcon) pauseIcon.style.display = paused ? 'none' : '';
  if (playIcon) playIcon.style.display = paused ? '' : 'none';
  if (pauseText) pauseText.style.display = paused ? 'none' : '';
  if (playText) playText.style.display = paused ? '' : 'none';
  btn.dataset.tooltip = paused ? tooltipActive : tooltipInactive;
}

/**
 * Synchronize all pause-related UI elements across Network and DataLayer views.
 * This is the single source of truth for pause UI state.
 */
export function syncPauseUI(paused: boolean): void {
  // Sync state
  state.setIsPaused(paused);
  dlState.setDlIsPaused(paused);
  document.body.classList.toggle('paused', paused);

  // Pause button (icon-only, per-tab logic handled by toolbar-controller)
  const btnPause = document.getElementById('btn-pause');
  togglePauseButtonState(btnPause, paused, 'Resume capture (Space)', 'Pause capture (Space)');

  syncCaptureStatus();
}

/**
 * Sync the live capture status indicator (S5).
 * Reflects the current pause state — pulses when capturing, static when paused.
 */
export function syncCaptureStatus(): void {
  const statusEl = document.getElementById('capture-status');
  if (!statusEl) return;
  const isPaused = state.getIsPaused();
  statusEl.classList.toggle('capture-status--paused', isPaused);
  statusEl.dataset.tooltip = isPaused ? 'Capture paused' : 'Live capture active';
  const label = statusEl.querySelector('.capture-status-label');
  if (label) label.textContent = isPaused ? 'Paused' : 'Live';
}

// ─── QUICK ACTIONS ────────────────────────────────────────────────────────────

function applyWrapValuesClass(): void {
  document.body.classList.toggle('wrap-values', state.getConfig().wrapValues);
}

function applyCompactRowsClass(): void {
  document.body.classList.toggle('compact-rows', state.getConfig().compactRows);
}

// ─── EXPORT TOOLTIP SYNC ─────────────────────────────────────────────────────

function syncExportTooltip(): void {
  const btnExport = document.getElementById('btn-export');
  if (btnExport) {
    const dataset = getActiveView() === 'datalayer' ? 'DataLayer' : 'Network';
    btnExport.dataset.tooltip = `Export ${dataset} as JSON`;
  }
}

// ─── TOOLBAR EVENTS ─────────────────────────────────────────────────────────

/**
 * Initialize all toolbar event handlers.
 * Sets up click handlers for pause, clear, search, settings, popovers, export, cookies.
 */
/** Show a short message in the status bar (the menu closes on click, so tooltips go unseen). */
function flashStatus(message: string): void {
  const $stats = DOM.statusStats;
  if (!$stats) return;
  const original = $stats.textContent;
  $stats.textContent = message;
  setTimeout(() => {
    if ($stats.textContent === message) $stats.textContent = original;
  }, 3000);
}

export function initToolbarHandlers(): void {
  const btnClearAll = document.getElementById('btn-clear-all');
  const btnCloseDetail = document.getElementById('btn-close-detail');
  const btnExport = document.getElementById('btn-export');
  const btnClearCookies = document.getElementById('btn-clear-cookies') as HTMLButtonElement | null;
  const btnSettings = document.getElementById('btn-settings');

  // Clear button — clears ALL data (both network and datalayer)
  btnClearAll?.addEventListener('click', () => {
    // Each clear rewrites the shared status bar; clear the active view last so its text wins.
    if (getActiveView() === 'datalayer') {
      clearNetworkData();
      dlClearAll();
    } else {
      dlClearAll();
      clearNetworkData();
    }
  });

  // Per-tab clear — DataLayer (per-tab logic reads DOM via getActiveView helper)
  const btnClear = document.getElementById('btn-clear');
  btnClear?.addEventListener('click', () => {
    if (getActiveView() === 'datalayer') {
      dlClearAll();
    } else {
      clearNetworkData();
    }
  });

  // ─── PAUSE UI SYNC ─────────────────────────────────────────────────────────

  // Pause button
  const btnPause = document.getElementById('btn-pause');
  btnPause?.addEventListener('click', () => {
    const isPaused = !state.getIsPaused();
    syncPauseUI(isPaused);
  });

  // Expose for DevTools popup ↔ panel pause sync
  window.setPanelPaused = function (paused: boolean): void {
    syncPauseUI(paused);
  };

  window.isPanelPaused = function (): boolean {
    return state.getIsPaused();
  };

  // Search input
  let filterTimer: ReturnType<typeof setTimeout>;
  DOM.filterInput?.addEventListener('input', (e: Event) => {
    const value = (e.target as HTMLInputElement).value;
    state.setFilterText(value);
    const clearFilter = DOM.clearFilter;
    if (clearFilter) {
      clearFilter.style.display = value ? 'flex' : 'none';
    }
    clearTimeout(filterTimer);
    filterTimer = setTimeout(() => {
      doApplyFilters();
      doUpdateActiveFilters();
    }, FILTER_DEBOUNCE_MS);
  });

  DOM.clearFilter?.addEventListener('click', () => {
    state.setFilterText('');
    if (DOM.filterInput) DOM.filterInput.value = '';
    const clearFilter = DOM.clearFilter;
    if (clearFilter) clearFilter.style.display = 'none';
    doApplyFilters();
    doUpdateActiveFilters();
  });

  const clearFilter = DOM.clearFilter;
  if (clearFilter) clearFilter.style.display = 'none';

  // Close detail button
  btnCloseDetail?.addEventListener('click', () => {
    closeDetailPane();
  });

  // Export button — per-tab logic (Network or DataLayer based on active view)
  btnExport?.addEventListener('click', () => {
    const hostname = getExportHostname();
    const timestamp = Date.now();

    try {
      if (getActiveView() === 'datalayer') {
        const filteredIds = dlState.getDlFilteredIds();
        const pushes = dlState.getAllDlPushes().filter((p) => filteredIds.has(p.id));
        exportDlJson(pushes);
      } else {
        downloadJson(
          { pageNavigations: state.getPageNavigations(), requests: getExportRequests() },
          `tagdragon-${hostname}-${timestamp}.json`
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      const $statusStats = document.getElementById('status-stats');
      if ($statusStats) {
        const original = $statusStats.textContent;
        $statusStats.textContent = `Export failed: ${message}`;
        setTimeout(() => {
          $statusStats.textContent = original;
        }, 5000);
      }
    }
  });

  // ─── FORMAT MENU EVENT SYNC (menu HTML removed; keep tooltip in sync via event) ──

  document.addEventListener('tagdragon:sync-export-tooltip', () => {
    syncExportTooltip();
  });

  // Clear cookies button
  btnClearCookies?.addEventListener('click', async () => {
    const originalTitle = btnClearCookies.dataset.tooltip || 'Delete all cookies on this site';
    btnClearCookies.disabled = true;
    btnClearCookies.dataset.tooltip = 'Deleting...';
    try {
      const count = await clearAllCookies();
      await clearConsentOverride();
      btnClearCookies.dataset.tooltip = `Deleted ${count} cookies`;
      flashStatus(`✓ Deleted ${count} cookies`);
      setTimeout(() => {
        btnClearCookies.dataset.tooltip = originalTitle;
        btnClearCookies.disabled = false;
      }, COOKIE_RESET_TIMEOUT_MS);
    } catch {
      btnClearCookies.dataset.tooltip = 'Error';
      flashStatus('Failed to delete cookies');
      setTimeout(() => {
        btnClearCookies.dataset.tooltip = originalTitle;
        btnClearCookies.disabled = false;
      }, COOKIE_RESET_TIMEOUT_MS);
    }
  });

  // Settings drawer
  btnSettings?.addEventListener('click', (e: Event) => {
    e.stopPropagation();
    toggleSettings();
  });

  document.addEventListener('click', (e: Event) => {
    const target = e.target as HTMLElement;
    if (!DOM.infoPopover?.contains(target) && !target.closest('#btn-info')) {
      closeInfoPopover();
    }
    if (
      !document.getElementById('dl-filter-popover')?.contains(target) &&
      !target.closest('#dl-btn-filter')
    ) {
      closeDlFilterPopover();
    }
    // Session modal (Phase 7C) — close on outside click.
    // Skip when the click is inside the modal or on the Save Session button.
    if (
      !document.getElementById('session-modal')?.contains(target) &&
      !target.closest('#btn-save-session')
    ) {
      closeSessionModal();
    }
  });

  // Providers drawer toggle
  const btnProviders = document.getElementById('btn-providers-toggle');
  btnProviders?.addEventListener('click', (e: Event) => {
    e.stopPropagation();
    toggleProviderFilter();
  });

  // ─── RELOAD PAGE (empty state) ──────────────────────────────────────────────

  const btnReloadPage = document.getElementById('btn-reload-page');
  btnReloadPage?.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'RELOAD_INSPECTED_TAB' }).catch(() => {});
  });
}

// ─── REQUEST LIST CLICK ──────────────────────────────────────────────────────

function initRequestListHandler(): void {
  DOM.list?.addEventListener('click', (e: Event) => {
    const row = (e.target as HTMLElement).closest('.req-row');
    if (!row) return;
    const id = (row as HTMLElement).dataset.id;
    if (!id) return;
    const data = state.getRequest(id);
    if (data) selectRequest(data, row as HTMLElement);
  });
}

// ─── EXPORTS ─────────────────────────────────────────────────────────────────

export {
  doSelectRequest,
  doSelectPush,
  applyWrapValuesClass,
  applyCompactRowsClass,
  initRequestListHandler,
};
