// ─── ADOBE REDIRECT UTILITIES ──────────────────────────────────────────────
// Pure validation and helper functions extracted for testability.

// ─── COOKIE DELETION ORIGIN VALIDATION ────────────────────────────────────
// Pure functions for the security-critical CLEAR_COOKIES message path.
// Extracted from background/index.ts so the origin check is unit-testable
// independently of the chrome.runtime.onMessage listener.

/**
 * Subset of chrome.runtime.MessageSender we need for cookie deletion validation.
 */
export interface CookieDeletionSender {
  tab?: { url?: string };
}

/**
 * Subset of the CLEAR_COOKIES message payload we need to validate.
 */
export interface CookieDeletionRequest {
  url: string;
  source?: string;
  tabId?: number;
}

/**
 * Determine whether a CLEAR_COOKIES message should be allowed to proceed.
 * Returns true only when the sender's origin matches the target URL's origin.
 *
 * Three trusted sender paths exist:
 *  1. Direct tab sender (`sender.tab.url` set) — origin must match target.
 *  2. DevTools panel sender with a numeric tabId — caller must additionally
 *     fetch the inspected tab URL and re-check origin (see implementation).
 *  3. Anything else — REJECTED.
 *
 * The function is purely synchronous and never throws — all parse errors
 * are coerced to `false` (safe-by-default).
 */
export function shouldAllowCookieDeletion(
  message: CookieDeletionRequest,
  sender: CookieDeletionSender
): boolean {
  let targetOrigin: string;
  try {
    targetOrigin = new URL(message.url).origin;
  } catch {
    return false;
  }

  // Path 1: Direct tab sender — validate origin synchronously.
  if (sender.tab?.url) {
    try {
      const senderOrigin = new URL(sender.tab.url).origin;
      return senderOrigin === targetOrigin;
    } catch {
      return false;
    }
  }

  // Path 2: DevTools panel sender — caller must additionally verify the
  // inspected tab URL against targetOrigin via chrome.tabs.get(). We
  // return true here so the caller proceeds with the async lookup.
  // Mirrors the original inline check: `typeof message.tabId === 'number'`.
  // Non-integer / negative / NaN values pass through here but will fail
  // at `chrome.tabs.get()` time (caller catches that and responds deleted: 0).
  if (message.source === 'devtools' && typeof message.tabId === 'number') {
    return true;
  }

  // Path 3: Unknown sender — not allowed.
  return false;
}

const ALLOWED_REDIRECT_HOSTNAMES = ['assets.adobedtm.com', 'assets.adobedtm.com.ostrk.org'];

/**
 * Validate that redirect URLs meet security requirements.
 * Returns an error message string if validation fails, or null if valid.
 */
export function validateRedirectUrls(fromUrl: string, toUrl: string): string | null {
  // Validate toUrl: must be HTTPS with allowed hostname
  try {
    const parsedTo = new URL(toUrl);
    if (parsedTo.protocol !== 'https:') {
      return 'Only HTTPS redirect targets are allowed';
    }
    if (!ALLOWED_REDIRECT_HOSTNAMES.includes(parsedTo.hostname)) {
      return 'Invalid redirect target hostname';
    }
  } catch {
    return 'Invalid redirect URL';
  }

  // Validate fromUrl: must be parseable and HTTPS
  try {
    const parsedFrom = new URL(fromUrl);
    if (parsedFrom.protocol !== 'https:') {
      return 'Only HTTPS source URLs are allowed';
    }
  } catch {
    return 'Invalid source URL';
  }

  // Reject fromUrl containing declarativeNetRequest special characters
  if (/[*^|?\\]/.test(fromUrl)) {
    return 'Source URL contains invalid characters (*, ^, |, ?, \\)';
  }

  return null;
}

/**
 * Build a deduplicated list of cookies from two cookie arrays.
 * Deduplication key: name|domain|path|storeId
 */
export function deduplicateCookies(
  byCookies: chrome.cookies.Cookie[],
  byDomain: chrome.cookies.Cookie[]
): chrome.cookies.Cookie[] {
  const seen = new Set<string>();
  return [...byCookies, ...byDomain].filter((c) => {
    const key = `${c.name}|${c.domain}|${c.path}|${c.storeId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Build the cookie URL from a cookie object.
 * Uses https:// for secure cookies, http:// otherwise.
 * Strips leading dot from domain.
 */
export function buildCookieUrl(cookie: chrome.cookies.Cookie): string {
  const domain = cookie.domain.startsWith('.') ? cookie.domain.slice(1) : cookie.domain;
  return `${cookie.secure ? 'https' : 'http'}://${domain}${cookie.path}`;
}
