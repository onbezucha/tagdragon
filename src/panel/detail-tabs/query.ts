// ─── QUERY TAB RENDERER ──────────────────────────────────────────────────────

import { renderQueryTreeHTML } from '../utils/json-tree';

/**
 * Render query parameters as an interactive JSON tree.
 * Nested JSON values (e.g. events=[{...}]) are parsed into expandable nodes.
 */
export function renderQueryTree(obj: Record<string, unknown> | null | undefined): string {
  if (!obj || !Object.keys(obj).length) {
    return '<div class="empty-tab">No parameters.</div>';
  }
  return renderQueryTreeHTML(obj);
}
