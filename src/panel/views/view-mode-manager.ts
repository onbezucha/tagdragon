// ─── VIEW MODE MANAGER ───────────────────────────────────────────────────────

import type { ParsedRequest } from '@/types/request';
import type { ViewModeId } from '@/types/view-mode';
import type { ViewMode } from './view-mode';

export class ViewModeManager {
  private modes = new Map<ViewModeId, ViewMode>();
  private activeMode: ViewMode | null = null;

  register(mode: ViewMode): void {
    this.modes.set(mode.id, mode);
  }

  switchTo(id: ViewModeId): void {
    this.activeMode?.deactivate();
    this.activeMode = this.modes.get(id) ?? null;
    this.activeMode?.activate();
  }

  notifyRequestAdded(request: ParsedRequest): void {
    this.activeMode?.onRequestAdded?.(request);
  }

  notifyClear(): void {
    this.activeMode?.onClear?.();
  }

  notifyFilterChange(): void {
    this.activeMode?.onFilterChange?.();
  }

  getActiveMode(): ViewMode | null {
    return this.activeMode;
  }

  getActiveModeId(): ViewModeId | null {
    return this.activeMode?.id ?? null;
  }
}
