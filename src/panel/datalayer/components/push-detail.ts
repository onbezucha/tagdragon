// ─── PUSH DETAIL COMPONENT ───────────────────────────────────────────────────
// Detail pane with 2 sub-tabs: Overview and Network.

import type { DataLayerPush } from '@/types/datalayer';
import type { ParsedRequest } from '@/types/request';
import { DOM } from '../../utils/dom';
import { copyToClipboard, showCopyFeedback } from '../../utils/clipboard';
import { formatTimestamp } from '../../utils/format';
import { debounce } from '../../utils/debounce';
import { getConfig, getAllRequests } from '../../state';
import {
  getAllDlPushes,
  computeCumulativeState,
  getValidationErrors,
  getCorrelationWindow,
  setCorrelationWindow,
  getDlTimelineIndex,
} from '../state';
import { deepDiff } from '../utils/diff-renderer';
import { renderEcommerceTable, detectEcommerceType } from '../utils/ecommerce-formatter';
import {
  createTreeNode,
  CATEGORY_ICONS,
  CATEGORY_COLORS,
  type TreeNodeData,
  type TreeRendererOptions,
} from '../utils/tree-renderer';
import { findCorrelatedRequests, renderCorrelation } from '../utils/correlation';
import { matchConsentToPush } from '../utils/consent-matcher';
import {
  reconcileEcommerce,
  type EcommerceReconciliation,
} from '../utils/ecommerce-reconciliation';
import { getSourceColor, getSourceBadge } from './push-list';

// ─── DETAIL RENDERING ────────────────────────────────────────────────────────

let activeTab: string = 'overview';

/** Remembers which categories the user has manually collapsed (persists across push selections) */
const collapsedCategories = new Set<string>();

const TAB_DESCRIPTIONS: Record<string, string> = {
  overview:
    'Categorized key-value pairs from this push. Toggle "Show changes" to see diff vs. previous state. Toggle "Show state" to see the cumulative DataLayer snapshot.',
  network: 'Network requests sent within the time window after this push.',
};

function showTabDescription(tabName: string): void {
  const existing = document.querySelector('.dl-tab-description');
  existing?.remove();

  const $content = DOM.dlDetailContent;
  if (!$content) return;

  const desc = TAB_DESCRIPTIONS[tabName];
  if (!desc) return;

  const descEl = document.createElement('div');
  descEl.className = 'dl-tab-description';
  descEl.textContent = desc;

  $content.parentElement?.insertBefore(descEl, $content);
}

/**
 * Show a DataLayer push in the detail pane.
 */
export function selectDlPush(
  push: DataLayerPush,
  row: HTMLElement,
  onGotoNetwork: (requestId: number) => void
): void {
  const $detail = DOM.dlDetailPane;
  if (!$detail) return;

  $detail.classList.remove('hidden');

  // Update header
  const $badge = DOM.dlDetailBadge;
  const $title = DOM.dlDetailTitle;
  const color = getSourceColor(push.source);

  if ($badge) {
    $badge.textContent = getSourceBadge(push.source);
    $badge.style.background = color + '22';
    $badge.style.color = color;
    $badge.style.border = `1px solid ${color}55`;
  }

  if ($title) {
    const cfg = getConfig();
    const sessionStart = getAllDlPushes()[0]?.timestamp;
    const time = formatTimestamp(push.timestamp, cfg.timestampFormat, sessionStart, true);
    $title.textContent = `#${push.pushIndex}${push._eventName ? ' · ' + push._eventName : ''} · ${time}`;
  }

  // Activate the currently selected tab
  renderActiveTab(push, onGotoNetwork);

  // Mark row as active
  const $list = DOM.dlPushList;
  if ($list) {
    $list.querySelectorAll('.dl-push-row.active').forEach((r) => r.classList.remove('active'));
  }
  row.classList.add('active');
}

/**
 * Close the detail pane.
 */
export function closeDlDetail(): void {
  const $detail = DOM.dlDetailPane;
  if ($detail) $detail.classList.add('hidden');
  const $list = DOM.dlPushList;
  if ($list) {
    $list.querySelectorAll('.dl-push-row.active').forEach((r) => r.classList.remove('active'));
  }
}

/**
 * Initialize tab click handlers for the DataLayer detail pane.
 */
export function initDlDetailTabHandlers(
  currentPushGetter: () => DataLayerPush | null,
  onGotoNetwork: (requestId: number) => void
): void {
  const $tabs = DOM.dlDetailTabs;
  if (!$tabs) return;

  $tabs.addEventListener('click', (e: Event) => {
    const target = (e.target as HTMLElement).closest('.dl-dtab') as HTMLElement | null;
    if (!target) return;

    const tab = target.dataset['tab'];
    if (!tab) return;
    activeTab = tab;

    // Update active tab button
    $tabs.querySelectorAll('.dl-dtab').forEach((btn) => btn.classList.remove('active'));
    target.classList.add('active');

    // Show tab description
    showTabDescription(tab);

    const push = currentPushGetter();
    if (push) {
      renderActiveTab(push, onGotoNetwork);
    }
  });
}

