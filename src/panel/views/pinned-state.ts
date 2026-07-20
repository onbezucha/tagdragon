// ─── PINNED STATE ACCESSOR ────────────────────────────────────────────────────
// Lightweight, framework-free accessor for the current PinnedStore singleton.
//
// Why this exists:
//   request-list.ts needs to ask "is this requestId currently pinned?" while
//   building a stream row. But pinned-view.ts already imports createRequestRow
//   FROM request-list.ts, so a direct request-list → pinned-view import would
//   create a circular dependency.
//
//   This module has zero imports from either pinned-view.ts or
//   request-list.ts — only from pinned-store.ts (the type-only `PinnedStore`
//   class is used as a type annotation). pinned-view.ts calls setPinnedStore()
//   when it creates the store, and request-list.ts calls isPinnedRequest()
//   while rendering rows.

import type { PinnedStore } from './pinned-store';

let _store: PinnedStore | null = null;

/**
 * Register (or clear) the active PinnedStore singleton.
 * Called by pinned-view.ts when initPinnedView() creates the store.
 */
export function setPinnedStore(store: PinnedStore | null): void {
  _store = store;
}

/**
 * Check whether a given requestId is currently pinned.
 * Safe to call before the store is initialized — returns false.
 *
 * Used by createRequestRow() to re-apply the .is-pinned class on stream rows
 * that match a requestId pinned before the current page reload.
 */
export function isPinnedRequest(requestId: string): boolean {
  return _store?.isPinned(requestId) ?? false;
}
