// ─── HTML ESCAPE ────────────────────────────────────────────────────────────
// Shared HTML escape utility used by every UI surface that interpolates
// data into innerHTML, template literals, or attribute values.
//
// Covers all characters relevant to XSS in both text and template-literal
// contexts: & < > " ' ` $

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
  $: '&#36;',
};

/**
 * Escape a string for safe interpolation into HTML text or attribute values.
 * Covers all characters relevant to XSS in both text and template-literal
 * contexts: & < > " ' ` $
 */
export function escapeHtml(str: unknown): string {
  return String(str ?? '').replace(/[&<>"'`$]/g, (m) => HTML_ESCAPE_MAP[m] ?? m);
}