function renderActiveTab(push: DataLayerPush, onGotoNetwork: (requestId: number) => void): void {
  const $content = DOM.dlDetailContent;
  if (!$content) return;
  $content.innerHTML = '';

  switch (activeTab) {
    case 'overview':
      renderOverviewTab($content, push);
      break;
    case 'network':
      renderNetworkTab($content, push, onGotoNetwork);
      break;
    default:
      renderOverviewTab($content, push);
  }
}

// ─── PUSH DATA TAB ───────────────────────────────────────────────────────────

const DATA_CATEGORIES: { label: string; keys: string[] }[] = [
  {
    label: 'Event',
    keys: [
      'event',
      'eventAction',
      'eventCategory',
      'eventLabel',
      'eventValue',
      'event_name',
      '_method',
      '_type',
      '_satellite',
    ],
  },
  {
    label: 'User',
    keys: [
      'user_id',
      'userId',
      'user_email',
      'userEmail',
      'user_type',
      'userType',
      'client_id',
      'session_id',
    ],
  },
  {
    label: 'Page',
    keys: [
      'page_title',
      'pageTitle',
      'page_location',
      'pageUrl',
      'page_type',
      'pageType',
      'page_path',
      'pagePath',
    ],
  },
  {
    label: 'E-Commerce',
    keys: [
      'ecommerce',
      'transaction_id',
      'transactionId',
      'value',
      'currency',
      'items',
      'products',
    ],
  },
  {
    label: 'Consent',
    keys: [
      'ad_storage',
      'analytics_storage',
      'ad_user_data',
      'ad_personalization',
      'consent',
      'cmp',
    ],
  },
];

/** Map category label to CATEGORY_ICONS/CATEGORY_COLORS key */
const CATEGORY_KEY_MAP: Record<string, string> = {
  Event: 'event',
  User: 'user',
  Page: 'page',
  'E-Commerce': 'ecommerce',
  Consent: 'consent',
  Other: 'other',
};

/** Tree renderer options for Push Data tab — no watch, no highlights, start expanded */
const pushDataTreeOptions: TreeRendererOptions = {
  enableWatch: false,
  enableHighlights: false,
  startExpanded: true,
};

/**
 * Render a category card with icon, label, count badge, collapse toggle,
 * and a body containing key-value rows and/or inline trees.
 *
 * Phase 4.3: `deniedKeys` highlights rows whose key is in the set (e.g.
 * denied Google Consent Mode categories) with red styling.
 *
 * Phase D.1: `grantedKeys` highlights rows whose key is in the set with green
 * styling (e.g. granted Google Consent Mode categories).
 */
export function renderCategoryCard(
  label: string,
  entries: [string, unknown][],
  errorMap: Map<string, string>,
  pushData: Record<string, unknown>,
  changedKeys?: Set<string>,
  defaultExpanded: boolean = true,
  deniedKeys?: Set<string>,
  grantedKeys?: Set<string>
): HTMLElement | null {
  if (entries.length === 0) return null;

  const catKey = CATEGORY_KEY_MAP[label] ?? 'other';
  const icon = CATEGORY_ICONS[catKey] ?? CATEGORY_ICONS['other'];
  const color = CATEGORY_COLORS[catKey] ?? CATEGORY_COLORS['other'];

  const card = document.createElement('div');
  card.className = 'dl-category-card';
  if (!defaultExpanded || collapsedCategories.has(catKey)) card.classList.add('collapsed');
  card.dataset['category'] = catKey;

  // Header
  const header = document.createElement('div');
  header.className = 'dl-category-header';
  header.style.setProperty('--card-color', color);

  const iconEl = document.createElement('span');
  iconEl.className = 'dl-category-icon';
  iconEl.innerHTML = icon;
  header.appendChild(iconEl);

  const labelEl = document.createElement('span');
  labelEl.className = 'dl-category-label';
  labelEl.textContent = label.toUpperCase();
  header.appendChild(labelEl);

  const countEl = document.createElement('span');
  countEl.className = 'dl-category-count';
  countEl.textContent = `${entries.length} keys`;
  header.appendChild(countEl);

  const toggle = document.createElement('span');
  toggle.className = 'dl-category-toggle';
  toggle.textContent = '▾';
  header.appendChild(toggle);

  header.addEventListener('click', () => {
    const isNowCollapsed = card.classList.toggle('collapsed');
    if (isNowCollapsed) {
      collapsedCategories.add(catKey);
    } else {
      collapsedCategories.delete(catKey);
    }
  });

  card.appendChild(header);

  // Body
  const body = document.createElement('div');
  body.className = 'dl-category-body';

  for (const [key, value] of entries) {
    // E-commerce special case: render product table before the tree node
    if (key === 'ecommerce' && typeof value === 'object' && value !== null) {
      const ecType = detectEcommerceType(pushData);
      if (ecType) {
        const ecContainer = document.createElement('div');
        ecContainer.className = 'dl-ec-container';
        renderEcommerceTable(ecContainer, value as Record<string, unknown>);
        body.appendChild(ecContainer);
      }
    }

    // Render based on value type
    if (typeof value === 'object' && value !== null) {
      // Nested object/array → inline tree node
      body.appendChild(renderInlineTree(key, value));
    } else {
      // Simple value → key-value row
      const isChanged = changedKeys?.has(key) ?? false;
      const isDenied = deniedKeys?.has(key) ?? false;
      const isGranted = grantedKeys?.has(key) ?? false;
      renderKvRow(body, key, value, errorMap, isChanged, isDenied, isGranted);
    }
  }

  card.appendChild(body);
  return card;
}

