// ─── HEADERS TAB RENDERER ────────────────────────────────────────────────────

import { parseHeaders, type HeaderCategory, type ParsedHeader } from '../utils/header-parser';
import { esc } from '../utils/format';
import { maskValue } from '../utils/mask-value';
import type { ParsedRequest } from '@/types/request';

declare global {
  interface Window {
    _getHeavyData?: (id: number) =>
      | {
          responseBody?: string | null;
          requestHeaders?: Record<string, string> | null;
          responseHeaders?: Record<string, string> | null;
        }
      | null
      | undefined;
  }
}

/** Section titles keyed by category. */
const SECTION_TITLES: Record<HeaderCategory, string> = {
  pseudo: 'Browser-internal',
  http: 'HTTP Request',
  response: 'Response Headers',
};

/** Render a masked (sensitive) header value with reveal button. */
function renderMaskedValue(value: string): string {
  const masked = maskValue(value);
  return `
    <span class="header-value header-value--masked" data-full-value="${esc(value)}">${esc(masked)}</span>
    <button class="header-reveal-btn" data-reveal="true" aria-label="Toggle reveal">👁</button>
  `;
}

/** Render a normal (non-sensitive) header value. */
function renderNormalValue(value: string): string {
  return `<span class="header-value">${esc(value)}</span>`;
}

/** Render a single header row. */
function renderHeaderRow(header: ParsedHeader): string {
  const valueHtml = header.isSensitive
    ? renderMaskedValue(header.value)
    : renderNormalValue(header.value);

  if (header.isCookie) {
    // Cookie row — render with toggle arrow + collapsible cookie list
    const cookies = header.cookies ?? [];
    const cookieItems = cookies
      .map((c) => {
        const masked = maskValue(c.value);
        return `
          <div class="cookie-item">
            <span class="cookie-name">${esc(c.name)}</span>
            <span class="cookie-value header-value--masked" data-full-value="${esc(c.value)}">${esc(masked)}</span>
            <button class="header-reveal-btn" data-reveal="true" aria-label="Toggle reveal">👁</button>
          </div>
        `;
      })
      .join('');

    return `
      <div class="header-row header-row--cookie" data-key="${esc(header.key)}">
        <span class="tree-toggle">▾</span>
        <span class="header-key">${esc(header.key)}</span>
        <span class="header-value">${esc(cookies.length)} cookie${cookies.length === 1 ? '' : 's'}</span>
      </div>
      <div class="cookie-list">${cookieItems}</div>
    `;
  }

  return `
    <div class="header-row" data-key="${esc(header.key)}">
      <span class="header-key">${esc(header.key)}</span>
      ${valueHtml}
    </div>
  `;
}

/** Render a single section (pseudo / http / response). */
function renderSection(category: HeaderCategory, headers: ParsedHeader[]): string {
  if (headers.length === 0) return '';
  const title = SECTION_TITLES[category];
  const rows = headers.map(renderHeaderRow).join('');
  return `
    <div class="headers-section">
      <div class="headers-section-header headers-section-header--${category}">${title} (${headers.length})</div>
      ${rows}
    </div>
  `;
}

/**
 * Render merged headers tab (request + response headers).
 */
export function renderHeadersTab(data: ParsedRequest): string {
  const { pseudo, http, response } = parseHeaders(data.requestHeaders, data.responseHeaders);

  const total = pseudo.length + http.length + response.length;
  if (total === 0) {
    return '<div class="empty-tab">No headers.</div>';
  }

  return [
    renderSection('pseudo', pseudo),
    renderSection('http', http),
    renderSection('response', response),
  ]
    .filter(Boolean)
    .join('');
}

/**
 * Load heavy data (headers, response body) from devtools.js.
 */
export function loadHeavyData(data: ParsedRequest): void {
  // Retrieve heavy data from devtools.js via the exposed function
  const getHeavyData = window._getHeavyData;
  if (getHeavyData) {
    const heavy = getHeavyData(data.id);
    if (heavy) {
      data.responseBody = heavy.responseBody;
      data.requestHeaders = heavy.requestHeaders;
      data.responseHeaders = heavy.responseHeaders;
    }
  }
}
