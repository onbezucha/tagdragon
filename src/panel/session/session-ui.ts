// ─── SESSION UI (Phase 7C) ──────────────────────────────────────────────────
// Save Session button + session list modal lifecycle.
// Wires up: Save → serialize → store in IndexedDB → toast.
// Modal: lists saved sessions with Load / Export / Delete actions.

import { DOM } from '@/panel/utils/dom';
import { registerPopover } from '@/panel/utils/popover-manager';
import * as dlState from '@/panel/datalayer/state';
import { serializeSession } from './session-serializer';
import {
  saveSession,
  getSession,
  listSessions,
  deleteSession,
  isSessionStoreSupported,
  type SessionListItem,
} from './session-store';
import { exportSessionJson } from './session-export';
import { enterReadOnlyMode, exitReadOnlyMode } from './session-readonly';

let _modalOpen = false;
let _initialized = false;

/**
 * Initialize Session UI — wire up Save Session button, modal close, banner exit,
 * register with popover manager, and bind keyboard shortcuts.
 */
export function initSessionUi(): void {
  if (_initialized) return;
  _initialized = true;

  // Register with popover manager (so closeAllPopovers() closes it)
  registerPopover('session', closeSessionModal);

  // Save Session button
  const btn = DOM.dlBtnSaveSession;
  if (btn) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      void handleSaveClick();
    });
  }

  // Close button
  const closeBtn = DOM.btnSessionClose;
  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      closeSessionModal();
    });
  }

  // Exit read-only mode
  const exitBtn = DOM.btnExitReadonly;
  if (exitBtn) {
    exitBtn.addEventListener('click', () => {
      exitReadOnlyMode();
    });
  }

  // Update Save button disabled state when push count changes
  updateSaveButtonState();
  document.addEventListener('tagdragon:dl-pushes-changed', updateSaveButtonState);
}

export function isSessionModalOpen(): boolean {
  return _modalOpen;
}

/** Test-only: reset internal state. */
export function _resetSessionUiForTests(): void {
  _initialized = false;
  _modalOpen = false;
}

export function openSessionModal(): void {
  if (!DOM.sessionModal) return;
  DOM.sessionModal.hidden = false;
  _modalOpen = true;
  void renderSessionList();
}

export function closeSessionModal(): void {
  if (!DOM.sessionModal) return;
  DOM.sessionModal.hidden = true;
  _modalOpen = false;
}

export function toggleSessionModal(): void {
  if (_modalOpen) {
    closeSessionModal();
  } else {
    openSessionModal();
  }
}

/**
 * Save button click: serialize live state + save to IndexedDB + open modal.
 * If IndexedDB unavailable, surface error.
 */
async function handleSaveClick(): Promise<void> {
  if (!isSessionStoreSupported()) {
    showSaveToast('Session storage not available in this context', 'error');
    return;
  }

  const pushCount = dlState.getDlTotalCount();
  if (pushCount === 0) {
    showSaveToast('Nothing to save — no dataLayer pushes captured yet', 'warn');
    return;
  }

  try {
    const session = serializeSession();
    await saveSession(session);
    showSaveToast(`Session saved (${pushCount} pushes)`, 'success');
    openSessionModal();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    showSaveToast(`Save failed: ${message}`, 'error');
  }
}

async function renderSessionList(): Promise<void> {
  const container = DOM.sessionList;
  if (!container) return;
  container.innerHTML = '';

  const items = await listSessions();
  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'session-empty';
    empty.textContent = 'No saved sessions yet.';
    container.appendChild(empty);
    return;
  }

  for (const item of items) {
    container.appendChild(renderSessionRow(item));
  }

  updateStorageInfo(items.length);
}

