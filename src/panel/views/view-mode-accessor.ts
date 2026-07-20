// ─── VIEW MODE ACCESSOR ───────────────────────────────────────────────────────

import type { ViewModeManager } from './view-mode-manager';

let _manager: ViewModeManager | null = null;

export function setViewModeManager(manager: ViewModeManager): void {
  _manager = manager;
}

export function getViewModeManager(): ViewModeManager | null {
  return _manager;
}