/**
 * Render a nested object/array as an inline expandable tree node
 * using the shared tree renderer.
 */
export function renderInlineTree(key: string, value: unknown): HTMLElement {
  const childCount = Object.keys(value as object).length;

  const nodeData: TreeNodeData = {
    key,
    value,
    depth: 0,
    path: key,
    changeType: undefined,
    isLeaf: false,
    childCount,
  };

  return createTreeNode(nodeData, pushDataTreeOptions);
}

/**
 * Render the Overview tab (Phase 3.1 — was `renderPushDataTab`).
 * Includes:
 *  - inline search bar
 *  - Diff toggle (Phase 3.1 — toggles changed-key badges on key rows)
 *  - validation summary (Phase 1.3)
 *  - category cards (Event/User/Page/E-Commerce/Consent/Other)
 */
function renderOverviewTab(container: HTMLElement, push: DataLayerPush): void {
  // Inline search bar
  const searchWrap = document.createElement('div');
  searchWrap.className = 'dl-push-search';

  const searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.className = 'dl-push-search-input';
  searchInput.placeholder = 'Find in push… (Ctrl+F)';
  searchWrap.appendChild(searchInput);

  const searchCount = document.createElement('span');
  searchCount.className = 'dl-push-search-count';
  searchCount.style.display = 'none';
  searchWrap.appendChild(searchCount);

  // Phase 3.1: Diff toggle — when ON, changed keys render with ● changed badge
  // Phase E.1: Toggle moved into .dl-push-search row (right-aligned) for compactness
  const diffToggleWrap = document.createElement('label');
  diffToggleWrap.className = 'dl-diff-toggle-wrap';
  diffToggleWrap.style.cssText =
    'display:flex;align-items:center;gap:4px;font-size:11px;color:var(--text-2);cursor:pointer;margin-left:auto;';
  const diffToggle = document.createElement('input');
  diffToggle.type = 'checkbox';
  diffToggle.id = 'dl-diff-toggle';
  diffToggle.style.marginRight = '4px';
  diffToggleWrap.appendChild(diffToggle);
  const toggleLabel = document.createElement('span');
  toggleLabel.textContent = 'Show changes';
  diffToggleWrap.appendChild(toggleLabel);

  searchWrap.appendChild(diffToggleWrap);

  // Show-state toggle — when ON, renders the cumulative DataLayer snapshot
  // (previously the Live tab's "Current State" sub-view).
  const stateToggleWrap = document.createElement('label');
  stateToggleWrap.className = 'dl-state-toggle-wrap';
  stateToggleWrap.style.cssText =
    'display:flex;align-items:center;gap:4px;font-size:11px;color:var(--text-2);cursor:pointer;';
  const stateToggle = document.createElement('input');
  stateToggle.type = 'checkbox';
  stateToggle.id = 'dl-state-toggle';
  stateToggle.style.marginRight = '4px';
  stateToggleWrap.appendChild(stateToggle);
  const stateToggleLabel = document.createElement('span');
  stateToggleLabel.textContent = 'Show state';
  stateToggleWrap.appendChild(stateToggleLabel);

  searchWrap.appendChild(stateToggleWrap);
  container.appendChild(searchWrap);

  // Phase 3: E-commerce reconciliation panel (if applicable)
  const reconciliation = reconcileEcommerce(push);
  if (reconciliation) {
    container.appendChild(buildReconciliationPanel(reconciliation));
  }

  // Container for category cards (separate so search can control visibility)
  const cardsContainer = document.createElement('div');
  cardsContainer.className = 'dl-push-cards';

  const categorized = categorizeData(push.data);

  // Build error map for validation highlighting
  const errors = getValidationErrors(push.id);
  const errorMap = new Map<string, string>();
  for (const err of errors) {
    if (err.failedKey) errorMap.set(err.failedKey, err.checkMessage);
  }

  // Compute changed keys from previous cumulative state for diff badges
  const changedKeys = new Set<string>();
  // Use global timeline index — push.pushIndex is per-source (GTM: 0,1,2; Tealium: 0,1,2)
  // so push.pushIndex-1 is NOT the array index into dlState.all.
  const pushArrayIndex = getDlTimelineIndex(push.id);
  if (pushArrayIndex > 0) {
    const prevState = computeCumulativeState(pushArrayIndex - 1);
    const currState = computeCumulativeState(pushArrayIndex);
    const diffEntries = deepDiff(prevState, currState);
    // Collect top-level keys that changed (use first segment of dot path)
    for (const entry of diffEntries) {
      const topKey = entry.path.split('.')[0];
      changedKeys.add(topKey);
    }
  }

  // Phase 1.3: Render validation summary at top (errors/warnings list)
  if (errors.length > 0) {
    const summary = document.createElement('div');
    summary.className = 'dl-validation-summary';
    const errCount = errors.filter((e) => e.severity === 'error').length;
    const warnCount = errors.filter((e) => e.severity === 'warning').length;
    const headerEl = document.createElement('div');
    headerEl.className = 'dl-validation-summary-header';
    if (errCount > 0 && warnCount > 0) {
      headerEl.textContent = `${errCount} error${errCount !== 1 ? 's' : ''}, ${warnCount} warning${warnCount !== 1 ? 's' : ''}`;
    } else if (errCount > 0) {
      headerEl.textContent = `${errCount} validation error${errCount !== 1 ? 's' : ''}`;
    } else {
      headerEl.textContent = `${warnCount} validation warning${warnCount !== 1 ? 's' : ''}`;
    }
    summary.appendChild(headerEl);
    const list = document.createElement('ul');
    list.className = 'dl-validation-summary-list';
    for (const err of errors) {
      const li = document.createElement('li');
      li.className = `dl-validation-summary-item dl-validation-${err.severity}`;
      const icon = document.createElement('span');
      icon.className = 'dl-validation-summary-icon';
      icon.textContent = err.severity === 'warning' ? '⚠' : '✗';
      li.appendChild(icon);
      const text = document.createElement('span');
      text.className = 'dl-validation-summary-text';
      text.textContent = `${err.ruleName}: ${err.checkMessage}`;
      li.appendChild(text);
      list.appendChild(li);
    }
    summary.appendChild(list);
    cardsContainer.appendChild(summary);
  }

  // Render each category as a card
  for (const { label, entries } of categorized) {
    // Phase 2.2: Override Consent card entries with snapshot data (not push.data)
    let cardEntries = entries;
    let deniedKeys: Set<string> | null = null;
    let grantedKeys: Set<string> | null = null;
    if (label === 'Consent') {
      const consent = matchConsentToPush(push);
      cardEntries = [];
      deniedKeys = new Set();
      if (consent.googleConsentMode) {
        const gcm = consent.googleConsentMode;
        if (gcm.ad_storage) {
          cardEntries.push(['ad_storage', gcm.ad_storage]);
          if (gcm.ad_storage === 'denied') {
            deniedKeys.add('ad_storage');
          } else if (gcm.ad_storage === 'granted') {
            grantedKeys ??= new Set();
            grantedKeys.add('ad_storage');
          }
        }
        if (gcm.analytics_storage) {
          cardEntries.push(['analytics_storage', gcm.analytics_storage]);
          if (gcm.analytics_storage === 'denied') {
            deniedKeys.add('analytics_storage');
          } else if (gcm.analytics_storage === 'granted') {
            grantedKeys ??= new Set();
            grantedKeys.add('analytics_storage');
          }
        }
        if (gcm.ad_user_data) {
          cardEntries.push(['ad_user_data', gcm.ad_user_data]);
          if (gcm.ad_user_data === 'denied') {
            deniedKeys.add('ad_user_data');
          } else if (gcm.ad_user_data === 'granted') {
            grantedKeys ??= new Set();
            grantedKeys.add('ad_user_data');
          }
        }
        if (gcm.ad_personalization) {
          cardEntries.push(['ad_personalization', gcm.ad_personalization]);
          if (gcm.ad_personalization === 'denied') {
            deniedKeys.add('ad_personalization');
          } else if (gcm.ad_personalization === 'granted') {
            grantedKeys ??= new Set();
            grantedKeys.add('ad_personalization');
          }
        }
      }
      if (consent.cmpName) cardEntries.push(['cmp', consent.cmpName]);
      if (consent.snapshotTimestamp) cardEntries.push(['captured_at', consent.snapshotTimestamp]);
    }

    const card = renderCategoryCard(
      label,
      cardEntries,
      errorMap,
      push.data,
      changedKeys,
      true,
      deniedKeys ?? undefined,
      grantedKeys ?? undefined
    );
    if (card) cardsContainer.appendChild(card);
  }

  // The reconciliation panel already shows the declared value, totals and the items table,
  // so the e-commerce card keeps only a collapsed raw tree (no triple repetition).
  if (reconciliation) {
    cardsContainer
      .querySelectorAll<HTMLElement>('.dl-category-card .dl-ec-container ~ .dl-tree-node.expanded')
      .forEach((node) => {
        node.classList.remove('expanded');
        node.querySelector<HTMLElement>('.dl-tree-toggle')?.classList.remove('expanded');
      });
  }

  container.appendChild(cardsContainer);

  // Container for the cumulative DataLayer snapshot — populated on toggle
  const stateContainer = document.createElement('div');
  stateContainer.className = 'dl-state-container';
  stateContainer.style.display = 'none';
  container.appendChild(stateContainer);

  // Show-state toggle behavior: render the cumulative snapshot in-place.
  // State is ephemeral (re-evaluated on each push selection) — no persistence.
  stateToggle.addEventListener('change', () => {
    if (stateToggle.checked) {
      const pushArrayIndex = getDlTimelineIndex(push.id);
      if (pushArrayIndex < 0) {
        stateContainer.textContent = 'Push not found in timeline';
        stateContainer.style.display = '';
        return;
      }
      stateContainer.innerHTML = '';
      renderCumulativeStatePanel(stateContainer, push);
      stateContainer.style.display = '';
    } else {
      stateContainer.style.display = 'none';
    }
  });

  // Copy button
  const copyBtn = document.createElement('button');
  copyBtn.className = 'dl-copy-btn';
  copyBtn.textContent = 'Copy as JSON';
  copyBtn.addEventListener('click', async () => {
    const success = await copyToClipboard(JSON.stringify(push.data, null, 2));
    showCopyFeedback(copyBtn, success);
  });
  container.appendChild(copyBtn);

  // Search functionality
  searchInput.addEventListener(
    'input',
    debounce(() => {
      const query = searchInput.value.toLowerCase().trim();
      applyPushSearch(cardsContainer, query, searchCount);
    }, 300)
  );
}

