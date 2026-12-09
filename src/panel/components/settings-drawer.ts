// ═══════════════════════════════════════════════════════════════════════════
// SETTINGS POPOVER — Full implementation with settings content
// ═══════════════════════════════════════════════════════════════════════════

import { DOM } from '../utils/dom';
import { closeAllPopovers, registerPopover } from '../utils/popover-manager';
import * as state from '../state';
import * as dlState from '../datalayer/state';
import { DEFAULT_CONFIG } from '@/shared/constants';
import type { AppConfig } from '@/shared/constants';
import { refreshCurrentDetail } from './detail-pane';
import { saveValidationRules } from '../datalayer/utils/validator';
import { setTheme } from '../theme';
import { createIcons } from 'lucide';
import { PANEL_ICONS } from '../utils/lucide-icons';

// ─── SAVE CONFIRMATION ─────────────────────────────────────────────────────

function showSaveConfirm(): void {
  const $confirm = document.getElementById('settings-save-confirm');
  if (!$confirm) return;
  $confirm.classList.add('visible');
  // CSS handles the animation + auto-hide
  setTimeout(() => {
    $confirm.classList.remove('visible');
  }, 1500);
}

// ─── TYPES ────────────────────────────────────────────────────────────────

export interface DrawerContext {
  doApplyFilters: () => void;
  doUpdateActiveFilters: () => void;
  applyWrapValuesClass: () => void;
  applyCompactRowsClass: () => void;
}

// ─── STATE ────────────────────────────────────────────────────────────────

let ctx: DrawerContext | null = null;
let settingsOpen = false;
// Section collapse state — tracked per-session via DOM classList
const collapsedSections = new Set<string>();
// Phase 4: snapshot of collapsed-sections BEFORE the user started searching,
// used to restore the original collapse state when the query is cleared.
let preSearchCollapseSnapshot: Set<string> | null = null;

// ─── PUBLIC API ───────────────────────────────────────────────────────────

export function initSettingsDrawer(context: DrawerContext): void {
  ctx = context;

  // Close button
  DOM.btnSettingsClose?.addEventListener('click', closeSettings);

  // Accordion headers — event delegation on the static settings-popover element
  DOM.settingsPopover?.addEventListener('click', (e: Event) => {
    const header = (e.target as HTMLElement).closest('[data-section-toggle]');
    if (header) {
      const sectionId = (header as HTMLElement).dataset.sectionToggle;
      if (sectionId) toggleSection(sectionId);
    }
  });

  // Register settings with popover manager
  registerPopover('settings', closeSettings);

  // Footer buttons
  wireFooterButtons();

  // Settings search
  wireSettingsSearch();

  // Render initial content
  renderAllSections();
}

function openSettings(): void {
  if (!ctx) return;
  closeAllPopovers();
  renderAllSections();
  DOM.settingsPopover?.classList.add('visible');
  settingsOpen = true;
}

export function closeSettings(): void {
  DOM.settingsPopover?.classList.remove('visible');
  settingsOpen = false;
  closeAllExpands();
}

export function toggleSettings(): void {
  if (settingsOpen) closeSettings();
  else openSettings();
}

export function isOpen(): boolean {
  return settingsOpen;
}

// ─── ACCORDION ────────────────────────────────────────────────────────────

function toggleSection(sectionId: string): void {
  const header = document.querySelector(`[data-section-toggle="${sectionId}"]`);
  const body = document.querySelector(`[data-section="${sectionId}"] > .popover-section-body`);
  if (!header || !body) return;

  if (collapsedSections.has(sectionId)) {
    collapsedSections.delete(sectionId);
    header.classList.remove('collapsed');
    (body as HTMLElement).style.display = '';
  } else {
    collapsedSections.add(sectionId);
    header.classList.add('collapsed');
    (body as HTMLElement).style.display = 'none';
  }
}

function updateAccordionState(): void {
  collapsedSections.forEach((sectionId) => {
    const header = document.querySelector(`[data-section-toggle="${sectionId}"]`);
    const body = document.querySelector(`[data-section="${sectionId}"] > .popover-section-body`);
    if (header) header.classList.add('collapsed');
    if (body) (body as HTMLElement).style.display = 'none';
  });
}

// ─── FILTER EXPAND ────────────────────────────────────────────────────────

function closeAllExpands(): void {
  document.querySelectorAll('.popover-filter-expand.open').forEach((el) => {
    el.classList.remove('open');
  });
}

// ─── SECTION WRAPPER ──────────────────────────────────────────────────────

/**
 * Wrap a settings section as a collapsible accordion with a Lucide icon.
 * The icon name is rendered as `<i data-lucide="…">`; the caller must call
 * `createIcons()` after `innerHTML` assignment so Lucide replaces the
 * placeholder with the actual SVG.
 */
function sectionWrap(
  id: string,
  title: string,
  accent: string,
  icon: string,
  content: string,
  collapsed = false,
  countBadge = ''
): string {
  return `
    <div class="popover-section${collapsed ? ' collapsed-section' : ''}" data-section="${id}" data-accent="${accent}">
      <div class="popover-section-header${collapsed ? ' collapsed' : ''}" data-section-toggle="${id}">
        <i data-lucide="${icon}" class="popover-section-icon"></i>
        <span>${title} ${countBadge}</span>
        <svg class="popover-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="m6 9 6 6 6-6"/>
        </svg>
      </div>
      <div class="popover-section-body">${content}</div>
    </div>
  `;
}

/**
 * Build a single settings row: label-left + one-line description + control-right.
 * Unified for selects, checkboxes, and number inputs — every setting uses
 * `.popover-row` so the eye path is straight down (no zigzag).
 */
