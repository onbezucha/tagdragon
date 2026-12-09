// ─── PINNED VIEW ──────────────────────────────────────────────────────────────
// Shows pinned requests grouped by optional `group` field (Ungrouped fallback).
// Rows reuse the standard .req-row template via createRequestRow(data, false)
// so they don't pollute the shared _visibleRows cache used by Stream keyboard
// navigation. Detail pane selection calls selectRequest() which already
// handles missing heavy data with its own fallback states.

import type { ViewMode } from './view-mode';
import type { PinnedItem } from '@/types/view-mode';
import type { ParsedRequest } from '@/types/request';
import { DOM } from '../utils/dom';
import { restoreStreamVisibility } from './view-mode';
import { createRequestRow } from '../components/request-list';
import { selectRequest } from '../components/detail-pane';
import { getExportHostname } from '../controllers/network-controller';
import * as state from '../state';
import { PinnedStore } from './pinned-store';
import { setPinnedStore, isPinnedRequest as isPinnedRequestFromState } from './pinned-state';

// ─── MODULE-LEVEL STATE ───────────────────────────────────────────────────────

let pinnedStore: PinnedStore | null = null;

/**
 * Returns the singleton PinnedStore, or null if not yet initialized.
 */
export function getPinnedStore(): PinnedStore | null {
  return pinnedStore;
}

/**
 * Check whether a given requestId is currently pinned.
 *
 * Re-exported from ./pinned-state (the lightweight accessor module) so
 * existing callers and tests can keep importing it from pinned-view. The
 * actual lookup is delegated to the singleton registered via setPinnedStore,
 * which lets request-list.ts check pin state without creating a circular
 * import through this file (pinned-view imports createRequestRow from
 * request-list).
 */
export function isPinnedRequest(requestId: string): boolean {
  return isPinnedRequestFromState(requestId);
}

/**
 * Test-only helper: replace the module-level store singleton.
 * Production code should not call this — use initPinnedView() instead.
 */
export function _setPinnedStoreForTesting(store: PinnedStore | null): void {
  pinnedStore = store;
  // Mirror into the lightweight accessor so request-list.ts sees the same
  // store during tests that inject it directly.
  setPinnedStore(store);
}

// ─── BADGE ────────────────────────────────────────────────────────────────────

/**
 * Update the Pinned button badge in the view-mode bar.
 * Shows the count when > 0, hides the text otherwise.
 */
export function updatePinnedBadge(): void {
  const $badge = document.getElementById('pinned-badge');
  if (!$badge) return;
  const count = pinnedStore?.count() ?? 0;
  $badge.textContent = count > 0 ? String(count) : '';
}

// ─── ROW CREATION ─────────────────────────────────────────────────────────────

/**
 * Build a single pinned row as a DocumentFragment:
 *  - Outer wrapper (.pinned-row) — hosts the absolutely-positioned unpin button
 *  - Standard req-row (via createRequestRow with isVisible=false so it does
 *    NOT pollute the shared _visibleRows cache used by keyboard navigation)
 *  - Optional note line
 *  - Unpin button (×)
 */
function createPinnedRow(item: PinnedItem): DocumentFragment {
  const fragment = document.createDocumentFragment();

  const wrapper = document.createElement('div');
  wrapper.className = 'pinned-row';
  wrapper.dataset.pinId = item.pinId;

  // Standard row content. isVisible=false keeps _visibleRows cache clean.
  const row = createRequestRow(item.request, false);
  // createRequestRow(req, false) hides rows via .filtered-out CSS class
  // (input.css:315). PinnedView needs them VISIBLE here — the parent
  // pinned-row wrapper controls visibility, not the row itself. Remove the
  // hiding classes so pinned requests actually render. (Same overloaded-
  // boolean pattern as GroupedView.buildRowEl — see SPEC.md Phase 1.)
  row.classList.remove('filtered-out', 'provider-hidden');
  row.classList.add('is-pinned');
  wrapper.appendChild(row);

  if (item.note) {
    const noteEl = document.createElement('div');
    noteEl.className = 'pinned-note';
    noteEl.textContent = `📝 ${item.note}`;
    wrapper.appendChild(noteEl);
  }

  const unpinBtn = document.createElement('button');
  unpinBtn.className = 'unpin-btn';
  unpinBtn.dataset.tooltip = 'Unpin';
  unpinBtn.setAttribute('aria-label', 'Unpin event');
  unpinBtn.textContent = '×';
  unpinBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!pinnedStore) return;
    pinnedStore.unpin(item.pinId);
    void pinnedStore.save();
    updatePinnedBadge();
    if (activeViewRef) activeViewRef.render();
  });
  wrapper.appendChild(unpinBtn);

  fragment.appendChild(wrapper);
  return fragment;
}

