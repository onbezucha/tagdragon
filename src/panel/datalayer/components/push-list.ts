// ─── PUSH LIST COMPONENT ─────────────────────────────────────────────────────
// Renders the list of DataLayer pushes. Parallels request-list.ts.

import { isDlNavMarker } from '@/types/datalayer';
import type {
  DataLayerPush,
  DataLayerSource,
  DlNavMarker,
  DlTimelineEntry,
  ValidationResult,
} from '@/types/datalayer';
import { DOM } from '../../utils/dom';
import { formatTimestamp, esc } from '../../utils/format';
import { getConfig } from '../../state';
import { downloadJson } from '../../utils/export';
import { SOURCE_LABELS, SOURCE_TOOLTIPS, getSourceColor } from '@/shared/datalayer-constants';
import { matchConsentToPush } from '../utils/consent-matcher';

// Re-export for consumers that import from push-list
export { getSourceColor } from '@/shared/datalayer-constants';
import {
  getAllDlPushes,
  getDlFilteredIds,
  getDlSelectedId,
  getDlPushById,
  getValidationErrors,
  getDlSortField,
  getDlSortOrder,
  getAllDlEntries,
  getDlNavMarkers,
} from '../state';
import { updateDlStatusBar } from '../../components/status-bar';
import { createNavDivider } from '../../utils/nav-divider';

export type DlSelectCallback = (push: DataLayerPush, row: HTMLElement) => void;

// ─── SOURCE BADGE ────────────────────────────────────────────────────────────

export function getSourceBadge(source: DataLayerSource): string {
  return SOURCE_LABELS[source] ?? source.toUpperCase();
}

// ─── VALIDATION BADGE HELPER ────────────────────────────────────────────────

/**
 * Build the traffic-light validation badge:
 *  - 'dl-validation-dot has-errors'   = error severity (red)
 *  - 'dl-validation-dot has-warnings' = warning severity only (yellow)
 *  - nothing (no class)               = valid
 *
 * Shared between createDlPushRow() and updateDlRowValidation() so the markup
 * stays identical across both call sites.
 */
function buildValidationDot(valErrors: ValidationResult[]): HTMLElement {
  // Defensive: old cached errors without severity → treat as error
  const errorCount = valErrors.filter((e) => e.severity === 'error').length;
  const warningCount = valErrors.filter((e) => e.severity === 'warning').length;
  const hasErrors = errorCount > 0;
  const hasWarnings = warningCount > 0;
  if (!hasErrors && !hasWarnings) {
    // Return empty span (no visual badge) — caller checks dot children
    return document.createElement('span');
  }

  const dot = document.createElement('span');
  dot.className = hasErrors ? 'dl-validation-dot has-errors' : 'dl-validation-dot has-warnings';

  const lines = valErrors.map((e) => {
    const prefix = e.severity === 'warning' ? '⚠' : '✗';
    return `${prefix} ${e.ruleName}: ${e.checkMessage}`;
  });
  const count = errorCount + warningCount;
  dot.title = `${count} validation issue(s):\n${lines.join('\n')}`;

  const badge = document.createElement('span');
  badge.className = 'dl-validation-badge';
  badge.textContent = String(count);
  dot.appendChild(badge);
  return dot;
}

// ─── ROW TEMPLATE ────────────────────────────────────────────────────────────

const rowTemplate = document.createElement('template');
rowTemplate.innerHTML = `
  <div class="dl-push-row">
    <div class="dl-push-stripe"></div>
    <div class="dl-push-content">
      <div class="dl-push-header">
        <span class="dl-push-badge"></span>
        <span class="dl-push-event"></span>
        <span class="dl-push-index"></span>
        <span class="dl-push-time"></span>
      </div>
      <div class="dl-push-meta"></div>
    </div>
  </div>
`;

// ─── ROW CREATION ────────────────────────────────────────────────────────────

interface PushMetadata {
  ecommerce?: {
    currency?: string;
    value?: number | string;
    txId?: string;
    itemCount: number;
  };
  consentViolation?: string;
  consentNoCmp?: boolean;
  consentPartial?: string[];
  correlation?: number;
  diff?: number;
  validationErrors?: number;
  validationWarnings?: number;
}

