// ─── COOKIE PARSER ───────────────────────────────────────────────────────────

export interface ParsedCookie {
  name: string;
  value: string;
}

/**
 * Parse a Cookie header value into individual cookies.
 * Handles the standard "name=value; name2=value2" format.
 * Returns empty array for null/undefined/empty input.
 */
export function parseCookies(cookieHeader: string | null | undefined): ParsedCookie[] {
  if (!cookieHeader) return [];

  const result: ParsedCookie[] = [];
  const segments = cookieHeader.split(';');

  for (const raw of segments) {
    const segment = raw.trim();
    if (!segment) continue;

    const eqIdx = segment.indexOf('=');
    if (eqIdx === -1) {
      // No "=" present — treat whole segment as name with empty value
      result.push({ name: segment, value: '' });
      continue;
    }

    const name = segment.slice(0, eqIdx).trim();
    const value = segment.slice(eqIdx + 1).trim();
    result.push({ name, value });
  }

  return result;
}
