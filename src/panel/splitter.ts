// ─── SPLITTER DRAG ────────────────────────────────────────────────────────────

import { DOM } from './utils/dom';
import { savePanelSetting, loadPanelSetting } from './utils/persistence';

const DEFAULT_LIST_WIDTH = 350;
const SPLITTER_MIN_WIDTH = 200;
const SPLITTER_MAX_RATIO = 0.8;

const DETAIL_MIN_WIDTH = 300;

let isDragging = false;

/** Width available to the list + splitter + detail grid (excludes the providers drawer padding). */
function getPadLeft($main: HTMLElement): number {
  return parseFloat(getComputedStyle($main).paddingLeft || '0') || 0;
}

function getGridWidth($main: HTMLElement): number {
  // clientWidth is 0 before first layout (and in jsdom) — fall back to the window width.
  return Math.max(0, ($main.clientWidth || window.innerWidth) - getPadLeft($main));
}

/** Largest list width that still leaves the detail pane usable. */
function getMaxListWidth($main: HTMLElement): number {
  const grid = getGridWidth($main);
  return Math.max(SPLITTER_MIN_WIDTH, Math.min(grid * SPLITTER_MAX_RATIO, grid - DETAIL_MIN_WIDTH));
}

/** Pull an oversized list column back when the grid shrinks (resize, drawer toggle). */
function clampListWidth($main: HTMLElement): void {
  const current = parseInt($main.style.gridTemplateColumns, 10);
  if (!Number.isFinite(current)) return;
  const max = getMaxListWidth($main);
  if (current > max || current < SPLITTER_MIN_WIDTH) {
    const corrected = Math.max(SPLITTER_MIN_WIDTH, Math.min(DEFAULT_LIST_WIDTH, max));
    $main.style.gridTemplateColumns = `${Math.floor(corrected)}px 4px 1fr`;
  }
}

export async function initSplitter(): Promise<void> {
  const $splitter = DOM.splitter;
  const $main = DOM.main;
  if (!$splitter || !$main) return;

  $splitter.addEventListener('mousedown', (e: Event) => {
    isDragging = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    (e as MouseEvent).preventDefault();
  });

  document.addEventListener('mousemove', (e: MouseEvent) => {
    if (!isDragging) return;
    // The providers drawer reserves left padding on #main; measure from the grid's own edge.
    const gridLeft = $main.getBoundingClientRect().left + getPadLeft($main);
    const width = Math.max(280, Math.min(e.clientX - gridLeft, getMaxListWidth($main)));
    $main.style.gridTemplateColumns = `${width}px 4px 1fr`;
    void savePanelSetting('list-width', String(width));
  });

  document.addEventListener('mouseup', () => {
    if (!isDragging) return;
    isDragging = false;
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  });

  // ── D2: Double-click reset ────────────────────────────────────────────────
  $splitter.addEventListener('dblclick', () => {
    $main.style.gridTemplateColumns = `${DEFAULT_LIST_WIDTH}px 4px 1fr`;
    void savePanelSetting('list-width', String(DEFAULT_LIST_WIDTH));
  });

  // ── D3: Width validation after resize ────────────────────────────────────
  // Restore saved width with validation
  const savedWidth = await loadPanelSetting('list-width');
  if (savedWidth) {
    const width = parseInt(savedWidth, 10);
    const maxAllowed = getMaxListWidth($main);
    if (width >= SPLITTER_MIN_WIDTH && width <= maxAllowed) {
      $main.style.gridTemplateColumns = `${width}px 4px 1fr`;
    } else {
      // Use default and save corrected value
      $main.style.gridTemplateColumns = `${DEFAULT_LIST_WIDTH}px 4px 1fr`;
      void savePanelSetting('list-width', String(DEFAULT_LIST_WIDTH));
    }
  }

  // Re-validate whenever the grid shrinks: window resize or providers drawer toggle.
  window.addEventListener('resize', () => clampListWidth($main));
  const $drawer = DOM.providersDrawer;
  if ($drawer && typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => clampListWidth($main)).observe($drawer);
  }
}