function buildPushMetadata(
  push: DataLayerPush,
  consent: ReturnType<typeof matchConsentToPush>
): PushMetadata {
  const metadata: PushMetadata = {};
  const ecommerce = push.data['ecommerce'];

  if (ecommerce && typeof ecommerce === 'object' && !Array.isArray(ecommerce)) {
    const ecommerceData = ecommerce as Record<string, unknown>;
    const items = Array.isArray(ecommerceData['items']) ? ecommerceData['items'] : [];
    const purchase =
      ecommerceData['purchase'] && typeof ecommerceData['purchase'] === 'object'
        ? (ecommerceData['purchase'] as Record<string, unknown>)
        : undefined;
    const actionField =
      purchase?.['actionField'] && typeof purchase['actionField'] === 'object'
        ? (purchase['actionField'] as Record<string, unknown>)
        : undefined;
    const products = purchase && Array.isArray(purchase['products']) ? purchase['products'] : [];
    const value = ecommerceData['value'] ?? actionField?.['revenue'];
    const txId = ecommerceData['transaction_id'] ?? actionField?.['id'];
    const currency = ecommerceData['currency'];
    const itemCount = items.length > 0 ? items.length : products.length;

    if (value !== undefined || txId !== undefined || itemCount > 0) {
      metadata.ecommerce = {
        currency: typeof currency === 'string' ? currency : undefined,
        value: typeof value === 'number' || typeof value === 'string' ? value : undefined,
        txId: txId !== undefined && txId !== null ? String(txId) : undefined,
        itemCount,
      };
    }
  }

  if (consent.isViolation) {
    metadata.consentViolation = consent.violatedCategory ?? 'consent';
  } else if (consent.status === 'no-consent') {
    metadata.consentNoCmp = true;
  } else if (consent.status === 'partial') {
    metadata.consentPartial = consent.deniedCategories;
  }

  if (push._correlatedCount && push._correlatedCount > 0) {
    metadata.correlation = push._correlatedCount;
  }
  if (push._diffCount !== undefined && push._diffCount > 0) {
    metadata.diff = push._diffCount;
  }

  const validation = getValidationErrors(push.id);
  const errorCount = validation.filter((error) => error.severity === 'error').length;
  const warningCount = validation.filter((error) => error.severity === 'warning').length;
  if (errorCount > 0) metadata.validationErrors = errorCount;
  if (warningCount > 0) metadata.validationWarnings = warningCount;

  return metadata;
}

function appendMetadataBadge(
  container: HTMLElement,
  className: string,
  text: string,
  title?: string
): void {
  const badge = document.createElement('span');
  badge.className = `dl-meta ${className}`;
  badge.textContent = text;
  if (title) badge.title = title;
  container.appendChild(badge);
}

/**
 * Create a push row element.
 */
