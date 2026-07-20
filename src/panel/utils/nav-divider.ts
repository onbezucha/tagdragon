// ─── NAV DIVIDER ─────────────────────────────────────────────────────────────
// Shared renderer for navigation dividers (page separators). Used by both the
// Network request list and the DataLayer push list — both render nearly
// identical markup with only a CSS class prefix difference.
//
// Before this helper existed, the two implementations had drifted visually
// over time and duplicated ~40 lines of identical SVG/HTML/timestamp code.

import { esc } from './format';

export interface NavDividerOptions {
  url: string;
  timestamp: string;
  /**
   * CSS class prefix used for the wrapper and its descendants.
   * 'page-divider' for the Network list, 'dl-page-divider' for DataLayer.
   */
  classPrefix: string;
  /**
   * Dataset attribute name for the navigation ID.
   * 'navId' for the Network list, 'navId' for DataLayer too — kept here
   * for future divergence if needed.
   */
  navIdAttr?: string;
  /** The navigation ID itself. */
  navId: string;
  /** Optional extra dataset attributes (key → value). */
  dataset?: Record<string, string>;
}

/**
 * Format a navigation timestamp as HH:MM:SS in en-GB locale.
 * Exported so callers can format timestamps consistently outside of dividers.
 */
export function formatNavTime(ts: string): string {
  return new Date(ts).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/**
 * Parse a URL into hostname + path components for display in dividers.
 * Returns the original URL as the path on parse failure.
 */
function parseNavUrl(url: string): { hostname: string; displayPath: string } {
  try {
    const u = new URL(url);
    return {
      hostname: u.hostname,
      displayPath: u.pathname + u.search,
    };
  } catch {
    return { hostname: '', displayPath: url };
  }
}

/**
 * Build a navigation divider element (page separator).
 * Shared between the Network list and the DataLayer push list.
 *
 * The returned element is NOT appended to any container — callers handle placement.
 */
export function createNavDivider(opts: NavDividerOptions): HTMLElement {
  const { hostname, displayPath } = parseNavUrl(opts.url);
  const timeStr = formatNavTime(opts.timestamp);
  const navIdAttr = opts.navIdAttr ?? 'navId';
  const cls = opts.classPrefix;

  const divider = document.createElement('div');
  divider.className = cls;

  // Set dataset attributes directly via the DOM API — reliable in jsdom and
  // browser alike, no HTML escaping roundtrip needed.
  divider.dataset[navIdAttr] = opts.navId;
  if (opts.dataset) {
    for (const [k, v] of Object.entries(opts.dataset)) {
      divider.dataset[k] = v;
    }
  }

  divider.title = opts.url;

  divider.innerHTML = `
    <div class="${cls}-left">
      <svg class="${cls}-chevron" width="12" height="12" viewBox="0 0 24 24"
           fill="none" stroke="currentColor" stroke-width="2">
        <path d="m6 9 6 6 6-6"/>
      </svg>
      <svg class="${cls}-favicon" width="16" height="16" viewBox="0 0 24 24"
           fill="none" stroke="currentColor" stroke-width="1.5">
        <circle cx="12" cy="12" r="10"/>
        <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/>
        <path d="M2 12h20"/>
      </svg>
      <span class="${cls}-hostname">${esc(hostname)}</span>
      <span class="${cls}-time">${esc(timeStr)}</span>
      <span class="${cls}-path">${esc(displayPath)}</span>
    </div>
    <div class="${cls}-right">
      <span class="${cls}-count">0</span>
    </div>
  `;

  return divider;
}
