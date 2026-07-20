// ─── FILTER UTILITIES ────────────────────────────────────────────────────────

import type { ParsedRequest } from '@/types/request';
import { getEventName } from './format';
import * as state from '@/panel/state';
import { USER_ID_PARAM_KEYS } from '@/shared/constants';

// Cache compiled regex objects to avoid recompilation on every matchesFilter call.
// null = previously compiled but invalid (parse error)
const _regexCache = new Map<string, RegExp | null>();
const REGEX_CACHE_MAX = 50;

/**
 * Build search index string for a request.
 * Used for fast text-filter matching across URL, provider, params, and decoded keys.
 */
function buildSearchIndex(data: ParsedRequest): string {
  return [
    data.url || '',
    data.provider || '',
    ...Object.keys(data.allParams || {}),
    ...Object.values(data.allParams || {}).map(String),
    ...Object.keys(data.decoded || {}),
    ...Object.values(data.decoded || {}).map(String),
  ]
    .join('\0')
    .toLowerCase();
}

/**
 * Get search index for a request. Computed lazily on first access.
 */
function getSearchIndex(data: ParsedRequest): string {
  if (!data._searchIndex) {
    data._searchIndex = buildSearchIndex(data);
  }
  return data._searchIndex;
}

/**
 * Check if a request matches current filters.
 */
export function matchesFilter(data: ParsedRequest): boolean {
  const filterText = state.getFilterText();
  const filterEventType = state.getFilterEventType();
  const filterUserId = state.getFilterUserId();
  const filterStatus = state.getFilterStatus();
  const filterMethod = state.getFilterMethod();
  const filterHasParam = state.getFilterHasParam();

  // Text search – supports /regex/flags syntax, falls back to plain text.
  // BUG-9: stricter heuristic — require valid regex flags and a short tail
  // so URL paths like '/page/view' are not mistakenly parsed as regex.
  if (filterText) {
    const lastSlash = filterText.lastIndexOf('/');
    const flagsPart = filterText.slice(lastSlash + 1);
    const isRegex =
      filterText.length > 2 &&
      filterText[0] === '/' &&
      lastSlash > 0 &&
      /^[gimsuy]*$/.test(flagsPart) && // only valid regex flags after last slash
      filterText.length - lastSlash <= 7; // flags segment is short (max "gimsuy")

    if (isRegex) {
      const lastSlash = filterText.lastIndexOf('/');
      const pattern = filterText.slice(1, lastSlash);
      const flags = filterText.slice(lastSlash + 1) || 'i';
      let regex: RegExp | null;
      if (_regexCache.has(filterText)) {
        regex = _regexCache.get(filterText) ?? null;
      } else {
        try {
          regex = new RegExp(pattern, flags);
        } catch {
          regex = null; // Invalid regex — plain text fallback below
        }
        _regexCache.set(filterText, regex);
        if (_regexCache.size > REGEX_CACHE_MAX) {
          const oldestKey = _regexCache.keys().next().value;
          if (oldestKey !== undefined) _regexCache.delete(oldestKey);
        }
      }

      if (regex) {
        const haystack = getSearchIndex(data);
        if (!regex.test(haystack)) return false;
      } else {
        const q = filterText.toLowerCase();
        const haystack = getSearchIndex(data);
        if (!haystack.includes(q)) return false;
      }
    } else if (!filterEventType && !filterUserId && !filterHasParam) {
      // Fast path: simple plain-text filter with no other text-dependent filters.
      // Skip buildSearchIndex allocation — check URL + provider directly.
      const q = filterText.toLowerCase();
      if (
        !(data.url || '').toLowerCase().includes(q) &&
        !(data.provider || '').toLowerCase().includes(q)
      ) {
        // Missed on fast path — fall back to full index for param keys/values
        const haystack = getSearchIndex(data);
        if (!haystack.includes(q)) return false;
      }
    } else {
      const q = filterText.toLowerCase();
      const haystack = getSearchIndex(data);
      if (!haystack.includes(q)) return false;
    }
  }

  // Event type filter – uses pre-computed _eventName
  if (filterEventType) {
    if (filterEventType.startsWith('exact:')) {
      const exactName = filterEventType.slice(6);
      const eventName = data._eventName || getEventName(data);
      if (eventName !== exactName) return false;
    } else {
      const eventName = (data._eventName || getEventName(data)).toLowerCase();
      if (filterEventType === 'page_view') {
        if (!eventName.includes('page') && !eventName.includes('pageview')) return false;
      } else if (filterEventType === 'purchase') {
        if (!eventName.includes('purchase') && !eventName.includes('transaction')) return false;
      } else if (filterEventType === 'custom') {
        if (
          eventName.includes('page') ||
          eventName.includes('purchase') ||
          eventName.includes('transaction')
        )
          return false;
      }
    }
  }

  // User ID filter – uses pre-computed _hasUserId
  if (filterUserId) {
    const hasUserId =
      data._hasUserId !== undefined
        ? data._hasUserId
        : USER_ID_PARAM_KEYS.some(
            (key) => !!(data.decoded?.[key as string] ?? data.allParams?.[key])
          );
    if (filterUserId === 'has' && !hasUserId) return false;
    if (filterUserId === 'missing' && hasUserId) return false;
  }

  // Status filter – uses pre-computed _statusPrefix
  if (filterStatus) {
    const prefix = data._statusPrefix || (data.status ? String(data.status)[0] : null);
    if (!prefix || prefix !== filterStatus[0]) return false;
  }

  // Method filter
  if (filterMethod) {
    if (data.method !== filterMethod) return false;
  }

  // Has parameter filter (case-insensitive)
  if (filterHasParam) {
    const needle = filterHasParam.toLowerCase();
    const hasParamInMap = (map: Record<string, string | undefined>) =>
      Object.entries(map).some(
        ([k, v]) => k.toLowerCase() === needle && v !== '' && v !== undefined
      );
    const found =
      (data.allParams && hasParamInMap(data.allParams)) ||
      (data.decoded && hasParamInMap(data.decoded as Record<string, string | undefined>));
    if (!found) return false;
  }

  return true;
}

/**
 * Apply all filters and update visibility.
 */
export function applyFilters(
  updateRowVisibility?: () => void,
  updateStatusBar?: (visibleCount: number, totalSize: number, totalDuration: number) => void
): void {
  let visibleCount = 0;
  let totalSize = 0;
  let totalDuration = 0;

  // Single pass: filter data + compute stats together
  const filteredIds = state.getFilteredIds();
  const allRequests = state.getAllRequests();
  const hiddenProviders = state.getHiddenProviders();

  filteredIds.clear();

  for (let i = 0; i < allRequests.length; i++) {
    const r = allRequests[i];

    // Provider check (cheapest, do first)
    if (hiddenProviders.has(r.provider)) continue;

    // Apply all filters using matchesFilter
    if (!matchesFilter(r)) continue;

    // Passed all filters
    filteredIds.add(String(r.id));
    visibleCount++;
    totalSize += r.size || 0;
    totalDuration += r.duration || 0;
  }

  // Update stats
  state.updateStats(visibleCount, totalSize, totalDuration);

  // Callbacks
  if (updateStatusBar) updateStatusBar(visibleCount, totalSize, totalDuration);
  if (updateRowVisibility) updateRowVisibility();
}