export function createDlPushRow(
  push: DataLayerPush,
  isVisible: boolean,
  onSelect: DlSelectCallback,
  sessionStart?: string
): HTMLElement {
  const row = (rowTemplate.content.firstElementChild?.cloneNode(true) ??
    document.createElement('div')) as HTMLElement;
  row.dataset['id'] = String(push.id);
  row.dataset['source'] = push.source;

  // Link push to its navigation section
  if (push._dlNavMarkerId) {
    row.dataset.dlNavId = String(push._dlNavMarkerId);
  }

  if (!isVisible) {
    row.style.display = 'none';
  }

  const color = getSourceColor(push.source);
  const badge = getSourceBadge(push.source);
  const cfg = getConfig();
  const _sessionStart = sessionStart ?? getAllDlPushes()[0]?.timestamp;
  const time = formatTimestamp(push.timestamp, cfg.timestampFormat, _sessionStart);
  row.style.setProperty('--source-color', color);

  const stripeEl = row.querySelector<HTMLElement>('.dl-push-stripe');
  if (stripeEl) stripeEl.style.setProperty('--source-color', color);

  const indexEl = row.querySelector<HTMLElement>('.dl-push-index');
  if (indexEl) indexEl.textContent = `#${push.pushIndex}`;

  const badgeEl = row.querySelector<HTMLElement>('.dl-push-badge');
  if (badgeEl) {
    badgeEl.textContent = badge;
    badgeEl.style.background = color + '22';
    badgeEl.style.color = color;
    badgeEl.style.border = `1px solid ${color}55`;
    badgeEl.dataset.tooltip = SOURCE_TOOLTIPS[push.source] ?? '';
  }
  // One-line rows hide the source badge (the stripe colour identifies the source): keep the name in a tooltip.
  row.title = `${badge}${SOURCE_TOOLTIPS[push.source] ? ' — ' + SOURCE_TOOLTIPS[push.source] : ''}`;

  const eventEl = row.querySelector<HTMLElement>('.dl-push-event');
  if (eventEl) {
    eventEl.textContent = push._eventName ?? '(unnamed)';
  }

  const timeEl = row.querySelector<HTMLElement>('.dl-push-time');
  if (timeEl) timeEl.textContent = time;

  const consent = push._consentMatch ?? matchConsentToPush(push);
  const metaEl = row.querySelector<HTMLElement>('.dl-push-meta');
  const metadata = buildPushMetadata(push, consent);
  if (metaEl) {
    if (metadata.ecommerce) {
      const parts: string[] = [];
      if (metadata.ecommerce.value !== undefined) {
        const currency = metadata.ecommerce.currency ? `${metadata.ecommerce.currency} ` : '';
        parts.push(`${currency}${String(metadata.ecommerce.value)}`);
      }
      if (metadata.ecommerce.itemCount > 0) {
        const count = metadata.ecommerce.itemCount;
        parts.push(`${count} item${count !== 1 ? 's' : ''}`);
      }
      // Full detail (incl. transaction ID) lives in the tooltip; the row keeps a short, fixed-width label.
      const fullParts = metadata.ecommerce.txId
        ? [...parts.slice(0, 1), `tx:${metadata.ecommerce.txId}`, ...parts.slice(1)]
        : parts;
      const typeLabel = push._ecommerceType ? `${push._ecommerceType.toUpperCase()}: ` : '';
      appendMetadataBadge(
        metaEl,
        'dl-meta-ec',
        parts.join(' · '),
        `${typeLabel}${fullParts.join(' · ')}`
      );
    }
    if (metadata.consentViolation) {
      appendMetadataBadge(
        metaEl,
        'dl-meta-consent-violation',
        `🔴 ${metadata.consentViolation} denied`,
        `${metadata.consentViolation} denied`
      );
    } else if (metadata.consentNoCmp) {
      appendMetadataBadge(metaEl, 'dl-meta-consent-no-cmp', '○ No CMP', 'No CMP detected');
    } else if (metadata.consentPartial?.length) {
      appendMetadataBadge(
        metaEl,
        'dl-meta-consent-partial',
        `⚠ ${metadata.consentPartial.join(', ')} denied`,
        `${metadata.consentPartial.join(', ')} denied`
      );
    }
    if (metadata.correlation) {
      appendMetadataBadge(
        metaEl,
        'dl-meta-corr',
        `→${metadata.correlation}`,
        `${metadata.correlation} correlated network request${metadata.correlation !== 1 ? 's' : ''}`
      );
    }
    if (metadata.diff) {
      const paths = push._diffPaths;
      const tooltip =
        paths && paths.length > 0
          ? `Top changed: ${paths.join(', ')}${metadata.diff > paths.length ? ` (+${metadata.diff - paths.length} more)` : ''}`
          : `${metadata.diff} path${metadata.diff !== 1 ? 's' : ''} changed from previous state`;
      appendMetadataBadge(metaEl, 'dl-meta-diff', `±${metadata.diff}`, tooltip);
    }
    if (metadata.validationErrors) {
      appendMetadataBadge(
        metaEl,
        'dl-meta-valid-error',
        `✗ ${metadata.validationErrors} error${metadata.validationErrors !== 1 ? 's' : ''}`
      );
    }
    if (metadata.validationWarnings) {
      appendMetadataBadge(
        metaEl,
        'dl-meta-valid-warn',
        `⚠ ${metadata.validationWarnings} warning${metadata.validationWarnings !== 1 ? 's' : ''}`
      );
    }
  }

  // Ecommerce indicator
  if (push._ecommerceType) {
    const ecBadge = document.createElement('span');
    ecBadge.className = 'dl-ec-badge';
    ecBadge.textContent = push._ecommerceType.toUpperCase();
    row.querySelector('.dl-push-meta')?.appendChild(ecBadge);
  }

  // Replay badge — dim styling and indicator for replayed pushes
  if (push.isReplay) {
    row.classList.add('dl-push-replay');
    const replayBadge = document.createElement('span');
    replayBadge.className = 'dl-replay-badge';
    replayBadge.textContent = '↺';
    replayBadge.title = 'Replayed from existing dataLayer';
    row
      .querySelector('.dl-push-header')
      ?.insertBefore(replayBadge, row.querySelector('.dl-push-badge'));
  }

  // Validation traffic-light indicator remains in the header for quick scanning.
  const valErrors = getValidationErrors(push.id);
  if (valErrors.length > 0) {
    const dot = buildValidationDot(valErrors);
    row.querySelector('.dl-push-header')?.insertBefore(dot, row.querySelector('.dl-push-index'));
  }

  // Phase 2.2: Consent badge — traffic-light on push row
  // Shows only when status is non-granted or there's a violation.
  // Exception: granted badge shown for transactional events (purchase etc.)
  const TRANSACTIONAL = new Set(['purchase', 'begin_checkout', 'view_cart', 'add_to_cart']);
  const showConsent =
    consent.isViolation ||
    consent.status === 'partial' ||
    consent.status === 'denied' ||
    consent.status === 'no-consent' ||
    (consent.status === 'granted' && push._eventName && TRANSACTIONAL.has(push._eventName));

  if (showConsent) {
    const consentBadge = document.createElement('span');
    consentBadge.className = 'dl-consent-badge';

    if (consent.isViolation) {
      consentBadge.classList.add('dl-consent-violation');
      consentBadge.textContent = '⚠⚠';
      consentBadge.title = `GDPR violation: ${consent.violatedCategory ?? 'required category'} denied`;
    } else if (consent.status === 'denied') {
      consentBadge.classList.add('dl-consent-orange');
      consentBadge.textContent = '⚠';
      consentBadge.title = 'All consent categories denied';
    } else if (consent.status === 'partial') {
      consentBadge.classList.add('dl-consent-yellow');
      consentBadge.textContent = '⚠';
      consentBadge.title = `Consent partial: ${consent.deniedCategories.join(', ')} denied`;
    } else if (consent.status === 'no-consent') {
      consentBadge.classList.add('dl-consent-no-cmp');
      consentBadge.textContent = '○';
      consentBadge.title = 'No CMP detected';
    } else {
      // granted (transactional events get a green confirmation)
      consentBadge.classList.add('dl-consent-green');
      consentBadge.textContent = '✓';
      consentBadge.title = 'Consent granted';
    }

    row.querySelector('.dl-push-header')?.appendChild(consentBadge);
  }

  // Click to select
  row.addEventListener('click', () => {
    onSelect(push, row);
  });

  return row;
}

