// ─── VALUE MASKING ───────────────────────────────────────────────────────────

/**
 * Mask a sensitive value, leaving the last few characters visible
 * for identification. Last 4 chars for values ≥ 8, last 2 for shorter values.
 *
 * Used by:
 * - Header reveal toggle (headers.ts, detail-pane.ts)
 * - Cookie value masking in headers.ts
 */
export function maskValue(value: string): string {
  if (value.length < 8) {
    return `••••${value.slice(-2)}`;
  }
  return `••••${value.slice(-4)}`;
}