export function categorizeData(
  data: Record<string, unknown>
): { label: string; entries: [string, unknown][] }[] {
  const assignedKeys = new Set<string>();
  const result: { label: string; entries: [string, unknown][] }[] = [];

  for (const cat of DATA_CATEGORIES) {
    const entries: [string, unknown][] = [];
    for (const key of Object.keys(data)) {
      if (assignedKeys.has(key)) continue;
      if (cat.keys.some((k) => key === k || key.toLowerCase().includes(k.toLowerCase()))) {
        entries.push([key, data[key]]);
        assignedKeys.add(key);
      }
    }
    result.push({ label: cat.label, entries });
  }

  // Other
  const otherEntries: [string, unknown][] = [];
  for (const key of Object.keys(data)) {
    if (!assignedKeys.has(key)) {
      otherEntries.push([key, data[key]]);
    }
  }
  result.push({ label: 'Other', entries: otherEntries });

  return result;
}

function applyPushSearch(cardsContainer: HTMLElement, query: string, countEl: HTMLElement): void {
  const rows = cardsContainer.querySelectorAll('.dl-kv-row');
  let matchCount = 0;

  if (!query) {
    // Reset: show all rows and cards, remove highlights
    rows.forEach((row) => {
      row.classList.remove('dl-search-hidden', 'dl-search-match');
      const keyEl = row.querySelector('.dl-kv-key') as HTMLElement | null;
      const valEl = row.querySelector('.dl-kv-value') as HTMLElement | null;
      // BUG-10: use textContent (not innerHTML) with the raw snapshot.
      // `keyEl.innerHTML = keyEl.textContent` was a no-op — textContent
      // already includes <mark> children, so the highlight survived. The
      // data-raw attribute holds the original text without any markup.
      if (keyEl && keyEl.dataset['raw'] !== undefined) {
        keyEl.textContent = keyEl.dataset['raw'];
      }
      if (valEl && valEl.dataset['raw'] !== undefined) {
        valEl.textContent = valEl.dataset['raw'];
      }
    });
    cardsContainer.querySelectorAll('.dl-category-card').forEach((card) => {
      (card as HTMLElement).style.display = '';
    });
    countEl.style.display = 'none';
    return;
  }

  // Track which cards have matches
  const cardsWithMatches = new Set<HTMLElement>();

  rows.forEach((row) => {
    const keyText = row.querySelector('.dl-kv-key')?.textContent?.toLowerCase() ?? '';
    const valText = row.querySelector('.dl-kv-value')?.textContent?.toLowerCase() ?? '';
    const matches = keyText.includes(query) || valText.includes(query);

    if (matches) {
      matchCount++;
      row.classList.remove('dl-search-hidden');
      row.classList.add('dl-search-match');
      // Find parent card
      const card = row.closest('.dl-category-card') as HTMLElement | null;
      if (card) cardsWithMatches.add(card);
    } else {
      row.classList.add('dl-search-hidden');
      row.classList.remove('dl-search-match');
    }
  });

  // Hide cards with no matching rows, show cards with matches
  cardsContainer.querySelectorAll('.dl-category-card').forEach((card) => {
    const cardEl = card as HTMLElement;
    if (cardsWithMatches.has(cardEl)) {
      cardEl.style.display = '';
      // Expand cards with matches
      cardEl.classList.remove('collapsed');
    } else {
      cardEl.style.display = 'none';
    }
  });

  // Update count
  countEl.textContent = `${matchCount} match${matchCount !== 1 ? 'es' : ''}`;
  countEl.style.display = matchCount > 0 || query ? '' : 'none';
}