// ─── NAVIGATION MARKER RENDER ─────────────────────────────────────────────

/**
 * Render a navigation marker row in the push list.
 * Visual separator between pushes from different pages.
 * Returns the DOM element (does NOT append to list — caller handles placement).
 *
 * Thin wrapper around the shared createNavDivider helper from utils/nav-divider.
 */
export function renderDlNavMarker(marker: DlNavMarker): HTMLElement {
  return createNavDivider({
    url: marker.url,
    timestamp: marker.timestamp,
    navId: String(marker.id),
    classPrefix: 'dl-page-divider',
    dataset: { navMarker: 'true' },
  });
}

// ─── ROW VISIBILITY ──────────────────────────────────────────────────────────

/**
 * Update visibility of all push rows based on filtered IDs.
 */
export function updateDlRowVisibility(): void {
  const $list = DOM.dlPushList;
  if (!$list) return;
  const filteredIds = getDlFilteredIds();
  const rows = $list.querySelectorAll('.dl-push-row');
  rows.forEach((row) => {
    const id = Number((row as HTMLElement).dataset['id']);
    const visible = filteredIds.has(id);
    (row as HTMLElement).style.display = visible ? '' : 'none';
  });
  updateDlStatusBar();
}

// ─── SELECTION ───────────────────────────────────────────────────────────────

