// ─── JSON SYNTAX HIGHLIGHT TOKENS ─────────────────────────────────────────────
// Shared color constants for JSON tree/syntax rendering.
// These mirror the CSS custom properties defined in styles/input.css so that
// logic operating on raw colors (e.g. canvas, off-DOM contexts) stays consistent.

/** Keys are case-insensitive-sensitive. A key is considered "sensitive" if it matches one of these. */
export const SENSITIVE_KEY_PATTERNS: readonly RegExp[] = [
  /^(?:x-)?api[-_]?key$/i,
  /^(?:authorization|auth[-_]?token|access[-_]?token|secret|passwd|password)$/i,
  /^client[-_]?secret$/i,
  /^session[-_]?id$/i,
  /^refresh[-_]?token$/i,
] as const;
