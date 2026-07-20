// ─── SECTION STATES ─────────────────────────────────────────────────────────
// Cleanup helpers for section highlight / dim states on page dividers
// and request rows. Used by selectRequest, closeDetailPane, and pruneIfNeeded
// to remove the highlight classes before re-applying them.

/**
 * Clear all section-active / section-dimmed highlight classes from page
 * dividers and request rows in the given scope (defaults to document).
 *
 * Used by:
 * - selectRequest() in detail-pane.ts
 * - closeDetailPane() in detail-pane.ts
 * - pruneIfNeeded() in network-controller.ts
 */
export function clearSectionStates(scope: ParentNode = document): void {
  scope.querySelectorAll('.page-divider.section-active').forEach((d) => {
    d.classList.remove('section-active');
  });
  scope.querySelectorAll('.page-divider.section-dimmed').forEach((d) => {
    d.classList.remove('section-dimmed');
  });
  scope.querySelectorAll('.req-row.section-active').forEach((r) => {
    r.classList.remove('section-active');
  });
  scope.querySelectorAll('.req-row.section-dimmed').forEach((r) => {
    r.classList.remove('section-dimmed');
  });
}