function renderKvRow(
  container: HTMLElement,
  key: string,
  value: unknown,
  errorMap?: Map<string, string>,
  isChanged?: boolean,
  isDenied?: boolean,
  isGranted?: boolean
): void {
  const row = document.createElement('div');
  row.className = 'dl-kv-row';
  if (isDenied) row.classList.add('dl-kv-denied');
  if (isGranted) row.classList.add('dl-kv-granted');
  if (isChanged) row.classList.add('dl-kv-changed');

  const keyEl = document.createElement('span');
  keyEl.className = 'dl-kv-key';
  keyEl.textContent = key;
  // BUG-10: store raw text on render so search-reset can restore it.
  // innerHTML/textContent read doesn't remove <mark> children, so we need
  // a separate snapshot to faithfully restore original text on clear.
  keyEl.dataset['raw'] = key;

  // Validation error highlight
  if (errorMap?.has(key)) {
    keyEl.classList.add('dl-kv-key-invalid');
    keyEl.title = errorMap.get(key) ?? '';
  }

  // Changed indicator badge
  if (isChanged) {
    const changedBadge = document.createElement('span');
    changedBadge.className = 'dl-kv-changed-badge';
    changedBadge.textContent = '● changed';
    keyEl.appendChild(changedBadge);
  }

  const valEl = document.createElement('span');
  valEl.className = 'dl-kv-value';

  let valText: string;
  if (typeof value === 'object' && value !== null) {
    valText = JSON.stringify(value, null, 2);
    valEl.className += ' dl-kv-value-json';
  } else {
    valText = String(value ?? '');
  }
  valEl.textContent = valText;
  valEl.dataset['raw'] = valText;

  // Copy value on click
  valEl.title = 'Click to copy';
  valEl.style.cursor = 'pointer';
  valEl.addEventListener('click', async () => {
    const text = typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value ?? '');
    const success = await copyToClipboard(text);
    showCopyFeedback(valEl, success);
  });

  row.appendChild(keyEl);
  row.appendChild(valEl);
  container.appendChild(row);
}