function settingRow(opts: {
  id: string;
  icon: string;
  label: string;
  description: string;
  nonDefault?: boolean;
  /** Inline HTML for the control (select / checkbox / number input / range slider). */
  controlHtml: string;
}): string {
  return `
    <div class="popover-row${opts.nonDefault ? ' popover-non-default' : ''}">
      <div class="popover-row-text">
        <span class="popover-label"><svg class="popover-label-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${opts.icon}</svg> ${opts.label}</span>
        <p class="popover-row-desc">${opts.description}</p>
      </div>
      ${opts.controlHtml}
    </div>
  `;
}

// ─── NON-DEFAULT INDICATOR ────────────────────────────────────────────────

function nd(key: keyof AppConfig): string {
  return state.getConfig()[key] !== DEFAULT_CONFIG[key] ? ' popover-non-default' : '';
}

// ─── CHEVRON SVG ──────────────────────────────────────────────────────────

const CHEVRON_SVG =
  '<svg class="popover-label-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>';

// ─── SETTINGS ICONS (Lucide path snippets) ────────────────────────────────
// Inline SVG path data keeps the renderer string-template friendly. Each icon
// is sized 14×14 to match the existing .popover-label-icon convention.

const ICON_SORT = '<path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/>';
const ICON_TABLE =
  '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="m9 16 2 2 4-4"/>';
const ICON_BOX_EMPTY =
  '<path d="M12 3v18"/><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/>';
const ICON_WRAP =
  '<path d="M3 6h18"/><path d="M3 12h15a3 3 0 1 1 0 6h-4"/><path d="m16 16-2 2 2 2"/><path d="M3 18h7"/>';
const ICON_COMPACT =
  '<line x1="3" x2="21" y1="6" y2="6"/><line x1="3" x2="21" y1="12" y2="12"/><line x1="3" x2="21" y1="18" y2="18"/>';
const ICON_ACCENT = '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>';
const ICON_DIM =
  '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>';
const ICON_SUN =
  '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>';
const ICON_DB =
  '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/>';
const ICON_PRUNE =
  '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>';
const ICON_LAYERS =
  '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.84Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>';
const ICON_CLOCK =
  '<line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>';
const ICON_MOON = '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';

// ─── RENDER: GENERAL SECTION ──────────────────────────────────────────────

function renderGeneralSection(): string {
  const cfg = state.getConfig();
  const isDark = document.documentElement.getAttribute('data-theme') !== 'light';

  const darkModeRow = settingRow({
    id: 'cfg-theme-dark',
    icon: ICON_MOON,
    label: 'Dark mode',
    description: 'Switch between light and dark panel theme',
    controlHtml: `<input type="checkbox" class="popover-checkbox" id="cfg-theme-dark" ${
      isDark ? 'checked' : ''
    }>`,
  });

  const defaultTabRow = settingRow({
    id: 'cfg-default-tab',
    icon: ICON_TABLE,
    label: 'Default detail tab',
    description: 'Which tab opens first when you select a request',
    nonDefault: cfg.defaultTab !== DEFAULT_CONFIG.defaultTab,
    controlHtml: `
      <select id="cfg-default-tab" class="popover-select">
        <option value="decoded"${cfg.defaultTab === 'decoded' ? ' selected' : ''}>Decoded</option>
        <option value="query"${cfg.defaultTab === 'query' ? ' selected' : ''}>Query</option>
        <option value="post"${cfg.defaultTab === 'post' ? ' selected' : ''}>POST</option>
        <option value="headers"${cfg.defaultTab === 'headers' ? ' selected' : ''}>Headers</option>
        <option value="response"${cfg.defaultTab === 'response' ? ' selected' : ''}>Response</option>
      </select>`,
  });

  return sectionWrap('general', 'General', 'general', 'settings', darkModeRow + defaultTabRow);
}

// ─── RENDER: NETWORK SECTION ─────────────────────────────────────────────