/**
 * Mark a row as active and deselect the previous.
 */
export function setActiveDlRow(row: HTMLElement): void {
  const $list = DOM.dlPushList;
  if ($list) {
    $list.querySelectorAll('.dl-push-row.active').forEach((r) => r.classList.remove('active'));
  }
  row.classList.add('active');
}

// ─── NAVIGATION ──────────────────────────────────────────────────────────────

/**
 * Navigate to the next/previous push in the list.
 * @param direction +1 for next, -1 for previous
 * @param onSelect Callback when a push is selected
 * @param skipNoise When true, skip pushes with gtm.* event names
 */
export function navigateDlList(
  direction: number,
  onSelect: DlSelectCallback,
  skipNoise = false
): void {
  const $list = DOM.dlPushList;
  if (!$list) return;

  const rows = Array.from(
    $list.querySelectorAll('.dl-push-row:not([style*="display: none"])')
  ) as HTMLElement[];
  if (rows.length === 0) return;

  const selectedId = getDlSelectedId();
  const currentIndex = rows.findIndex((r) => Number(r.dataset['id']) === selectedId);

  let nextIndex = currentIndex + direction;
  nextIndex = Math.max(0, Math.min(nextIndex, rows.length - 1));

  // Skip GTM system events when skipNoise is true
  if (skipNoise) {
    while (nextIndex >= 0 && nextIndex < rows.length) {
      const pushId = Number(rows[nextIndex].dataset['id']);
      const push = getDlPushById(pushId);
      if (push && !push._eventName?.startsWith('gtm.')) break;
      nextIndex += direction;
    }
    // Clamp after skipping
    if (nextIndex < 0 || nextIndex >= rows.length) return;
  }

  const nextRow = rows[nextIndex];
  if (!nextRow) return;

  const pushId = Number(nextRow.dataset['id']);
  const push = getDlPushById(pushId);
  if (push) {
    onSelect(push, nextRow);
    nextRow.scrollIntoView({ block: 'nearest' });
  }
}

/**
 * Navigate to first or last push in the list (used for Home/End keys).
 */
export function navigateDlToEdge(edge: 'first' | 'last', onSelect: DlSelectCallback): void {
  const $list = DOM.dlPushList;
  if (!$list) return;

  const rows = Array.from(
    $list.querySelectorAll('.dl-push-row:not([style*="display: none"])')
  ) as HTMLElement[];
  if (rows.length === 0) return;

  const targetRow = edge === 'first' ? rows[0] : rows[rows.length - 1];
  if (!targetRow) return;

  const pushId = Number(targetRow.dataset['id']);
  const push = getDlPushById(pushId);
  if (push) {
    onSelect(push, targetRow);
    targetRow.scrollIntoView({ block: 'nearest' });
  }
}

// ─── EXPORT ──────────────────────────────────────────────────────────────────

/**
 * Export DataLayer pushes as JSON.
 */
export function exportDlJson(pushes: DataLayerPush[]): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    pageUrl: 'inspected-page',
    sources: [...new Set(pushes.map((p) => p.source))],
    pushes: pushes.map((p) => ({
      id: p.id,
      source: p.source,
      sourceLabel: p.sourceLabel,
      pushIndex: p.pushIndex,
      timestamp: p.timestamp,
      data: p.data,
    })),
  };
  downloadJson(payload, `datalayer-${Date.now()}.json`);
}

// ─── FILTER ──────────────────────────────────────────────────────────────────