// ─── PHASE 3.1 (REMOVED) ────────────────────────────────────────────────────
// `renderDiffTab` was merged into `renderOverviewTab` as a toggle (see Phase 3.1
// diff toggle behavior in `renderOverviewTab`).
// `renderCurrentStateTab` was merged into the Overview tab as the "Show state"
// toggle (was the Live tab's "Current State" sub-view, see `renderCumulativeStatePanel`).

// ─── NETWORK TAB (formerly Correlation) ──────────────────────────────────────

function renderNetworkTab(
  container: HTMLElement,
  push: DataLayerPush,
  onGotoNetwork: (requestId: number) => void
): void {
  const allRequests: ParsedRequest[] = getAllRequests();
  const windowMs = getCorrelationWindow();

  // Track the value when tab was opened to detect custom changes
  const defaultWindowMs = 2000;
  const initialValue = windowMs;

  // Time window controls
  const controls = document.createElement('div');
  controls.className = 'dl-correlation-controls';

  const label = document.createElement('label');
  label.textContent = 'Per-push time window:';
  controls.appendChild(label);

  // Custom badge (shown when slider differs from global default)
  const customBadge = document.createElement('span');
  customBadge.className = 'dl-custom-badge';
  customBadge.textContent = 'Custom';
  customBadge.style.cssText = 'display:none;';
  controls.appendChild(customBadge);

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = '500';
  slider.max = '10000';
  slider.step = '500';
  slider.value = String(windowMs);
  controls.appendChild(slider);

  const valueDisplay = document.createElement('span');
  valueDisplay.textContent = `${(windowMs / 1000).toFixed(1)}s`;
  valueDisplay.style.cssText = 'font-size:11px;color:var(--text-2);min-width:30px;';
  controls.appendChild(valueDisplay);

  // Reset to default link
  const resetLink = document.createElement('a');
  resetLink.href = '#';
  resetLink.className = 'dl-reset-link';
  resetLink.textContent = 'Reset to default';
  resetLink.style.cssText =
    'display:none;margin-left:8px;font-size:11px;color:var(--accent);cursor:pointer;';
  resetLink.addEventListener('click', (e) => {
    e.preventDefault();
    freshSlider.value = String(defaultWindowMs);
    freshSlider.dispatchEvent(new Event('input'));
  });
  controls.appendChild(resetLink);

  const description = document.createElement('div');
  description.style.cssText = 'font-size:10px;color:var(--text-3);margin-top:4px;';
  description.textContent =
    'Network requests sent within this time window after the push. Includes requests already in flight (lookback: 500ms).';
  controls.appendChild(description);

  // Correlation confidence legend
  const legend = document.createElement('div');
  legend.className = 'dl-correlation-legend';
  legend.innerHTML = `
    <span class="dl-legend-item"><span class="dl-legend-dot" style="background:var(--green)"></span>&lt;200ms = high</span>
    <span class="dl-legend-item"><span class="dl-legend-dot" style="background:var(--yellow)"></span>200-1000ms = medium</span>
    <span class="dl-legend-item"><span class="dl-legend-dot" style="background:var(--orange)"></span>&gt;1000ms = low</span>
  `;
  controls.appendChild(legend);

  container.appendChild(controls);

  // Render initial correlation
  const correlated = findCorrelatedRequests(push, allRequests, windowMs);
  renderCorrelation(container, correlated, onGotoNetwork, windowMs);

  // Helper to update badge and reset link visibility
  const updateCustomIndicator = (ms: number) => {
    if (ms !== defaultWindowMs) {
      customBadge.style.display = 'inline';
      resetLink.style.display = 'inline';
    } else {
      customBadge.style.display = 'none';
      resetLink.style.display = 'none';
    }
  };

  // Slider interaction — clone to reset any previously stacked listeners before attaching
  const freshSlider = slider.cloneNode(true) as HTMLInputElement;
  slider.replaceWith(freshSlider);
  freshSlider.addEventListener('input', () => {
    const ms = Number(freshSlider.value);
    valueDisplay.textContent = `${(ms / 1000).toFixed(1)}s`;
    updateCustomIndicator(ms);
    setCorrelationWindow(ms);

    // Re-render correlation list (keep controls)
    const oldHeader = container.querySelector('.dl-correlation-header');
    const oldList = container.querySelector('.dl-correlation-list');
    const oldEmpty = container.querySelector('.dl-correlation-empty');
    if (oldHeader) oldHeader.remove();
    if (oldList) oldList.remove();
    if (oldEmpty) oldEmpty.remove();

    const newCorrelated = findCorrelatedRequests(push, allRequests, ms);
    renderCorrelation(container, newCorrelated, onGotoNetwork, ms);
  });

  // Show badge if initial value differs from default
  updateCustomIndicator(initialValue);
}