function renderNetworkSection(): string {
  const cfg = state.getConfig();

  // ── Sub-section: Display ────────────────────────────────────────────────
  const sortOrderRow = settingRow({
    id: 'cfg-sort-order',
    icon: ICON_SORT,
    label: 'Sort order',
    description: 'Order requests appear in the list',
    nonDefault: cfg.sortOrder !== DEFAULT_CONFIG.sortOrder,
    controlHtml: `
      <select id="cfg-sort-order" class="popover-select">
        <option value="asc"${cfg.sortOrder === 'asc' ? ' selected' : ''}>Oldest first</option>
        <option value="desc"${cfg.sortOrder === 'desc' ? ' selected' : ''}>Newest first</option>
      </select>`,
  });

  const showEmptyRow = settingRow({
    id: 'cfg-show-empty-params',
    icon: ICON_BOX_EMPTY,
    label: 'Show empty parameters',
    description: 'Display parameters with empty values',
    nonDefault: cfg.showEmptyParams !== DEFAULT_CONFIG.showEmptyParams,
    controlHtml: `<input type="checkbox" class="popover-checkbox" id="cfg-show-empty-params"${
      cfg.showEmptyParams ? ' checked' : ''
    }>`,
  });

  const wrapValuesRow = settingRow({
    id: 'cfg-wrap-values',
    icon: ICON_WRAP,
    label: 'Wrap long values',
    description: 'Wrap long parameter values instead of truncating',
    nonDefault: cfg.wrapValues !== DEFAULT_CONFIG.wrapValues,
    controlHtml: `<input type="checkbox" class="popover-checkbox" id="cfg-wrap-values"${
      cfg.wrapValues ? ' checked' : ''
    }>`,
  });

  const compactRowsRow = settingRow({
    id: 'cfg-compact-rows',
    icon: ICON_COMPACT,
    label: 'Compact rows',
    description: 'Reduce row height to fit more requests',
    nonDefault: cfg.compactRows !== DEFAULT_CONFIG.compactRows,
    controlHtml: `<input type="checkbox" class="popover-checkbox" id="cfg-compact-rows"${
      cfg.compactRows ? ' checked' : ''
    }>`,
  });

  const accentBarRow = settingRow({
    id: 'cfg-section-accent-bar',
    icon: ICON_ACCENT,
    label: 'Section accent bar',
    description: 'Show colored left border on decoded sections',
    nonDefault: cfg.sectionAccentBar !== DEFAULT_CONFIG.sectionAccentBar,
    controlHtml: `<input type="checkbox" class="popover-checkbox" id="cfg-section-accent-bar"${
      cfg.sectionAccentBar ? ' checked' : ''
    }>`,
  });

  const dimOthersRow = settingRow({
    id: 'cfg-section-dim-others',
    icon: ICON_DIM,
    label: 'Dim other sections',
    description: 'Grey out sections you are not hovering',
    nonDefault: cfg.sectionDimOthers !== DEFAULT_CONFIG.sectionDimOthers,
    controlHtml: `<input type="checkbox" class="popover-checkbox" id="cfg-section-dim-others"${
      cfg.sectionDimOthers ? ' checked' : ''
    }>`,
  });

  // Slider kept adjacent to its dependent checkbox (PLAN note: sectionDimOpacity
  // belongs in Network, NOT Advanced, because it is enabled/disabled by
  // sectionDimOthers — splitting dependent controls breaks the UX flow).
  const dimOpacitySlider = `
    <div class="popover-row popover-row-slider${nd('sectionDimOpacity')}" id="cfg-section-dim-slider-row"${
      cfg.sectionDimOthers ? '' : ' style="opacity:0.4;pointer-events:none;"'
    }>
      <div class="popover-row-text">
        <span class="popover-label"><svg class="popover-label-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON_SUN}</svg> Dim intensity</span>
        <p class="popover-row-desc">How much to dim non-focused sections (depends on Dim other sections above)</p>
      </div>
      <input type="range" id="cfg-section-dim-opacity" class="popover-range" min="0.1" max="0.9" step="0.1" value="${
        cfg.sectionDimOpacity
      }">
      <span class="popover-range-value" id="cfg-section-dim-opacity-value">${Math.round(
        cfg.sectionDimOpacity * 100
      )}%</span>
    </div>`;

  const displayBody = `
    ${sortOrderRow}
    ${showEmptyRow}
    ${wrapValuesRow}
    ${compactRowsRow}
    ${accentBarRow}
    ${dimOthersRow}
    ${dimOpacitySlider}
  `;
  const displaySection = sectionWrap(
    'network-display',
    'Display',
    'display',
    'monitor',
    displayBody
  );

  // ── Sub-section: Limits ────────────────────────────────────────────────
  const maxRequestsRow = settingRow({
    id: 'cfg-max-requests',
    icon: ICON_DB,
    label: 'Max requests',
    description: 'Maximum number of requests kept in memory',
    nonDefault: cfg.maxRequests !== DEFAULT_CONFIG.maxRequests,
    controlHtml: `
      <select id="cfg-max-requests" class="popover-select">
        <option value="100"${cfg.maxRequests === 100 ? ' selected' : ''}>100</option>
        <option value="250"${cfg.maxRequests === 250 ? ' selected' : ''}>250</option>
        <option value="500"${cfg.maxRequests === 500 ? ' selected' : ''}>500</option>
        <option value="1000"${cfg.maxRequests === 1000 ? ' selected' : ''}>1,000</option>
        <option value="2500"${cfg.maxRequests === 2500 ? ' selected' : ''}>2,500</option>
        <option value="5000"${cfg.maxRequests === 5000 ? ' selected' : ''}>5,000</option>
      </select>`,
  });

  const limitsSection = sectionWrap(
    'network-limits',
    'Limits',
    'performance',
    'database',
    maxRequestsRow
  );

  return displaySection + limitsSection;
}

// ─── RENDER: DATALAYER SECTION ───────────────────────────────────────────

function renderDataLayerSection(): string {
  const cfg = state.getConfig();

  // ── Sub-section: Display ────────────────────────────────────────────────
  const sortFieldRow = settingRow({
    id: 'cfg-dl-sort-field',
    icon: ICON_SORT,
    label: 'Sort field',
    description: 'How to sort DataLayer pushes',
    nonDefault: cfg.dlSortField !== DEFAULT_CONFIG.dlSortField,
    controlHtml: `
      <select id="cfg-dl-sort-field" class="popover-select">
        <option value="time"${cfg.dlSortField === 'time' ? ' selected' : ''}>Time</option>
        <option value="keycount"${cfg.dlSortField === 'keycount' ? ' selected' : ''}>Key count</option>
        <option value="source"${cfg.dlSortField === 'source' ? ' selected' : ''}>Source</option>
      </select>`,
  });

  const sortOrderRow = settingRow({
    id: 'cfg-dl-sort-order',
    icon: ICON_SORT,
    label: 'Sort order',
    description: 'Ascending or descending sort',
    nonDefault: cfg.dlSortOrder !== DEFAULT_CONFIG.dlSortOrder,
    controlHtml: `
      <select id="cfg-dl-sort-order" class="popover-select">
        <option value="asc"${cfg.dlSortOrder === 'asc' ? ' selected' : ''}>Oldest first</option>
        <option value="desc"${cfg.dlSortOrder === 'desc' ? ' selected' : ''}>Newest first</option>
      </select>`,
  });

  const groupBySourceRow = settingRow({
    id: 'cfg-dl-group-by-source',
    icon: ICON_LAYERS,
    label: 'Group by source',
    description: 'Group pushes by their data source (GTM, Tealium, etc.)',
    nonDefault: cfg.dlGroupBySource !== DEFAULT_CONFIG.dlGroupBySource,
    controlHtml: `<input type="checkbox" class="popover-checkbox" id="cfg-dl-group-by-source"${
      cfg.dlGroupBySource ? ' checked' : ''
    }>`,
  });

  const displayBody = `${sortFieldRow}${sortOrderRow}${groupBySourceRow}`;
  const displaySection = sectionWrap(
    'datalayer-display',
    'Display',
    'dl-display',
    'database',
    displayBody
  );

  // ── Sub-section: Limits ────────────────────────────────────────────────
  const maxDlPushesRow = settingRow({
    id: 'cfg-max-dl-pushes',
    icon: ICON_DB,
    label: 'Max DL pushes',
    description: 'Maximum number of pushes kept in memory',
    nonDefault: cfg.maxDlPushes !== DEFAULT_CONFIG.maxDlPushes,
    controlHtml: `
      <select id="cfg-max-dl-pushes" class="popover-select">
        <option value="200"${cfg.maxDlPushes === 200 ? ' selected' : ''}>200</option>
        <option value="500"${cfg.maxDlPushes === 500 ? ' selected' : ''}>500</option>
        <option value="1000"${cfg.maxDlPushes === 1000 ? ' selected' : ''}>1,000</option>
        <option value="2000"${cfg.maxDlPushes === 2000 ? ' selected' : ''}>2,000</option>
        <option value="5000"${cfg.maxDlPushes === 5000 ? ' selected' : ''}>5,000</option>
      </select>`,
  });

  const limitsSection = sectionWrap(
    'datalayer-limits',
    'Limits',
    'performance',
    'database',
    maxDlPushesRow
  );

  return displaySection + limitsSection;
}

