// ─── STREAM VIEW ──────────────────────────────────────────────────────────────

import type { ViewMode } from './view-mode';

/**
 * StreamView = současné chování.
 * Neimplementuje onRequestAdded — requesty se renderují přes existující
 * flushPendingRequests() pipeline v network-controller.ts.
 */
export class StreamView implements ViewMode {
  readonly id = 'stream' as const;
  readonly label = 'Stream';

  activate(): void {
    // #request-list je už v DOM, nic není potřeba
  }

  deactivate(): void {
    // Není co uklízet
  }
}
