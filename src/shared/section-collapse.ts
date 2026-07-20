// ─── SECTION COLLAPSE ────────────────────────────────────────────────────────
// Shared helper for collapsing/expanding page-navigation sections in lists.
// Both the Network list (.req-row) and the DataLayer list (.dl-push-row) use
// the same pattern: toggle `.collapsed` on the divider, then propagate
// `.page-collapsed` to all rows belonging to the section.

/**
 * Toggle the collapsed state of a page-navigation section.
 *
 * @param divider     The divider element whose section to collapse/expand.
 * @param rowSelector Returns a CSS selector for rows belonging to this
 *                    section, given the navId from the divider's dataset.
 *                    e.g. `(id) => `.req-row[data-page-nav-id="${id}"]``
 * @param scope       The list element to query within (e.g. DOM.list or DOM.dlPushList).
 */
export function toggleSectionCollapse(
  divider: HTMLElement,
  rowSelector: (navId: string) => string,
  scope: ParentNode
): void {
  divider.classList.toggle('collapsed');

  const isCollapsed = divider.classList.contains('collapsed');
  const navId = divider.dataset.navId;
  if (!navId) return;

  const rows = scope.querySelectorAll(rowSelector(navId));
  for (const row of rows) {
    row.classList.toggle('page-collapsed', isCollapsed);
  }
}
