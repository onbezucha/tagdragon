// ─── GROUPED VIEW ─────────────────────────────────────────────────────────────
// ViewMode implementation that pivots the request list into 8 different
// groupings (tool, consent, eventName, page, dataLayer, endpoint, cookie, identity).
//
// Important: rows are created with `createRequestRow(data, false)` so they do NOT
// pollute the shared `_visibleRows` cache (which is owned by StreamView). GroupedView
// manages its own visibility via the row's position inside `.group-children`.

import type { ParsedRequest } from '@/types/request';
import type { ViewMode } from './view-mode';
import type { PivotDimension, GroupNode } from './grouped-pivot';
import { pivotRequests } from './grouped-pivot';
import { DOM } from '../utils/dom';
import { restoreStreamVisibility } from './view-mode';
import * as state from '../state';
import { getHiddenProviders } from '../state';
import { createRequestRow } from '../components/request-list';
import { selectRequest } from '../components/detail-pane';

// ─── PIVOT DIMENSION OPTIONS ──────────────────────────────────────────────────

interface PivotOption {
  readonly value: PivotDimension;
  readonly label: string;
}

const PIVOT_OPTIONS: readonly PivotOption[] = [
  { value: 'tool', label: 'Tool' },
  { value: 'consent', label: 'Consent' },
  { value: 'eventName', label: 'Event Name' },
  { value: 'page', label: 'Page' },
  { value: 'dataLayer', label: 'DataLayer' },
  { value: 'endpoint', label: 'Endpoint' },
  { value: 'cookie', label: 'Cookie' },
  { value: 'identity', label: 'Identity' },
];

const CONTAINER_ID = 'grouped-list-container';
const TOOLBAR_ID = 'grouped-toolbar';

// ─── GROUPED VIEW ─────────────────────────────────────────────────────────────

export class GroupedView implements ViewMode {
  readonly id = 'grouped' as const;
  readonly label = 'Grouped';

  private container: HTMLElement | null = null;
  private toolbar: HTMLElement | null = null;
  private countEl: HTMLElement | null = null;
  private activeDimension: PivotDimension = 'tool';
  private collapsedGroups = new Set<string>();
  /** Cached pivot groups keyed by dimension for the current render snapshot. */
  private currentGroups: GroupNode[] = [];
  /** True once `render()` has produced DOM for the current activation. */
  private rendered = false;
  /** Stored scroll position to restore on re-render. */
  private savedScrollTop = 0;

  // ─── LIFECYCLE ───────────────────────────────────────────────────────────

  activate(): void {
    const parent = DOM.list?.parentElement;
    if (!parent) return;

    // Hide the stream-view list + empty state while grouped view is mounted
    if (DOM.list) DOM.list.style.display = 'none';
    if (DOM.empty) DOM.empty.style.display = 'none';

    // Create container (idempotent — re-use if already exists from prior activation)
    this.container = document.getElementById(CONTAINER_ID);
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.id = CONTAINER_ID;
      this.container.className = 'grouped-list';
      parent.appendChild(this.container);
    } else {
      this.container.style.display = '';
    }

