// ─── VIEW MODE STRATEGY INTERFACE ────────────────────────────────────────────

import type { ParsedRequest } from '@/types/request';
import type { ViewModeId } from '@/types/view-mode';

/**
 * Strategy interface — každý view mód implementuje tyto metody.
 */
export interface ViewMode {
  readonly id: ViewModeId;
  readonly label: string;

  /** Zavolá se, když se mód stane aktivním. Mountne svůj DOM do kontejneru. */
  activate(): void;

  /** Zavolá se při přepnutí jinam. Uklidí DOM, listenery, animace. */
  deactivate(): void;

  /** Zavolá se, když přijde nový request (live capture). */
  onRequestAdded?(request: ParsedRequest): void;

  /** Zavolá se při Clear all. */
  onClear?(): void;

  /** Zavolá se při změně filtru. */
  onFilterChange?(): void;
}