interface DlTextFilterParsed {
  positiveTerms: { text: string; scope: 'all' | 'event' | 'key' | 'value' }[];
  negativeTerms: string[];
}

function parseDlTextFilter(text: string): DlTextFilterParsed {
  const filter: DlTextFilterParsed = {
    positiveTerms: [],
    negativeTerms: [],
  };

  const parts = text.split(/\s+/).filter(Boolean);
  for (const part of parts) {
    if (part.startsWith('-')) {
      filter.negativeTerms.push(part.slice(1).toLowerCase());
    } else if (part.startsWith('event:')) {
      filter.positiveTerms.push({ text: part.slice(6).toLowerCase(), scope: 'event' });
    } else if (part.startsWith('key:')) {
      filter.positiveTerms.push({ text: part.slice(4).toLowerCase(), scope: 'key' });
    } else if (part.startsWith('val:')) {
      filter.positiveTerms.push({ text: part.slice(4).toLowerCase(), scope: 'value' });
    } else {
      filter.positiveTerms.push({ text: part.toLowerCase(), scope: 'all' });
    }
  }

  return filter;
}

function getDlSearchIndex(push: DataLayerPush): string {
  if (!push._searchIndex) {
    const parts: string[] = [push.source, push._eventName ?? '', push.pushIndex.toString()];
    for (const [k, v] of Object.entries(push.data)) {
      parts.push(k, String(v));
    }
    (push as { _searchIndex?: string })._searchIndex = parts.join(' ').toLowerCase();
  }
  return push._searchIndex ?? '';
}

/**
 * Check if a push matches the current filter state.
 */
export function dlMatchesFilter(
  push: DataLayerPush,
  text: string,
  source: string,
  eventName: string,
  hasKey: string,
  ecommerceOnly: boolean,
  hideGtmSystem: boolean
): boolean {
  if (hideGtmSystem && push._eventName?.startsWith('gtm.')) return false;
  if (source && push.source !== source) return false;
  if (eventName && push._eventName !== eventName) return false;
  if (ecommerceOnly && !push._ecommerceType) return false;
  if (hasKey && !(hasKey in push.data)) return false;

  if (text) {
    const parsed = parseDlTextFilter(text);

    // Negative terms
    for (const neg of parsed.negativeTerms) {
      const idx = getDlSearchIndex(push);
      if (idx.includes(neg)) return false;
    }

    // Positive terms
    for (const term of parsed.positiveTerms) {
      let matches = false;

      switch (term.scope) {
        case 'event':
          matches = (push._eventName ?? '').toLowerCase().includes(term.text);
          break;
        case 'key':
          matches = Object.keys(push.data).some((k) => k.toLowerCase().includes(term.text));
          break;
        case 'value':
          matches = Object.values(push.data).some((v) =>
            String(v).toLowerCase().includes(term.text)
          );
          break;
        case 'all':
        default:
          matches = getDlSearchIndex(push).includes(term.text);
          break;
      }

      if (!matches) return false;
    }
  }

  return true;
}

// ─── SORT CACHE ───────────────────────────────────────────────────────────────

let _sortCache: { key: string; result: number[] } | null = null;

/**
 * Invalidate the sort cache (call after prune or clear).
 */
export function invalidateDlSortCache(): void {
  _sortCache = null;
}

/**
 * Get sorted push IDs for rendering.
 * Default is array order (time asc). Sort modifies display order.
 * Results are cached based on sort field and order.
 */
