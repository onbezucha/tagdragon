// ─── HEADER PARSER ───────────────────────────────────────────────────────────

import { parseCookies } from './cookie-parser';
import { SENSITIVE_KEY_PATTERNS } from '@/shared/colors/json-tokens';

export type HeaderCategory = 'pseudo' | 'http' | 'response';

export interface ParsedHeader {
  key: string;
  value: string;
  category: HeaderCategory;
  isCookie?: boolean;
  cookies?: { name: string; value: string }[];
  isSensitive?: boolean;
}

/** Lowercase set of cookie-related header keys. */
const COOKIE_KEYS = new Set(['cookie', 'set-cookie']);

/** Check whether a header key matches any sensitive pattern. */
function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERNS.some((re) => re.test(key));
}

/**
 * Categorize and parse headers into three groups: pseudo (`:method` etc.),
 * HTTP request headers, and response headers.
 *
 * @param requestHeaders Raw request headers object (lowercase keys)
 * @param responseHeaders Raw response headers object (lowercase keys)
 */
export function parseHeaders(
  requestHeaders: Record<string, string> | null | undefined,
  responseHeaders: Record<string, string> | null | undefined
): {
  pseudo: ParsedHeader[];
  http: ParsedHeader[];
  response: ParsedHeader[];
} {
  const pseudo: ParsedHeader[] = [];
  const http: ParsedHeader[] = [];
  const response: ParsedHeader[] = [];

  if (requestHeaders) {
    for (const [rawKey, rawValue] of Object.entries(requestHeaders)) {
      const key = rawKey;
      const value = rawValue ?? '';
      const lower = key.toLowerCase();

      // Pseudo headers (HTTP/2) — keys starting with ":"
      if (key.startsWith(':')) {
        pseudo.push({ key, value, category: 'pseudo' });
        continue;
      }

      // Request headers — handle cookies specially
      const isCookie = COOKIE_KEYS.has(lower);
      const parsed: ParsedHeader = {
        key,
        value,
        category: 'http',
        isCookie,
        isSensitive: isSensitiveKey(lower) || isCookie,
      };

      if (isCookie) {
        parsed.cookies = parseCookies(value);
      }

      http.push(parsed);
    }
  }

  if (responseHeaders) {
    for (const [rawKey, rawValue] of Object.entries(responseHeaders)) {
      const key = rawKey;
      const value = rawValue ?? '';
      const lower = key.toLowerCase();
      const isCookie = COOKIE_KEYS.has(lower);

      const parsed: ParsedHeader = {
        key,
        value,
        category: 'response',
        isCookie,
        isSensitive: isSensitiveKey(lower) || isCookie,
      };

      if (isCookie) {
        parsed.cookies = parseCookies(value);
      }

      response.push(parsed);
    }
  }

  return { pseudo, http, response };
}
