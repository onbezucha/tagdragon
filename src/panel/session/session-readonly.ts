// ─── SESSION READ-ONLY (Phase 7D) ──────────────────────────────────────────
// Loads a saved session into the DataLayer tab as a read-only view.
// While active, live push capture is paused (receiveDataLayerPush returns early).
// A banner at the top of the DataLayer view indicates read-only mode + session title.

import type { DataLayerSession, SessionPushData } from '@/types/session';
import type { DlTimelineEntry, DataLayerPush } from '@/types/datalayer';
import * as dlState from '@/panel/datalayer/state';
import { DOM } from '@/panel/utils/dom';

let _loadedSession: DataLayerSession | null = null;
let _loadedSessionId: string | null = null;

export function getLoadedSession(): DataLayerSession | null {
  return _loadedSession;
}

export function getLoadedSessionId(): string | null {
  return _loadedSessionId;
}

/**
 * Enter read-only mode — replace live DL state with session entries.
 * Live capture is paused; banner shows session title.
 *
 * IMPORTANT: Set read-only flag BEFORE clearing state to prevent
 * race condition with incoming pushes.
 */
export function enterReadOnlyMode(session: DataLayerSession): void {
  dlState.setReadOnlyMode(true);
  dlState.clearDlPushes();

  // Rebuild entries from session
  for (const entry of session.entries) {
    const dlEntry = sessionPushDataToTimelineEntry(entry);
    if (dlEntry) dlState.addDlPush(dlEntry);
  }

  // Re-render push list
  if (typeof window.flushPendingDlPushes === 'function') {
    window.flushPendingDlPushes();
  }

  _loadedSession = session;
  _loadedSessionId = session.id;
  showBanner(session.title);
}

/**
 * Exit read-only mode — clear loaded data, resume live capture.
 */
export function exitReadOnlyMode(): void {
  dlState.setReadOnlyMode(false);
  dlState.clearDlPushes();

  // Re-render
  if (typeof window.flushPendingDlPushes === 'function') {
    window.flushPendingDlPushes();
  }

  _loadedSession = null;
  _loadedSessionId = null;
  hideBanner();
}

function sessionPushDataToTimelineEntry(data: SessionPushData): DlTimelineEntry | null {
  // Skip nav markers for now (they carry no real data)
  if (data.source === 'navigation') return null;

  // Reconstruct minimal DataLayerPush for render path
  const push: DataLayerPush = {
    id: data.id,
    source: data.source,
    sourceLabel: data.sourceLabel,
    pushIndex: data.pushIndex,
    timestamp: data.timestamp,
    data: data.data,
    cumulativeState: null,
    _eventName: data._eventName,
    _ecommerceType: data._ecommerceType ?? null,
  };
  return push;
}

function showBanner(title: string): void {
  const banner = DOM.dlReadonlyBanner;
  const titleEl = DOM.dlReadonlyTitle;
  if (banner) banner.hidden = false;
  if (titleEl) titleEl.textContent = title;
}

function hideBanner(): void {
  const banner = DOM.dlReadonlyBanner;
  if (banner) banner.hidden = true;
}

declare global {
  interface Window {
    flushPendingDlPushes?: () => void;
  }
}