    this.render();
  }

  deactivate(): void {
    // Restore stream-view list display (CSS default — empty string clears inline override)
    if (DOM.list) DOM.list.style.display = '';
    // BUG 1 (2025-07-09): decide empty-state visibility based on real
    // request count, not blindly. See view-mode.ts → restoreStreamVisibility().
    restoreStreamVisibility();
    if (this.container) this.container.style.display = 'none';
    this.rendered = false;
  }

  // ─── VIEW MODE HOOKS ────────────────────────────────────────────────────

  onRequestAdded(request: ParsedRequest): void {
    if (!this.rendered) {
      // First request before render() — fall back to full render once activated
      if (this.container && this.container.style.display !== 'none') {
        this.render();
      }
      return;
    }

    // Filter check — only show request in grouped view if it passes filter & not provider-hidden
    if (!this.shouldShow(request)) return;

    this.incrementalUpdate(request);
  }

  onFilterChange(): void {
    if (!this.rendered) return;
    this.render();
  }

  onClear(): void {
    if (!this.rendered) return;
    this.render();
  }

  // ─── FILTERING ──────────────────────────────────────────────────────────

  /**
   * Filter integration — apply the same filter + provider-hidden rules
   * the stream view uses. Returns the list of requests that should be visible
   * in the grouped view.
   */
  private getFilteredRequests(): ParsedRequest[] {
    const all = state.getAllRequests();
    const filteredIds = state.getFilteredIds();
    const hiddenProviders = getHiddenProviders();

    // No filter active OR all requests match → just hide provider-hidden rows
    const noFilter = filteredIds.size === 0 || filteredIds.size === all.length;

    if (noFilter) {
      if (hiddenProviders.size === 0) return all;
      return all.filter((r) => !hiddenProviders.has(r.provider));
    }

    return all.filter((r) => {
      if (!filteredIds.has(String(r.id))) return false;
      if (hiddenProviders.has(r.provider)) return false;
      return true;
    });
  }

  /** Per-request check used by onRequestAdded incremental path. */
  private shouldShow(request: ParsedRequest): boolean {
    if (getHiddenProviders().has(request.provider)) return false;
    const filteredIds = state.getFilteredIds();
    if (filteredIds.size === 0) return true;
    return filteredIds.has(String(request.id));
  }

  // ─── RENDERING ─────────────────────────────────────────────────────────

  /** Full render — clears container, rebuilds toolbar + groups. */
  private render(): void {
    if (!this.container) return;

    // Preserve scroll position
    this.savedScrollTop = this.container.scrollTop;

    // Clear
    this.container.innerHTML = '';

    const filtered = this.getFilteredRequests();

    // Toolbar
    this.toolbar = this.buildToolbar();
    this.container.appendChild(this.toolbar);

    // Groups
    this.currentGroups = pivotRequests(filtered, this.activeDimension);

    // Sort requests within each group by timestamp according to the user's
    // sortOrder setting. pivotRequests() groups but preserves arrival order
    // (chronological asc) within each group. To respect the global
    // sortOrder setting ("Newest first" vs "Oldest first"), we re-sort
    // here. NOTE: pivotByPage uses list[0]._pageUrl as the group label, but
    // all requests in a page group share the same _pageUrl so the label
    // stays correct regardless of sort direction.
    const sortOrder = state.getConfig().sortOrder;
    for (const group of this.currentGroups) {
      group.requests.sort((a, b) =>
        sortOrder === 'desc'
          ? b.timestamp.localeCompare(a.timestamp)
          : a.timestamp.localeCompare(b.timestamp)
      );
    }

    if (this.currentGroups.length === 0) {
      this.renderEmptyState();
    } else {
      const groupsEl = document.createElement('div');
      groupsEl.className = 'grouped-groups';
      for (const group of this.currentGroups) {
        groupsEl.appendChild(this.buildGroupEl(group));
      }
      this.container.appendChild(groupsEl);
    }

    // Restore scroll
    this.container.scrollTop = this.savedScrollTop;
    this.rendered = true;
  }

  /** Build toolbar with pivot selector + expand/collapse + event count. */
  private buildToolbar(): HTMLElement {
    const toolbar = document.createElement('div');
    toolbar.id = TOOLBAR_ID;
    toolbar.className = 'grouped-toolbar';

    // Pivot selector
    const select = document.createElement('select');
    select.className = 'grouped-pivot-select';
    select.setAttribute('aria-label', 'Pivot dimension');
    for (const opt of PIVOT_OPTIONS) {
      const optionEl = document.createElement('option');
      optionEl.value = opt.value;
      optionEl.textContent = opt.label;
      if (opt.value === this.activeDimension) optionEl.selected = true;
      select.appendChild(optionEl);
    }
    select.addEventListener('change', () => {
      const newDim = select.value as PivotDimension;
      if (newDim === this.activeDimension) return;
      this.activeDimension = newDim;
      // Reset collapsed state when switching dimensions
      this.collapsedGroups.clear();
      this.render();
    });
    toolbar.appendChild(select);

    // Expand all
    const expandBtn = document.createElement('button');
    expandBtn.className = 'grouped-expand-all';
    expandBtn.type = 'button';
    expandBtn.textContent = 'Expand all';
    expandBtn.title = 'Expand all groups';
    expandBtn.addEventListener('click', () => {
      this.collapsedGroups.clear();
      this.updateCollapsedClasses();
    });
    toolbar.appendChild(expandBtn);

    // Collapse all
    const collapseBtn = document.createElement('button');
    collapseBtn.className = 'grouped-collapse-all';
    collapseBtn.type = 'button';
    collapseBtn.textContent = 'Collapse all';
    collapseBtn.title = 'Collapse all groups';
    collapseBtn.addEventListener('click', () => {
      for (const g of this.currentGroups) this.collapsedGroups.add(g.key);
      this.updateCollapsedClasses();
    });
    toolbar.appendChild(collapseBtn);

    // Event count
    this.countEl = document.createElement('span');
    this.countEl.className = 'grouped-count';
    this.updateCount();
    toolbar.appendChild(this.countEl);

    return toolbar;
  }

  /** Update count text + collapse/expand class on all current group headers. */
  private updateCollapsedClasses(): void {
    if (!this.container) return;
    const headers = this.container.querySelectorAll<HTMLElement>('.group-header');
    headers.forEach((header) => {
      const key = header.dataset.groupKey ?? '';
      const isCollapsed = this.collapsedGroups.has(key);
      header.classList.toggle('collapsed', isCollapsed);
    });
  }

  /** Update the event count badge in the toolbar. */
  private updateCount(): void {
    if (!this.countEl) return;
    const total = this.currentGroups.reduce((sum, g) => sum + g.count, 0);
    this.countEl.textContent = `${total} event${total === 1 ? '' : 's'}`;
  }

  /** Render the empty state when there are no requests or no groups. */
  private renderEmptyState(): void {
    const empty = document.createElement('div');
    empty.className = 'grouped-empty';
    empty.textContent = 'No requests to display';
    this.container?.appendChild(empty);
  }

  /** Build a collapsible group element with header + child container. */
  private buildGroupEl(group: GroupNode): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'group-wrap';
    wrap.dataset.groupKey = group.key;

    // Header
    const header = document.createElement('div');
    header.className = 'group-header';
    header.dataset.groupKey = group.key;
    if (this.collapsedGroups.has(group.key)) header.classList.add('collapsed');

    // Chevron SVG
    const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    chevron.setAttribute('class', 'group-chevron');
    chevron.setAttribute('width', '12');
    chevron.setAttribute('height', '12');
    chevron.setAttribute('viewBox', '0 0 24 24');
    chevron.setAttribute('fill', 'none');
    chevron.setAttribute('stroke', 'currentColor');
    chevron.setAttribute('stroke-width', '2');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'm6 9 6 6 6-6');
    chevron.appendChild(path);
    header.appendChild(chevron);

    // Label
    const labelEl = document.createElement('span');
    labelEl.className = 'group-label';
    labelEl.textContent = group.label;
    labelEl.title = group.label;
    header.appendChild(labelEl);

    // Count badge
    const badge = document.createElement('span');
    badge.className = 'group-count-badge';
    badge.textContent = String(group.count);
    header.appendChild(badge);

    // Header click → toggle collapse
    header.addEventListener('click', () => {
      if (this.collapsedGroups.has(group.key)) {
        this.collapsedGroups.delete(group.key);
      } else {
        this.collapsedGroups.add(group.key);
      }
      header.classList.toggle('collapsed');
    });

    wrap.appendChild(header);

    // Children container — always render children; CSS hides them via
    // .group-header.collapsed + .group-children { display: none }.
    // Rendering on every build keeps expand working across filter changes
    // and incremental updates (children are never re-built empty).
    const children = document.createElement('div');
    children.className = 'group-children';

    for (const req of group.requests) {
      children.appendChild(this.buildRowEl(req));
    }

    wrap.appendChild(children);
    return wrap;
  }

  /**
   * Build a single request row.
   * Uses createRequestRow(data, false) to avoid polluting the shared _visibleRows
   * cache. Visibility is controlled via CSS (.group-header.collapsed +
   * .group-children { display: none }).
   */
  private buildRowEl(req: ParsedRequest): HTMLElement {
    const row = createRequestRow(req, false);
    // createRequestRow(req, false) adds .filtered-out because the second
    // argument overloads two concerns: (1) cache management for the shared
    // _visibleRows set owned by StreamView (we want false = don't add), and
    // (2) CSS visibility via .filtered-out class (we want it VISIBLE — the
    // collapse state is controlled separately by .group-header.collapsed +
    // .group-children). Remove the hiding classes so the row renders inside
    // the group. Group/filter visibility is enforced by getFilteredRequests()
    // (which already excludes provider-hidden requests).
    row.classList.remove('filtered-out', 'provider-hidden');
    row.addEventListener('click', () => {
      selectRequest(req, row);
    });
    return row;
  }

  // ─── INCREMENTAL UPDATE ─────────────────────────────────────────────────

  /**
   * Insert a newly-arrived request into the existing rendered groups without
   * a full re-render. Falls back to render() if the group structure changes
   * (e.g. new dimension, new group created).
   */
  private incrementalUpdate(request: ParsedRequest): void {
    if (!this.container) return;

    // Re-pivot the (filtered) requests including the new one — cheap for 1 row
    const filtered = this.getFilteredRequests();
    const newGroups = pivotRequests(filtered, this.activeDimension);

    // Detect structural change — if group count or keys changed, full re-render
    const oldKeys = this.currentGroups.map((g) => g.key).join('|');
    const newKeys = newGroups.map((g) => g.key).join('|');
    if (oldKeys !== newKeys) {
      this.render();
      return;
    }

    // Update counts in-place
    this.currentGroups = newGroups;
    this.updateCount();
    this.updateGroupCounts();

    // Find the new request's group and append the row
    const groupKey = this.findGroupKeyForRequest(request);
    if (!groupKey) return;

    const groupWrap = this.container.querySelector<HTMLElement>(
      `.group-wrap[data-group-key="${cssEscape(groupKey)}"]`
    );
    if (!groupWrap) return;

    // Always append the row — CSS hides children via
    // .group-header.collapsed + .group-children { display: none } so the
    // row will be hidden if collapsed but still present in the DOM. This
    // matches buildGroupEl() so expanding later reveals the row immediately.
    const children = groupWrap.querySelector<HTMLElement>('.group-children');
    if (!children) return;

    // Honor sortOrder: desc → insert at top (newest first), asc → append
    // at bottom (oldest first). Mirrors the DOM insert logic in
    // network-controller.ts:flushPendingRequests:208.
    const row = this.buildRowEl(request);
    if (state.getConfig().sortOrder === 'desc') {
      children.insertBefore(row, children.firstChild);
    } else {
      children.appendChild(row);
    }
  }

  /** Determine which group key a request belongs to under the active pivot. */
  private findGroupKeyForRequest(request: ParsedRequest): string | null {
    const group = this.currentGroups.find((g) => g.requests.some((r) => r.id === request.id));
    return group?.key ?? null;
  }

  /** Update count badges in already-rendered headers. */
  private updateGroupCounts(): void {
    if (!this.container) return;
    for (const group of this.currentGroups) {
      const header = this.container.querySelector<HTMLElement>(
        `.group-header[data-group-key="${cssEscape(group.key)}"]`
      );
      if (!header) continue;
      const badge = header.querySelector<HTMLElement>('.group-count-badge');
      if (badge) badge.textContent = String(group.count);
    }
  }
}

// ─── ESCAPE HELPER ────────────────────────────────────────────────────────────

/**
 * Minimal CSS.escape polyfill — for group keys that may contain characters
 * like ':' or '.' (hostname-based keys). Falls back to a manual escape if
 * CSS.escape is unavailable (older test environments).
 */
function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/[^a-zA-Z0-9_-]/g, (ch) => `\\${ch}`);
}

// ─── INIT HOOK ────────────────────────────────────────────────────────────────

/**
 * Initialize the grouped view.
 * No external setup needed — GroupedView self-manages on activate/deactivate.
 * This exists for symmetry with other views and future hooks.
 */
export function initGroupedView(): void {
  // Reserved for future hooks (e.g. persisting collapsedGroups to storage).
}