// ─── GROUPING ─────────────────────────────────────────────────────────────────

interface PinnedGroup {
  label: string;
  items: PinnedItem[];
}

/**
 * Group items by their optional `group` field. Items without a group go under
 * "Ungrouped" (placed at the bottom for stable layout).
 */
function groupItems(items: PinnedItem[]): PinnedGroup[] {
  const grouped = new Map<string, PinnedItem[]>();
  const ungrouped: PinnedItem[] = [];

  for (const item of items) {
    if (item.group) {
      const arr = grouped.get(item.group);
      if (arr) arr.push(item);
      else grouped.set(item.group, [item]);
    } else {
      ungrouped.push(item);
    }
  }

  const result: PinnedGroup[] = [];
  const names = [...grouped.keys()].sort((a, b) => a.localeCompare(b));
  for (const name of names) {
    const list = grouped.get(name);
    if (list && list.length > 0) {
      result.push({ label: name, items: list });
    }
  }
  if (ungrouped.length > 0) {
    result.push({ label: 'Ungrouped', items: ungrouped });
  }
  return result;
}

// ─── VIEW ─────────────────────────────────────────────────────────────────────

// Tracks the active PinnedView instance so the pin/unpin click handler can
// trigger re-renders without coupling to the ViewModeManager. Updated via
// the setActivePinnedView / clearActivePinnedView helpers to keep the
// ViewMode class itself free of `this`-aliasing lint violations.
let activeViewRef: PinnedView | null = null;

function setActivePinnedView(view: PinnedView): void {
  activeViewRef = view;
}

function clearActivePinnedView(view: PinnedView): void {
  if (activeViewRef === view) activeViewRef = null;
}

export class PinnedView implements ViewMode {
  readonly id = 'pinned' as const;
  readonly label = 'Pinned';

  private container: HTMLElement | null = null;

  // Pre-bound container click handler. Captures pinnedStore via closure so we
  // don't need to alias `this`. Attached exactly once when the container is
  // first created (see activate()).
  private readonly _handleContainerClick = (e: Event): void => {
    const target = e.target as HTMLElement;
    // Ignore unpin button clicks — those have their own listeners.
    if (target.closest('.unpin-btn')) return;

    const wrapper = target.closest('.pinned-row') as HTMLElement | null;
    if (!wrapper) return;
    const pinId = wrapper.dataset.pinId;
    if (!pinId) return;
    if (!pinnedStore) return;

    const item = pinnedStore.get(pinId);
    if (!item) return;

    const innerRow = wrapper.querySelector('.req-row') as HTMLElement | null;
    if (!innerRow) return;

    selectRequest(item.request as ParsedRequest, innerRow);
  };

  activate(): void {
    if (!pinnedStore) return;

    // Hide standard request list and empty state
    if (DOM.list) DOM.list.style.display = 'none';
    if (DOM.empty) DOM.empty.style.display = 'none';

    // Create or reuse pinned container inside the list pane
    const listPane = DOM.list?.parentElement;
    if (!listPane) return;

    let container = document.getElementById('pinned-list') as HTMLElement | null;
    if (!container) {
      container = document.createElement('div');
      container.id = 'pinned-list';
      container.className = 'pinned-list';
      listPane.appendChild(container);
      // Attach row-click delegation ONCE — the container persists across
      // re-renders so we don't re-bind on every render.
      container.addEventListener('click', this._handleContainerClick);
    }
    container.style.display = '';
    this.container = container;

    // Register this view as the active instance via a helper to avoid
    // aliasing `this` (eslint @typescript-eslint/no-this-alias).
    setActivePinnedView(this);
    this.render();
  }