// ─── RENDER: ADVANCED SECTION ────────────────────────────────────────────

function renderAdvancedSection(): string {
  const cfg = state.getConfig();

  // Correlation window
  const correlationRow = settingRow({
    id: 'cfg-correlation-window',
    icon: ICON_CLOCK,
    label: 'Correlation window',
    description: 'Time window for pairing DataLayer pushes with Network requests',
    nonDefault: cfg.correlationWindowMs !== DEFAULT_CONFIG.correlationWindowMs,
    controlHtml: `
      <div style="display:flex;align-items:center;gap:4px;">
        <input type="number" id="cfg-correlation-window" class="popover-number-input" value="${
          Number(cfg.correlationWindowMs) || 2000
        }" min="500" max="10000" step="500">
        <span style="font-size:10px;color:var(--text-2);">ms</span>
      </div>`,
  });

  // Auto-prune — power-user performance tuning
  const autoPruneRow = settingRow({
    id: 'cfg-auto-prune',
    icon: ICON_PRUNE,
    label: 'Auto-prune when limit reached',
    description: 'Automatically remove oldest requests when hitting the limit',
    nonDefault: cfg.autoPrune !== DEFAULT_CONFIG.autoPrune,
    controlHtml: `<input type="checkbox" class="popover-checkbox" id="cfg-auto-prune"${
      cfg.autoPrune ? ' checked' : ''
    }>`,
  });

  // Validation rules — expandable list (kept inline; complex sub-widget)
  const rules = dlState.getValidationRules();
  const activeRules = rules.filter((r) => r.enabled).length;
  const validationExpand = `
    <div class="popover-filter-item" data-filter-toggle="validation">
      <span class="popover-label">${CHEVRON_SVG} Validation rules</span>
      <span class="popover-filter-value" id="cfg-validation-count">${
        activeRules > 0 ? `${activeRules} active` : '0 active'
      }</span>
    </div>
    <div class="popover-filter-expand" id="cfg-validation-expand">
      <div style="padding-top:4px;">
        <div class="popover-validation-summary">
          <span>Validation errors:</span>
          <span class="popover-val-error-count" id="cfg-val-error-count">0</span>
          <span>pushes affected</span>
        </div>
        <div class="popover-val-section">
          <div class="popover-val-section-title">Preset Rules</div>
          <div id="cfg-val-rules-list"></div>
        </div>
        <div class="popover-val-section">
          <div class="popover-val-section-title">Custom Rules</div>
          <div id="cfg-val-custom-rules"></div>
          <button id="cfg-val-add-rule" class="popover-val-add-btn">+ Add custom rule</button>
        </div>
      </div>
    </div>`;

  const body = `${correlationRow}${autoPruneRow}${validationExpand}`;
  return sectionWrap('advanced', 'Advanced', 'advanced', 'sliders-horizontal', body);
}

// ─── RENDER: ALL SECTIONS (single panel) ─────────────────────────────────

function renderAllSections(): void {
  const $body = DOM.popoverBody;
  if (!$body) return;

  $body.innerHTML =
    renderGeneralSection() +
    renderNetworkSection() +
    renderDataLayerSection() +
    renderAdvancedSection();

  // Replace <i data-lucide="…"> placeholders inside section headers with SVGs.
  // index.ts:317-319 strips data-lucide from the initial static render, so this
  // call only processes the freshly-injected settings icons — safe.
  createIcons({ icons: PANEL_ICONS });

  wireUpAllControls();
  updateAccordionState();
}

// ─── WIRE UP ALL CONTROLS ────────────────────────────────────────────────

