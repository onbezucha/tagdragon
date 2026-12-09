// ─── STREAM VIEW ──────────────────────────────────────────────────────────────

import type { ViewMode } from './view-mode';
import { restoreStreamVisibility } from './view-mode';

/**
 * StreamView = současné chování.
 * Neimplementuje onRequestAdded — requesty se renderují přes existující
 * flushPendingRequests() pipeline v network-controller.ts.
 */
export class StreamView implements ViewMode {
  readonly id = 'stream' as const;
  readonly label = 'Stream';

  activate(): void {
    // When re-entering Stream from another view (Pinned/Grouped/Stack),
    // its deactivate() left the empty state in `display: ''`. Re-evaluate
    // based on current state — see BUG 1 (2025-07-09) and visibility-helper.ts.
    restoreStreamVisibility();
    // Re-sync page dividers in DOM.list. While another view was active,
    // receivePageNavigation() still inserted dividers into the hidden
    // DOM.list — but the ordering may be stale, or some dividers may be
    // missing entirely if a race occurred with flushPendingRequests.
    // resyncPageDividers() is idempotent (skips existing dividers) so
    // it's safe to call on every activate.
    window.resyncPageDividers?.();
  }

  deactivate(): void {
    // Není co uklízet
  }
}