  deactivate(): void {
    // Restore standard request list display
    if (DOM.list) DOM.list.style.display = '';
    // BUG 1 (2025-07-09): decide empty-state visibility based on real
    // request count, not blindly. See view-mode.ts → restoreStreamVisibility().
    restoreStreamVisibility();

    if (this.container) {
      this.container.style.display = 'none';
    }
    clearActivePinnedView(this);
  }

  /**
   * Render the pinned view: grouped headers + rows.
   * Safe to call repeatedly; clears and re-renders.
   */
  render(): void {
    if (!pinnedStore || !this.container) return;

    this.container.innerHTML = '';

    const items = pinnedStore.getAll();
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'pinned-empty';
      empty.style.cssText =
        'padding:40px 20px;text-align:center;color:var(--text-3);font-size:12px;font-style:italic;';
      empty.textContent = 'No pinned events. Hover over a request and click 📌 to pin it.';
      this.container.appendChild(empty);
      return;
    }

    const groups = groupItems(items);
    for (const group of groups) {
      // Group header
      const header = document.createElement('div');
      header.className = 'pinned-group-header';
      const labelSpan = document.createElement('span');
      labelSpan.textContent = group.label;
      const countSpan = document.createElement('span');
      countSpan.className = 'pinned-group-count';
      countSpan.textContent = `(${group.items.length})`;
      header.appendChild(labelSpan);
      header.appendChild(countSpan);
      this.container.appendChild(header);

      // Rows
      for (const item of group.items) {
        this.container.appendChild(createPinnedRow(item));
      }
    }

    // Click delegation is attached ONCE in activate() — see container setup.
  }
}

// ─── INIT ─────────────────────────────────────────────────────────────────────

/**
 * Initialize the Pinned view: create the store, load from storage,
 * wire up the pin button click handler on the stream request list,
 * and update the badge. Safe to call once during panel init.
 */
export async function initPinnedView(): Promise<void> {
  // Pass a resolver instead of a static string so the storage key is computed
  // at save()/load() time. At panel init there are usually no requests yet,
  // so getExportHostname() would return 'unknown' — locking us into the wrong
  // per-domain key for the entire session.
  pinnedStore = new PinnedStore(() => getExportHostname());
  // Expose the store to request-list.ts via the cycle-free accessor module.
  setPinnedStore(pinnedStore);

  await pinnedStore.load();
  updatePinnedBadge();

  // Wire up pin button click delegation on the stream request list.
  // Use CAPTURE phase so this handler fires before the bubble-phase row
  // selection handler in toolbar-controller.ts → initRequestListHandler().
  // initPinnedView() is async (awaits store.load()) while the row handler
  // is sync — registration order is therefore non-deterministic, so relying
  // on stopPropagation() alone was not enough.
  // Attach to #list-pane (parent of #request-list, #grouped-list-container,
  // and #pinned-list) so pin clicks are caught from ALL view modes, not
  // just Stream. The handler uses capture phase + stopPropagation() to
  // preempt the row-selection bubble handler — this works regardless of
  // which child container the click originated from, as long as #list-pane
  // is an ancestor (which it is for every view mode).
  const listPane = DOM.list?.parentElement;
  listPane?.addEventListener('click', _onPinButtonClick, true);
}

/**
 * Delegated click handler on the stream request list.
 * Toggles pinned state for the row containing the clicked .pin-btn.
 */
function _onPinButtonClick(e: Event): void {
  if (!pinnedStore) return;
  const pinBtn = (e.target as HTMLElement).closest('.pin-btn') as HTMLElement | null;
  if (!pinBtn) return;
  e.stopPropagation();

  const row = pinBtn.closest('.req-row') as HTMLElement | null;
  if (!row) return;
  const id = row.dataset.id;
  if (!id) return;

  const request = state.getRequest(id);
  if (!request) return;

  if (row.classList.contains('is-pinned')) {
    pinnedStore.unpinByRequestId(id);
    row.classList.remove('is-pinned');
  } else {
    pinnedStore.pin(request);
    row.classList.add('is-pinned');
  }
  void pinnedStore.save();
  updatePinnedBadge();

  if (activeViewRef) activeViewRef.render();
}