function renderSessionRow(item: SessionListItem): HTMLElement {
  const row = document.createElement('div');
  row.className = 'session-row';
  row.dataset['id'] = item.id;

  // Title + timestamp
  const header = document.createElement('div');
  header.className = 'session-row-header';

  const title = document.createElement('span');
  title.className = 'session-row-title';
  title.textContent = item.title;

  const ts = document.createElement('span');
  ts.className = 'session-row-timestamp';
  ts.textContent = new Date(item.createdAt).toLocaleString();

  header.appendChild(title);
  header.appendChild(ts);
  row.appendChild(header);

  // Metadata line
  const meta = document.createElement('div');
  meta.className = 'session-row-meta';
  const parts = [`${item.totalPushes} push${item.totalPushes !== 1 ? 'es' : ''}`];
  if (item.validationErrors > 0) parts.push(`❌ ${item.validationErrors} errors`);
  if (item.consentViolations > 0) parts.push(`🔴 ${item.consentViolations} violations`);
  let hostname = item.url;
  try {
    hostname = new URL(item.url).hostname;
  } catch {
    /* keep raw */
  }
  parts.push(hostname);
  meta.textContent = parts.join(' · ');
  row.appendChild(meta);

  // Actions
  const actions = document.createElement('div');
  actions.className = 'session-row-actions';

  const loadBtn = document.createElement('button');
  loadBtn.className = 'session-btn session-btn-load';
  loadBtn.dataset['action'] = 'load';
  loadBtn.title = 'Load session in read-only mode';
  loadBtn.textContent = '📂 Load';

  const exportBtn = document.createElement('button');
  exportBtn.className = 'session-btn session-btn-export';
  exportBtn.dataset['action'] = 'export';
  exportBtn.title = 'Download as JSON';
  exportBtn.textContent = '⬇ JSON';

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'session-btn session-btn-delete';
  deleteBtn.dataset['action'] = 'delete';
  deleteBtn.title = 'Delete session';
  deleteBtn.textContent = '🗑';

  // Event delegation
  actions.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const action = target.dataset['action'];
    if (!action) return;
    e.stopPropagation();
    void handleRowAction(action, item.id);
  });

  actions.appendChild(loadBtn);
  actions.appendChild(exportBtn);
  actions.appendChild(deleteBtn);
  row.appendChild(actions);

  return row;
}

async function handleRowAction(action: string, id: string): Promise<void> {
  if (action === 'load') {
    const session = await getSession(id);
    if (!session) {
      showSaveToast('Session not found', 'error');
      await renderSessionList();
      return;
    }
    closeSessionModal();
    enterReadOnlyMode(session);
    showSaveToast(`Loaded "${session.title}" in read-only mode`, 'success');
  } else if (action === 'export') {
    const session = await getSession(id);
    if (!session) {
      showSaveToast('Session not found', 'error');
      return;
    }
    exportSessionJson(session);
    showSaveToast(`Exported "${session.title}"`, 'success');
  } else if (action === 'delete') {
    const session = await getSession(id);
    const confirmed = window.confirm(`Delete session "${session?.title ?? id}"?`);
    if (!confirmed) return;
    await deleteSession(id);
    await renderSessionList();
    showSaveToast('Session deleted', 'success');
  }
}

function updateStorageInfo(count: number): void {
  const info = DOM.sessionStorageInfo;
  if (info) info.textContent = `${count} session${count !== 1 ? 's' : ''} saved`;
}

function updateSaveButtonState(): void {
  // F7 (stabilization audit): disable Save when there is nothing to save.
  // The read is state-only; datalayer-controller dispatches
  // 'tagdragon:dl-pushes-changed' on flush/clear so the state stays live.
  const btn = document.getElementById('btn-save-session') as HTMLButtonElement | null;
  if (btn) btn.disabled = dlState.getDlTotalCount() === 0;
}

// ─── SAVE TOAST ─────────────────────────────────────────────────────────────
// F2 (stabilization audit): a single module-level timer + one captured
// "original" snapshot. Per-toast state let overlapping toasts restore a
// stale message as the "original" (docs/specs/stabilization-audit/ F2).
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let toastOriginal: string | null = null;

function showSaveToast(message: string, kind: 'success' | 'warn' | 'error'): void {
  // Lightweight inline toast — swap into status-hint area if available,
  // fallback to console.
  const hint = document.querySelector('.status-hint');
  if (hint) {
    // Capture the true original only once — later toasts in the same
    // sequence must not snapshot a previous toast's message.
    if (toastOriginal === null) toastOriginal = hint.textContent;
    hint.textContent = `${kind === 'error' ? '❌' : kind === 'warn' ? '⚠️' : '✅'} ${message}`;
    // Reset any pending restore from a previous toast before scheduling ours.
    if (toastTimer !== null) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      hint.textContent = toastOriginal ?? '';
      toastOriginal = null;
      toastTimer = null;
    }, 4000);
  } else {
    console.warn(`[TagDragon Session] ${kind}: ${message}`);
  }
}