// ─── CUMULATIVE STATE PANEL ───────────────────────────────────────────────

/**
 * Render the cumulative DataLayer snapshot panel — the merged state of all keys
 * up to and including this push. Populated by the Overview tab's "Show state"
 * toggle. Provides a filter input so users can quickly locate specific keys.
 *
 * Behavior matches the old Live tab's "Current State" sub-view (renderLiveTab →
 * which === 'state' branch) but lives in Overview so users don't have to
 * switch tabs to inspect the current state GTM sees.
 */
export function renderCumulativeStatePanel(container: HTMLElement, push: DataLayerPush): void {
  const pushArrayIndex = getDlTimelineIndex(push.id);
  if (pushArrayIndex < 0) {
    container.textContent = 'Push not found in timeline';
    return;
  }

  const state = computeCumulativeState(pushArrayIndex);
  const header = document.createElement('div');
  header.className = 'dl-state-header';
  header.textContent = `Cumulative state after push #${push.pushIndex} (${Object.keys(state).length} keys)`;
  container.appendChild(header);

  const keys = Object.keys(state).sort();
  const searchWrap = document.createElement('div');
  searchWrap.className = 'dl-state-search';
  const searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.className = 'dl-state-search-input';
  searchInput.placeholder = 'Filter keys…';
  searchWrap.appendChild(searchInput);
  const searchCount = document.createElement('span');
  searchCount.className = 'dl-state-search-count';
  searchCount.textContent = `${keys.length} keys`;
  searchWrap.appendChild(searchCount);
  container.appendChild(searchWrap);

  const rowsContainer = document.createElement('div');
  rowsContainer.className = 'dl-state-rows';
  for (const key of keys) {
    renderKvRow(rowsContainer, key, state[key]);
  }
  container.appendChild(rowsContainer);

  searchInput.addEventListener(
    'input',
    debounce(() => {
      const query = searchInput.value.toLowerCase().trim();
      const rows = rowsContainer.querySelectorAll('.dl-kv-row');
      let visible = 0;
      rows.forEach((row) => {
        const keyText = row.querySelector('.dl-kv-key')?.textContent?.toLowerCase() ?? '';
        const valText = row.querySelector('.dl-kv-value')?.textContent?.toLowerCase() ?? '';
        const matches = !query || keyText.includes(query) || valText.includes(query);
        (row as HTMLElement).style.display = matches ? '' : 'none';
        if (matches) visible++;
      });
      searchCount.textContent = query ? `${visible} / ${keys.length} keys` : `${keys.length} keys`;
    }, 300)
  );
}

// ─── E-COMMERCE RECONCILIATION PANEL (Phase 3) ──────────────────────────────