function wireUpAllControls(): void {
  // ── General ────────────────────────────────────────────────────────────
  wireThemeToggle();
  wireSelect('cfg-default-tab', 'defaultTab');

  // ── Network Display ────────────────────────────────────────────────────
  wireSelect('cfg-sort-order', 'sortOrder');
  wireCheckbox('cfg-show-empty-params', 'showEmptyParams', () => {
    refreshCurrentDetail();
  });
  wireCheckbox('cfg-wrap-values', 'wrapValues', () => {
    ctx?.applyWrapValuesClass();
  });
  wireCheckbox('cfg-compact-rows', 'compactRows', () => ctx?.applyCompactRowsClass());
  wireCheckbox('cfg-section-accent-bar', 'sectionAccentBar');
  wireCheckbox('cfg-section-dim-others', 'sectionDimOthers', () => {
    const sliderRow = document.getElementById('cfg-section-dim-slider-row');
    if (sliderRow) {
      const enabled = (document.getElementById('cfg-section-dim-others') as HTMLInputElement)
        ?.checked;
      sliderRow.style.opacity = enabled ? '' : '0.4';
      sliderRow.style.pointerEvents = enabled ? '' : 'none';
    }
  });
  wireRangeSlider('cfg-section-dim-opacity', 'sectionDimOpacity');

  // ── Network Limits ─────────────────────────────────────────────────────
  wireSelect('cfg-max-requests', 'maxRequests');

  // ── DataLayer Display ──────────────────────────────────────────────────
  wireSelect('cfg-dl-sort-field', 'dlSortField', () => {
    const val = (document.getElementById('cfg-dl-sort-field') as HTMLSelectElement)?.value;
    if (val) dlState.setDlSortField(val as 'time' | 'keycount' | 'source');
  });
  wireSelect('cfg-dl-sort-order', 'dlSortOrder', () => {
    const val = (document.getElementById('cfg-dl-sort-order') as HTMLSelectElement)?.value;
    if (val) dlState.setDlSortOrder(val as 'asc' | 'desc');
  });
  wireCheckbox('cfg-dl-group-by-source', 'dlGroupBySource', () => {
    dlState.setDlGroupBySource(state.getConfig().dlGroupBySource);
  });

  // ── DataLayer Limits ───────────────────────────────────────────────────
  wireSelect('cfg-max-dl-pushes', 'maxDlPushes');

  // ── Advanced ───────────────────────────────────────────────────────────
  wireCheckbox('cfg-auto-prune', 'autoPrune');
  wireCorrelationWindow();
  wireValidationExpand();
}

// ─── WIRE HELPERS ─────────────────────────────────────────────────────────

function wireThemeToggle(): void {
  const el = document.getElementById('cfg-theme-dark') as HTMLInputElement | null;
  if (!el) return;
  el.addEventListener('change', () => {
    // BUG 2 + Finding D (2025-07-09): route through `setTheme()` so the
    // module-level `currentTheme` and `chrome.storage.local` persistence
    // stay in sync with the toolbar toggle and `T` keyboard shortcut.
    // Previously this wrote `data-theme="dark"` directly which diverged
    // from `theme.ts:removeAttribute('data-theme')` — Finding D latent bug.
    // Phase 5 (settings-redesign PLAN): no `✓ Saved` flash on instant-apply
    // toggles — the visual change itself is the feedback.
    void setTheme(el.checked ? 'dark' : 'light');
  });
}

function wireSelect(id: string, key: keyof AppConfig, afterFn?: () => void): void {
  const el = document.getElementById(id) as HTMLSelectElement | null;
  if (!el) return;
  el.value = String(state.getConfig()[key]);
  el.addEventListener('change', () => {
    state.updateConfig(key, el.value as AppConfig[typeof key]);
    // Phase 5: no `✓ Saved` flash on instant-apply selects.
    afterFn?.();
  });
}

function wireCheckbox(id: string, key: keyof AppConfig, afterFn?: () => void): void {
  const el = document.getElementById(id) as HTMLInputElement | null;
  if (!el) return;
  el.checked = state.getConfig()[key] as boolean;
  el.addEventListener('change', () => {
    state.updateConfig(key, el.checked);
    // Phase 5: no `✓ Saved` flash on instant-apply toggles.
    afterFn?.();
  });
}

function wireRangeSlider(id: string, key: keyof AppConfig, afterFn?: () => void): void {
  const el = document.getElementById(id) as HTMLInputElement | null;
  const valueDisplay = document.getElementById(`${id}-value`);
  if (!el) return;
  el.value = String(state.getConfig()[key]);
  if (valueDisplay)
    valueDisplay.textContent = `${Math.round(Number(state.getConfig()[key]) * 100)}%`;
  el.addEventListener('input', () => {
    const val = parseFloat(el.value);
    state.updateConfig(key, val);
    if (valueDisplay) valueDisplay.textContent = `${Math.round(val * 100)}%`;
    // Phase 5: no `✓ Saved` flash on instant-apply sliders.
    afterFn?.();
  });
}

function wireCorrelationWindow(): void {
  const el = document.getElementById('cfg-correlation-window') as HTMLInputElement | null;
  if (!el) return;
  el.value = String(state.getConfig().correlationWindowMs);
  el.addEventListener('change', () => {
    const val = parseInt(el.value, 10) || 2000;
    state.updateConfig('correlationWindowMs', val);
    dlState.setCorrelationWindow(val);
    // Phase 5: no `✓ Saved` flash on instant-apply number input.
  });
}

// ─── FOOTER BUTTONS ────────────────────────────────────────────────────────

