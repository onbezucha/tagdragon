// ─── VIEW MODE STRATEGY INTERFACE ────────────────────────────────────────────

import type { ParsedRequest } from '@/types/request';
import type { ViewModeId } from '@/types/view-mode';
import { DOM } from '../utils/dom';
import * as state from '../state';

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

// ─── VIEW VISIBILITY HELPER ───────────────────────────────────────────────────
//
// BUG 1 (2025-07-09): Stream → Pinned/Grouped/Stack → Stream used to leave
// a zombie empty-state overlay because each non-stream view's deactivate()
// blindly set `DOM.empty.style.display = ''`. If real requests existed in
// state, the welcome message would appear OVER the actual request list.
//
// `restoreStreamVisibility()` consults `state.getAllRequests()` and shows the
// empty state only when there are zero requests — same semantics as initial
// page load. Called from:
//   - StreamView.activate()      (re-shows correct state on re-entry)
//   - PinnedView.deactivate()    (was: blind `style.display = ''`)
//   - GroupedView.deactivate()   (was: blind `style.display = ''`)
//   - StackView.deactivate()     (was: blind `style.display = ''`)
//
// Tests: tests/panel/views/restore-stream-visibility.test.ts
export function restoreStreamVisibility(): void {
  try {
    const hasRequests = state.getAllRequests().length > 0;

    if (hasRequests) {
      // Hide welcome message so it doesn't overlay real requests
      if (DOM.empty) DOM.empty.style.display = 'none';
      // Restore the request list visibility (other views set it to 'none')
      if (DOM.list) DOM.list.style.display = '';
    } else {
      // Zero requests → show the welcome message
      if (DOM.empty) DOM.empty.style.display = '';
    }
  } catch {
    // state.getAllRequests() may throw if state module not yet initialized
    // (e.g. during view-mode-manager construction in early panel boot).
    // Fail silently — the empty state will default to CSS-defined visibility.
  }
}
