/**
 * URL parameter parser utility
 * Shared URL/POST body parsing utilities used by all providers.
 */

import type { HARPostBody } from '@/types/har';

type ParamValue = string;
type ParamRecord = Record<string, ParamValue>;

/**
 * Fast query string parser — avoids allocating URL/URLSearchParams objects.
 * Only extracts query parameters from the URL string using manual string operations.
 */
function fastParseQueryString(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const qStart = url.indexOf('?');
  if (qStart === -1) return params;
  const hashStart = url.indexOf('#', qStart);
  const qStr = hashStart === -1 ? url.substring(qStart + 1) : url.substring(qStart + 1, hashStart);
  let start = 0;
  while (start < qStr.length) {
    const eq = qStr.indexOf('=', start);
    const amp = qStr.indexOf('&', start);
    const end = amp === -1 ? qStr.length : amp;
    if (eq !== -1 && eq < end) {
      try {
        // Replace + with space for URL-encoded form data compatibility
        const decodedValue = qStr.substring(eq + 1, end).replace(/\+/g, ' ');
        params[decodeURIComponent(qStr.substring(start, eq))] = decodeURIComponent(decodedValue);
      } catch {
        // Invalid URI component — store raw
        params[qStr.substring(start, eq)] = qStr.substring(eq + 1, end);
      }
    }
    start = end + 1;
  }
  return params;
}

/**
 * Convert any postBody format to plain string for further parsing.
 * Handles string, object, and HAR format post bodies.
 */
export function postBodyToString(postBody: unknown): string {
  if (!postBody) return '';
  if (typeof postBody === 'string') return postBody;

  // Came as an object from parsePostBody — convert back to URLencoded string
  // so getParams can read parameters correctly
  if (typeof postBody === 'object' && !('text' in postBody) && !('raw' in postBody)) {
    return Object.entries(postBody as Record<string, unknown>)
      .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(String(v)))
      .join('&');
  }

  // HAR format: {text: "...", mimeType: "..."}
  const har = postBody as HARPostBody;
  if (har.text) return har.text;

  // HAR raw bytes
  if (har.raw && har.raw[0]?.bytes) {
    try {
      return atob(har.raw[0].bytes);
    } catch {
      return '';
    }
  }

  return '';
}

/**
 * Parse URL query string + POST body into one merged object.
 * Adobe Analytics sends parameters either in URL (GET) or as urlencoded POST body.
 * Both variants must be merged — POST body takes precedence over URL.
 */
export function getParams(url: string, postBody?: unknown): ParamRecord {
  const params: ParamRecord = {};

  // 1. First URL query string — fast parse, no URL object allocation
  const queryParams = fastParseQueryString(url);
  for (const k in queryParams) {
    params[k] = queryParams[k];
  }

  // 2. POST body — overwrites any duplicates from URL
  const bodyStr = postBodyToString(postBody);
  if (bodyStr) {
    // Try URLencoded first (most common for tracking pixels and AA implementations)
    // v1=value&v2=other&pageName=Home&events=purchase
    // Manual parse to avoid URLSearchParams allocation
    let hasParams = false;
    let bodyStart = 0;
    while (bodyStart < bodyStr.length) {
      const eq = bodyStr.indexOf('=', bodyStart);
      const amp = bodyStr.indexOf('&', bodyStart);
      const end = amp === -1 ? bodyStr.length : amp;
      if (eq !== -1 && eq < end) {
        try {
          // Replace + with space for URL-encoded form data compatibility
          const decodedValue = bodyStr.substring(eq + 1, end).replace(/\+/g, ' ');
          params[decodeURIComponent(bodyStr.substring(bodyStart, eq))] =
            decodeURIComponent(decodedValue);
        } catch {
          params[bodyStr.substring(bodyStart, eq)] = bodyStr.substring(eq + 1, end);
        }
        hasParams = true;
      }
      bodyStart = end + 1;
    }
    if (hasParams) return params;

    // Fallback to JSON (Web SDK, some modern implementations)
    try {
      const json = JSON.parse(bodyStr);
      if (json && typeof json === 'object') {
        for (const [k, v] of Object.entries(json)) {
          if (v == null) continue;
          params[k] = typeof v === 'string' ? v : JSON.stringify(v);
        }
        return params;
      }
    } catch {
      // Not JSON, give up
    }
  }

  return params;
}

/**
 * Extract a capturing group from a URL path using a regex.
 */
export function extractPath(url: string, regex: RegExp): string | undefined {
  const m = url.match(regex);
  return m ? m[1] : undefined;
}

/**
 * URL query + POST body as an ordered list of [key, value] pairs.
 * Unlike {@link getParams} this keeps order and duplicates, which matters for
 * formats that encode structure by position (e.g. Adobe Analytics context data:
 * `c.&a.&page=Home&.a&.c`).
 */
export function getOrderedParams(url: string, postBody?: unknown): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const dec = (v: string): string => {
    const x = v.replace(/\+/g, ' ');
    try {
      return decodeURIComponent(x);
    } catch {
      return x;
    }
  };
  const addQuery = (q: string): void => {
    for (const part of q.split('&')) {
      if (!part) continue;
      const eq = part.indexOf('=');
      out.push(eq === -1 ? [dec(part), ''] : [dec(part.slice(0, eq)), dec(part.slice(eq + 1))]);
    }
  };
  const qStart = url.indexOf('?');
  if (qStart !== -1) {
    const hash = url.indexOf('#', qStart);
    addQuery(url.slice(qStart + 1, hash === -1 ? undefined : hash));
  }
  const body = postBodyToString(postBody);
  if (body && body.includes('=') && !body.trimStart().startsWith('{')) addQuery(body);
  return out;
}

/**
 * Walk Adobe Analytics context data. Keys are wrapped in `c.` … `.c` markers and
 * nested namespaces use `name.` … `.name` markers (neither carries a value).
 * Returns flat dotted keys: `{ 'a.activitymap.page': 'Home', 'my.foo': 'bar' }`.
 */
export function parseAdobeContextData(pairs: Array<[string, string]>): Record<string, string> {
  const result: Record<string, string> = {};
  let inContext = false;
  const stack: string[] = [];
  for (const [key, value] of pairs) {
    if (!inContext) {
      if (key === 'c.' && value === '') inContext = true;
      continue;
    }
    if (key === '.c' && value === '' && stack.length === 0) {
      inContext = false;
      continue;
    }
    if (value === '' && key.length > 1 && key.endsWith('.') && !key.startsWith('.')) {
      stack.push(key.slice(0, -1));
      continue;
    }
    if (value === '' && key.length > 1 && key.startsWith('.')) {
      stack.pop();
      continue;
    }
    result[[...stack, key].join('.')] = value;
  }
  return result;
}