function wireFooterButtons(): void {
  // Reset to defaults
  document.getElementById('btn-popover-reset-all')?.addEventListener('click', () => {
    if (!confirm('Reset all settings to defaults? This cannot be undone.')) return;
    state.resetConfig();
    dlState.initDlSortState();
    closeSettings();
    ctx?.applyWrapValuesClass();
    ctx?.applyCompactRowsClass();
    refreshCurrentDetail();
  });

  // Export config
  document.getElementById('btn-popover-export-config')?.addEventListener('click', () => {
    const config = state.getConfig();
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tagdragon-config-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // Import config
  document.getElementById('btn-popover-import-config')?.addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = () => {
      // Clear any previous error
      const $importError = document.getElementById('import-error');
      if ($importError) $importError.style.display = 'none';

      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const imported = JSON.parse(reader.result as string);
          if (typeof imported !== 'object' || imported === null) {
            console.warn('TagDragon: Invalid config file — not an object');
            return;
          }

          // Only apply keys that exist in DEFAULT_CONFIG with matching types
          const safeConfig: Partial<AppConfig> = {};
          for (const key of Object.keys(DEFAULT_CONFIG) as (keyof AppConfig)[]) {
            if (key in imported) {
              const importedVal = imported[key];
              const defaultVal = DEFAULT_CONFIG[key];

              // Type check: imported value must match default's type
              if (typeof importedVal === typeof defaultVal) {
                (safeConfig as Record<string, unknown>)[key] = importedVal;
              }
            }
          }

          const newConfig = { ...DEFAULT_CONFIG, ...safeConfig };
          for (const [key, value] of Object.entries(newConfig)) {
            const cfgKey = key as keyof AppConfig;
            state.updateConfig(cfgKey, value as AppConfig[typeof cfgKey]);
          }
          showSaveConfirm();

          dlState.initDlSortState();
          // Re-render so the new config values are reflected in the controls.
          // Only re-render if the popover is open — otherwise the next open()
          // call will pick up the latest config from state.
          if (settingsOpen) renderAllSections();
          ctx?.applyWrapValuesClass();
          ctx?.applyCompactRowsClass();
        } catch (err) {
          const $importErrorEl = document.getElementById('import-error') as HTMLElement;
          if ($importErrorEl) {
            let message = 'Invalid config file — expected JSON';
            if (err instanceof SyntaxError) {
              message = 'Invalid config file — expected JSON';
            } else if (err instanceof Error) {
              message = err.message || 'Config file is missing required fields';
            }
            $importErrorEl.textContent = message;
            $importErrorEl.style.display = 'block';
            // Auto-hide after 5 seconds
            setTimeout(() => {
              $importErrorEl.style.display = 'none';
            }, 5000);
          }
        }
      };
      reader.readAsText(file);
    };
    input.click();
  });
}

// ─── SETTINGS SEARCH ───────────────────────────────────────────────────────

/**
 * Wire the search input. Behavior (Phase 4 — smart search):
 *
 * - Empty query: every section visible, original collapse state preserved.
 * - Non-empty query: matching sections auto-expand (so the hit is visible),
 *   non-matching sections are hidden.
 * - When the query is cleared, the collapse state from BEFORE the search
 *   started is restored. The snapshot is captured on the first non-empty
 *   keystroke (not on every input event) to avoid clobbering the user's
 *   manual collapse choices mid-search.
 */
function wireSettingsSearch(): void {
  const $search = DOM.settingsSearch;
  if (!$search) return;

  $search.addEventListener('input', () => {
    const q = $search.value.toLowerCase().trim();

    // Snapshot collapse state on the first non-empty keystroke
    if (q.length > 0 && preSearchCollapseSnapshot === null) {
      preSearchCollapseSnapshot = new Set(collapsedSections);
    }

    const $sections = DOM.popoverBody?.querySelectorAll('.popover-section') ?? [];

    $sections.forEach(($sec) => {
      const sectionEl = $sec as HTMLElement;
      const text = sectionEl.textContent?.toLowerCase() ?? '';
      const matches = q.length === 0 || text.includes(q);
      sectionEl.classList.toggle('popover-hidden', !matches);

      // Auto-expand matching sections while a query is active so hits
      // are visible even if the user previously collapsed that section.
      if (q.length > 0 && matches) {
        const sectionId = (sectionEl as HTMLElement).dataset['section'];
        const header = sectionId
          ? document.querySelector(`[data-section-toggle="${sectionId}"]`)
          : null;
        const body = sectionId
          ? document.querySelector(`[data-section="${sectionId}"] > .popover-section-body`)
          : null;
        if (header) header.classList.remove('collapsed');
        if (body) (body as HTMLElement).style.display = '';
      }
    });

    // Restore collapse state when the query is cleared
    if (q.length === 0 && preSearchCollapseSnapshot !== null) {
      // Reset every section to the user's pre-search collapse state
      $sections.forEach(($sec) => {
        const sectionEl = $sec as HTMLElement;
        const sectionId = (sectionEl as HTMLElement).dataset['section'];
        if (!sectionId) return;
        const shouldCollapse = preSearchCollapseSnapshot!.has(sectionId);
        const header = document.querySelector(`[data-section-toggle="${sectionId}"]`);
        const body = document.querySelector(
          `[data-section="${sectionId}"] > .popover-section-body`
        );
        if (header) header.classList.toggle('collapsed', shouldCollapse);
        if (body) (body as HTMLElement).style.display = shouldCollapse ? 'none' : '';
      });
      // Sync the runtime collapse set back to the snapshot
      collapsedSections.clear();
      preSearchCollapseSnapshot.forEach((id) => collapsedSections.add(id));
      preSearchCollapseSnapshot = null;
    }

    // Show no results message when search yields 0 visible sections
    const visibleSections =
      DOM.popoverBody?.querySelectorAll('.popover-section:not(.popover-hidden)') ?? [];
    if (visibleSections.length === 0 && q.length > 0) {
      let noResults = document.getElementById('settings-no-results');
      if (!noResults) {
        noResults = document.createElement('div');
        noResults.id = 'settings-no-results';
        noResults.className = 'settings-no-results';
        DOM.popoverBody?.appendChild(noResults);
      }
      noResults.textContent = `No settings match "${q}"`;
      noResults.style.display = '';
    } else {
      const noResults = document.getElementById('settings-no-results');
      if (noResults) noResults.style.display = 'none';
    }
  });
}