/** Build a labeled row with a value (textContent-safe — no innerHTML interpolation). */
function buildReconciliationRow(
  label: string,
  valueText: string,
  badge?: { text: string; className: string }
): HTMLElement {
  const row = document.createElement('div');
  row.className = 'dl-reconciliation-row';
  const labelSpan = document.createElement('span');
  labelSpan.className = 'dl-reconciliation-label';
  labelSpan.textContent = label;
  const valueSpan = document.createElement('span');
  valueSpan.className = 'dl-reconciliation-value';
  valueSpan.textContent = valueText;
  row.appendChild(labelSpan);
  row.appendChild(valueSpan);
  if (badge) {
    const badgeSpan = document.createElement('span');
    badgeSpan.className = `dl-reconciliation-badge ${badge.className}`;
    badgeSpan.textContent = badge.text;
    row.appendChild(badgeSpan);
  }
  return row;
}

function buildReconciliationPanel(r: EcommerceReconciliation): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'dl-reconciliation-panel';

  // Status badge
  const hasIssues =
    r.mismatch || r.missingRequired.length > 0 || r.items.some((i) => i.issues.length > 0);
  const statusText = hasIssues ? '⚠️ Warning' : '✅ OK';
  const statusColor = hasIssues ? 'var(--yellow)' : 'var(--green)';

  const header = document.createElement('div');
  header.className = 'dl-reconciliation-header';
  const icon = document.createElement('span');
  icon.className = 'dl-reconciliation-icon';
  icon.textContent = '💰';
  const title = document.createElement('span');
  title.className = 'dl-reconciliation-title';
  title.textContent = 'E-COMMERCE RECONCILIATION';
  const statusSpan = document.createElement('span');
  statusSpan.className = 'dl-reconciliation-status';
  statusSpan.style.color = statusColor;
  statusSpan.textContent = statusText;
  header.appendChild(icon);
  header.appendChild(title);
  header.appendChild(statusSpan);
  wrap.appendChild(header);

  // Body
  const body = document.createElement('div');
  body.className = 'dl-reconciliation-body';

  // Declared value
  const declaredText =
    r.declaredValue !== null ? `${r.declaredValue.toFixed(2)} ${r.currency ?? ''}` : '—';
  body.appendChild(buildReconciliationRow('Declared value:', declaredText));

  // Items sum (with optional mismatch badge)
  const itemsText = r.itemsTotal !== null ? `${r.itemsTotal.toFixed(2)} ${r.currency ?? ''}` : '—';
  const mismatchBadge = r.mismatch
    ? {
        text: `⚠️ mismatch ${r.mismatchAmount !== null ? `(${r.mismatchAmount > 0 ? '+' : ''}${r.mismatchAmount.toFixed(2)})` : ''}`,
        className: 'dl-recon-warn',
      }
    : undefined;
  body.appendChild(buildReconciliationRow('Items sum:', itemsText, mismatchBadge));

  // Transaction ID
  if (r.transactionId) {
    body.appendChild(buildReconciliationRow('Transaction ID:', r.transactionId));
  }

  // Currency
  if (r.currency) {
    const curBadge = r.currencyValid
      ? { text: '✅ ISO 4217', className: 'dl-recon-ok' }
      : { text: '❌ Not ISO 4217', className: 'dl-recon-err' };
    body.appendChild(buildReconciliationRow('Currency:', r.currency, curBadge));
  }

  // Missing required
  if (r.missingRequired.length > 0) {
    const missRow = buildReconciliationRow('Missing required:', r.missingRequired.join(', '));
    missRow.classList.add('dl-recon-issues');
    body.appendChild(missRow);
  }

  // Items table (per-item issues)
  if (r.items.length > 0) {
    const itemsHeader = document.createElement('div');
    itemsHeader.className = 'dl-reconciliation-section-header';
    itemsHeader.textContent = `Items (${r.items.length}):`;
    body.appendChild(itemsHeader);

    const table = document.createElement('table');
    table.className = 'dl-reconciliation-items';

    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    for (const h of ['ID', 'Name', 'Qty', 'Price', 'Status']) {
      const th = document.createElement('th');
      th.textContent = h;
      headerRow.appendChild(th);
    }
    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    for (const item of r.items) {
      const tr = document.createElement('tr');
      const statusEmoji = item.issues.length === 0 ? '✅' : item.issues.length === 1 ? '⚠️' : '❌';
      const statusText = item.issues.length === 0 ? '' : item.issues.join('; ');

      const tdId = document.createElement('td');
      tdId.className = 'mono';
      tdId.textContent = item.id || '(none)';
      tr.appendChild(tdId);

      const tdName = document.createElement('td');
      tdName.textContent = item.name || '(none)';
      tr.appendChild(tdName);

      const tdQty = document.createElement('td');
      tdQty.textContent = String(item.quantity);
      tr.appendChild(tdQty);

      const tdPrice = document.createElement('td');
      tdPrice.className = 'mono';
      tdPrice.textContent = `${item.price.toFixed(2)} ${r.currency ?? ''}`;
      tr.appendChild(tdPrice);

      const tdStatus = document.createElement('td');
      tdStatus.title = statusText;
      tdStatus.textContent = statusText ? `${statusEmoji} ${statusText.slice(0, 30)}` : statusEmoji;
      tr.appendChild(tdStatus);

      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    body.appendChild(table);
  }

  wrap.appendChild(body);
  return wrap;
}