export function getSortedDlPushIds(): number[] {
  const field = getDlSortField();
  const order = getDlSortOrder();
  const cacheKey = `${field}-${order}`;

  if (_sortCache && _sortCache.key === cacheKey) {
    return _sortCache.result;
  }

  const all = getAllDlEntries();
  let sorted: number[];

  if (field === 'time') {
    if (order === 'asc') {
      sorted = all.map((p) => p.id);
    } else {
      // Descending: split into sections by nav markers, reverse each section's pushes
      // (keeping the marker at the top), then reverse sections order (newest page first)
      const sections: DlTimelineEntry[][] = [];
      let currentSection: DlTimelineEntry[] = [];

      for (const entry of all) {
        if (isDlNavMarker(entry)) {
          // Flush current section (may be empty on first marker at index 0)
          if (currentSection.length > 0) {
            sections.push(currentSection);
          }
          // Start a new section with the nav marker
          currentSection = [entry];
        } else {
          currentSection.push(entry);
        }
      }
      // Flush last section
      if (currentSection.length > 0) {
        sections.push(currentSection);
      }

      // Process each section: marker sections keep marker first then reverse pushes;
      // initial section (no marker) just reverses pushes.
      const processed = sections.map((section) => {
        if (section.length > 0 && isDlNavMarker(section[0])) {
          const [marker, ...pushes] = section;
          return [marker, ...pushes.reverse()];
        }
        // Initial section (no leading marker) — reverse pushes
        return [...section].reverse();
      });

      // Reverse sections order so newest page appears first
      sorted = processed
        .reverse()
        .flat()
        .map((e) => e.id);
    }
  } else if (field === 'keycount') {
    sorted = [...all]
      .sort((a, b) => {
        const diff = Object.keys(b.data).length - Object.keys(a.data).length;
        return order === 'desc' ? diff : -diff;
      })
      .map((p) => p.id);
  } else if (field === 'source') {
    sorted = [...all]
      .sort((a, b) => {
        const diff = a.source.localeCompare(b.source);
        return order === 'asc' ? diff : -diff;
      })
      .map((p) => p.id);
  } else {
    sorted = all.map((p) => p.id);
  }

  _sortCache = { key: cacheKey, result: sorted };
  return sorted;
}

/**
 * Render push list grouped by source.
 */
export function renderGroupedPushList(
  $list: HTMLElement,
  filteredIds: Set<number>,
  onSelect: DlSelectCallback
): void {
  // Render markers before groups (DD-5: v1 simplification)
  const markers = getDlNavMarkers();
  for (const marker of markers) {
    $list.appendChild(renderDlNavMarker(marker));
  }

  // Existing grouping logic — only pushes
  const all = getAllDlPushes();
  const groups = new Map<DataLayerSource, DataLayerPush[]>();

  for (const p of all) {
    if (!groups.has(p.source)) groups.set(p.source, []);
    groups.get(p.source)!.push(p);
  }

  const sortedGroups = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);

  for (const [source, pushes] of sortedGroups) {
    const color = getSourceColor(source);
    const label = getSourceBadge(source);

    const header = document.createElement('div');
    header.className = 'dl-group-header';
    header.style.borderLeftColor = color;
    header.innerHTML = `
      <span style="color:${color};font-weight:600;font-size:11px;">${esc(label)}</span>
      <span style="font-size:10px;color:var(--text-2);font-family:var(--font-mono);">${pushes.length} pushes</span>
      <span class="dl-group-chevron">▼</span>
    `;
    const groupBody = document.createElement('div');
    groupBody.className = 'dl-group-body';
    header.addEventListener('click', () => {
      header.classList.toggle('collapsed');
      groupBody.classList.toggle('collapsed');
    });
    $list.appendChild(header);

    for (const push of pushes) {
      const isVisible = filteredIds.has(push.id);
      const sessionStart = all[0]?.timestamp;
      const row = createDlPushRow(push, isVisible, onSelect, sessionStart);
      groupBody.appendChild(row);
    }

    $list.appendChild(groupBody);
  }
}

/**
 * Update validation indicators on existing push rows.
 */
export function updateDlRowValidation(): void {
  const $list = DOM.dlPushList;
  if (!$list) return;
  const rows = $list.querySelectorAll('.dl-push-row');
  rows.forEach((row) => {
    const id = Number((row as HTMLElement).dataset['id']);
    const errors = getValidationErrors(id);
    const existing = row.querySelector('.dl-validation-dot');
    if (errors.length > 0 && !existing) {
      const dot = buildValidationDot(errors);
      row.querySelector('.dl-push-header')?.insertBefore(dot, row.querySelector('.dl-push-index'));
    }
  });
}