// ─── WIRE VALIDATION EXPAND ───────────────────────────────────────────────

function wireValidationExpand(): void {
  const toggle = document.querySelector('[data-filter-toggle="validation"]');
  const expand = document.getElementById('cfg-validation-expand');
  if (!toggle || !expand) return;

  toggle.addEventListener('click', () => {
    const isOpen = expand.classList.contains('open');
    closeAllExpands();
    if (!isOpen) {
      expand.classList.add('open');
      if (!expand.dataset.populated) {
        populateValidationRules(expand);
        expand.dataset.populated = '1';
      }
    }
  });
}

function populateValidationRules(_expandEl: HTMLElement): void {
  renderPopoverValidationRules();
  renderPopoverCustomRules();
  updatePopoverValidationSummary();
  wirePopoverValidationHandlers();
}

// ─── RERENDER VALIDATION RULES ───────────────────────────────────────────────

function rerenderValidationRules(): void {
  renderPopoverValidationRules();
  renderPopoverCustomRules();
  wirePopoverValidationHandlers();
}

// ─── POPOVER VALIDATION ───────────────────────────────────────────────────

// ValidationRuleShape is the minimum shape needed by buildRuleRow.
// The actual rule object (with scope/checks) is not read here.
interface ValidationRuleShape {
  id: string;
  name: string;
  enabled: boolean;
}

interface RuleRowOptions {
  containerId: string;
  isCustom: boolean;
  /** Absolute index of the first rule of this list in the full rules array.
   *  Preset rules: 0. Custom rules: presetCount. Used so move-up/move-down
   *  swap adjacent entries in the full rules array, not just within the list. */
  indexOffset: number;
}

/**
 * Build a single rule row (priority, toggle, name, move buttons, optional delete).
 * Returns the row element with all listeners attached. The shared structure
 * eliminates the ~80% duplication that existed between the preset and custom
 * renderers.
 */
function buildRuleRow(
  rule: ValidationRuleShape,
  absoluteIndex: number,
  isCustom: boolean
): HTMLElement {
  const row = document.createElement('div');
  row.className = isCustom ? 'validation-rule' : 'popover-filter-option validation-rule';
  if (isCustom) {
    row.style.cssText = 'display:flex;align-items:center;gap:4px;padding:4px 12px;';
  } else {
    row.style.padding = '4px 12px';
  }
  row.dataset.index = String(absoluteIndex);

  const priority = document.createElement('span');
  priority.className = 'rule-priority';
  priority.textContent = `#${absoluteIndex + 1}`;

  const toggle = document.createElement('button');
  toggle.className = `popover-footer-btn${rule.enabled ? ' active' : ''}`;
  toggle.style.minWidth = '60px';
  toggle.textContent = rule.enabled ? 'ON' : 'OFF';
  toggle.addEventListener('click', () => {
    rule.enabled = !rule.enabled;
    toggle.textContent = rule.enabled ? 'ON' : 'OFF';
    toggle.classList.toggle('active', rule.enabled);
    void saveValidationRules(dlState.getValidationRules());
    dispatchRevalidate();
    updatePopoverValidationSummary();
  });

  const name = document.createElement('span');
  // Custom rules may have longer names — add overflow handling for them.
  name.style.cssText = isCustom
    ? 'font-size:11px;color:var(--text-1);flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;'
    : 'font-size:11px;color:var(--text-1);flex:1;';
  name.textContent = rule.name;

  const moveUpBtn = document.createElement('button');
  moveUpBtn.className = 'rule-move-btn rule-move-up';
  moveUpBtn.textContent = '↑';
  moveUpBtn.title = 'Move up';

  const moveDownBtn = document.createElement('button');
  moveDownBtn.className = 'rule-move-btn rule-move-down';
  moveDownBtn.textContent = '↓';
  moveDownBtn.title = 'Move down';

  row.appendChild(priority);
  row.appendChild(toggle);
  row.appendChild(name);
  row.appendChild(moveUpBtn);
  row.appendChild(moveDownBtn);

  // Custom rules also get a delete button (hidden by default until hover).
  if (isCustom) {
    const deleteBtn = document.createElement('button');
    deleteBtn.textContent = '×';
    deleteBtn.className = 'rule-delete-btn';
    deleteBtn.style.opacity = '0.5';
    deleteBtn.addEventListener('click', () => {
      const updated = dlState.getValidationRules().filter((r) => r.id !== rule.id);
      dlState.setValidationRules(updated);
      void saveValidationRules(updated);
      dispatchRevalidate();
      renderPopoverCustomRules();
      updatePopoverValidationSummary();
    });
    deleteBtn.addEventListener('mouseenter', () => {
      deleteBtn.style.opacity = '1';
    });
    deleteBtn.addEventListener('mouseleave', () => {
      deleteBtn.style.opacity = '0.5';
    });
    row.appendChild(deleteBtn);
  }

  return row;
}

/**
 * Render either the preset rule list or the custom rule list into the given
 * container. Filters rules by ID prefix (preset vs custom), then calls
 * buildRuleRow for each with the appropriate absolute index.
 */
function renderRuleList(opts: RuleRowOptions): void {
  const $list = document.getElementById(opts.containerId);
  if (!$list) return;

  const allRules = dlState.getValidationRules();
  const filtered = opts.isCustom
    ? allRules.filter((r) => r.id.startsWith('custom-'))
    : allRules.filter((r) => !r.id.startsWith('custom-'));

  $list.innerHTML = '';

  filtered.forEach((rule, i) => {
    const absoluteIndex = opts.indexOffset + i;
    const row = buildRuleRow(rule, absoluteIndex, opts.isCustom);
    $list.appendChild(row);
  });

  // Empty-state message for the preset list (no equivalent for custom —
  // the "+ Add custom rule" button serves as the empty affordance).
  if (filtered.length === 0 && !opts.isCustom) {
    $list.innerHTML = '<div class="popover-empty-state">No preset rules</div>';
  }
}

function renderPopoverValidationRules(): void {
  renderRuleList({
    containerId: 'cfg-val-rules-list',
    isCustom: false,
    indexOffset: 0,
  });
}

function renderPopoverCustomRules(): void {
  // Custom rules start after all preset rules in the full rules array,
  // so move-up/move-down swap with the appropriate neighbor.
  const presetCount = dlState
    .getValidationRules()
    .filter((r) => !r.id.startsWith('custom-')).length;

  renderRuleList({
    containerId: 'cfg-val-custom-rules',
    isCustom: true,
    indexOffset: presetCount,
  });
}

function updatePopoverValidationSummary(): void {
  const $count = document.getElementById('cfg-val-error-count');
  if ($count) {
    const pushes = dlState.getAllDlPushes();
    let affectedCount = 0;
    for (const p of pushes) {
      if (dlState.getValidationErrors(p.id).length > 0) affectedCount++;
    }
    $count.textContent = String(affectedCount);
  }

  // Update count badge
  const $badge = document.getElementById('cfg-validation-count');
  if ($badge) {
    const activeRules = dlState.getValidationRules().filter((r) => r.enabled).length;
    $badge.textContent = activeRules > 0 ? `${activeRules} active` : '0 active';
  }
}

function wirePopoverValidationHandlers(): void {
  document.getElementById('cfg-val-add-rule')?.addEventListener('click', () => {
    const $container = document.getElementById('cfg-val-custom-rules');
    if (!$container) return;
    if ($container.querySelector('.dl-val-add-form')) return;

    const form = document.createElement('div');
    form.className = 'dl-val-add-form';
    form.style.cssText = 'padding:8px 0;';
    form.innerHTML = `
      <div style="margin-bottom:6px;">
        <input type="text" id="dl-val-new-name" placeholder="Rule name" class="popover-filter-search" style="margin:0;width:100%;">
      </div>
      <div style="display:flex;gap:4px;margin-bottom:6px;">
        <select id="dl-val-new-type" class="popover-select" style="max-width:none;flex:1;">
          <option value="required_key">Required key</option>
          <option value="forbidden_key">Forbidden key</option>
        </select>
      </div>
      <div style="margin-bottom:6px;">
        <input type="text" id="dl-val-new-key" placeholder="Key path (e.g. ecommerce.transaction_id)" class="popover-filter-search" style="margin:0;width:100%;">
      </div>
      <div style="display:flex;gap:4px;">
        <input type="text" id="dl-val-new-event" placeholder="Event name (optional)" class="popover-filter-search" style="margin:0;flex:1;">
        <button id="dl-val-save-new" class="popover-footer-btn" style="background:var(--accent);color:#fff;border-color:var(--accent);">Add</button>
        <button id="dl-val-cancel-new" class="popover-footer-btn">Cancel</button>
      </div>
    `;

    $container.appendChild(form);
    (document.getElementById('dl-val-new-name') as HTMLInputElement)?.focus();

    document.getElementById('dl-val-cancel-new')?.addEventListener('click', () => form.remove());
    document.getElementById('dl-val-save-new')?.addEventListener('click', () => {
      const name = (document.getElementById('dl-val-new-name') as HTMLInputElement)?.value.trim();
      const type = (document.getElementById('dl-val-new-type') as HTMLSelectElement)?.value;
      const key = (document.getElementById('dl-val-new-key') as HTMLInputElement)?.value.trim();
      const event = (document.getElementById('dl-val-new-event') as HTMLInputElement)?.value.trim();

      if (!name || !key) return;

      const newRule = {
        id: `custom-${Date.now()}`,
        name,
        enabled: true,
        scope: event ? { eventName: event } : {},
        checks: [
          {
            type: type as 'required_key' | 'forbidden_key',
            key,
            message: `${type === 'required_key' ? 'Missing' : 'Forbidden'} ${key}`,
          },
        ],
      };

      const rules = [...dlState.getValidationRules(), newRule];
      dlState.setValidationRules(rules);
      void saveValidationRules(rules);
      dispatchRevalidate();
      form.remove();
      renderPopoverCustomRules();
      updatePopoverValidationSummary();
    });
  });

  // Wire up move buttons
  wireRuleMoveButtons();
}

function wireRuleMoveButtons(): void {
  // Move up buttons
  document.querySelectorAll('.rule-move-up').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ruleEl = (btn as HTMLElement).closest('.validation-rule') as HTMLElement;
      const index = parseInt(ruleEl.dataset.index || '0', 10);
      if (index > 0) {
        const rules = [...dlState.getValidationRules()];
        [rules[index - 1], rules[index]] = [rules[index], rules[index - 1]];
        dlState.setValidationRules(rules);
        void saveValidationRules(rules);
        rerenderValidationRules();
      }
    });
  });

  // Move down buttons
  document.querySelectorAll('.rule-move-down').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ruleEl = (btn as HTMLElement).closest('.validation-rule') as HTMLElement;
      const index = parseInt(ruleEl.dataset.index || '0', 10);
      const rules = [...dlState.getValidationRules()];
      if (index < rules.length - 1) {
        [rules[index], rules[index + 1]] = [rules[index + 1], rules[index]];
        dlState.setValidationRules(rules);
        void saveValidationRules(rules);
        rerenderValidationRules();
      }
    });
  });
}

// ─── VALIDATION HELPERS ───────────────────────────────────────────────────

function dispatchRevalidate(): void {
  document.dispatchEvent(new CustomEvent('tagdragon:revalidate'));
}
