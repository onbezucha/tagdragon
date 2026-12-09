// ─── SESSION STORE (Phase 7B) ───────────────────────────────────────────────
// IndexedDB CRUD for DataLayerSession persistence.
//
// Why IndexedDB, not chrome.storage.local:
//   - chrome.storage.local has 10MB total limit; one session with 500 pushes
//     can be 2-5MB.
//   - IndexedDB quota is ~50MB+ in extension context.
//   - Supports structured queries (list by date, delete by id).
//   - No serialization overhead (stores structured objects directly).

import type { DataLayerSession } from '@/types/session';
import { SESSION_SCHEMA_VERSION } from '@/shared/constants';

const DB_NAME = 'tagdragon_sessions';
const DB_VERSION = 1;
const STORE_NAME = 'sessions';

export interface SessionListItem {
  id: string;
  title: string;
  createdAt: string;
  url: string;
  totalPushes: number;
  validationErrors: number;
  consentViolations: number;
}

/** Feature detection — IndexedDB may not be available in all contexts (e.g. some tests). */
export function isSessionStoreSupported(): boolean {
  return typeof indexedDB !== 'undefined';
}

// ─── DB OPENING ─────────────────────────────────────────────────────────────

let _dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (): void => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = (): void => resolve(req.result);
    req.onerror = (): void => reject(req.error);
  }).catch((err) => {
    // Reset cached promise so retry can succeed
    _dbPromise = null;
    throw err;
  });
  return _dbPromise;
}

// ─── HELPERS ────────────────────────────────────────────────────────────────

function promisifyRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = (): void => resolve(req.result);
    req.onerror = (): void => reject(req.error);
  });
}

// ─── CRUD ───────────────────────────────────────────────────────────────────

export async function saveSession(session: DataLayerSession): Promise<void> {
  if (!isSessionStoreSupported()) {
    throw new Error('IndexedDB not available');
  }
  if (session.schemaVersion !== SESSION_SCHEMA_VERSION) {
    throw new Error(
      `Schema version mismatch: expected ${SESSION_SCHEMA_VERSION}, got ${session.schemaVersion}`
    );
  }
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    await new Promise<void>((resolve, reject) => {
      const req = store.put(session);
      req.onsuccess = (): void => resolve();
      req.onerror = (): void => reject(req.error);
    });
    await txDone(tx);
  } catch (err) {
    if (err instanceof Error && err.name === 'QuotaExceededError') {
      throw new Error('Session too large. Try clearing old sessions to free space.');
    }
    throw err;
  }
}

export async function getSession(id: string): Promise<DataLayerSession | null> {
  if (!isSessionStoreSupported()) return null;
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const result = await promisifyRequest(
      store.get(id) as IDBRequest<DataLayerSession | undefined>
    );
    if (!result) return null;
    // Defensive schema check (e.g. older versions in storage)
    if (result.schemaVersion !== SESSION_SCHEMA_VERSION) {
      console.warn('[TagDragon] Session schema mismatch, returning null');
      return null;
    }
    return result;
  } catch {
    return null;
  }
}

export async function listSessions(): Promise<SessionListItem[]> {
  if (!isSessionStoreSupported()) return [];
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const all = await promisifyRequest(store.getAll() as IDBRequest<DataLayerSession[]>);
    // Sort newest first
    const sorted = [...all].sort((a, b) =>
      a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0
    );
    return sorted.map(toListItem);
  } catch {
    return [];
  }
}

export async function deleteSession(id: string): Promise<void> {
  if (!isSessionStoreSupported()) return;
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    await new Promise<void>((resolve, reject) => {
      const req = store.delete(id);
      req.onsuccess = (): void => resolve();
      req.onerror = (): void => reject(req.error);
    });
    await txDone(tx);
  } catch {
    /* ignore — best-effort delete */
  }
}

export async function deleteAllSessions(): Promise<void> {
  if (!isSessionStoreSupported()) return;
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    await new Promise<void>((resolve, reject) => {
      const req = store.clear();
      req.onsuccess = (): void => resolve();
      req.onerror = (): void => reject(req.error);
    });
    await txDone(tx);
  } catch {
    /* ignore */
  }
}

/**
 * Patch title/tags/notes WITHOUT rewriting the full session blob.
 * Loads → patches → saves. For Phase 1 the savings are marginal (blobs are
 * small), but this is the right interface for future scaling.
 */
export async function updateSessionMeta(
  id: string,
  patch: { title?: string; tags?: string[]; notes?: string }
): Promise<void> {
  const session = await getSession(id);
  if (!session) return;
  if (patch.title !== undefined) session.title = patch.title;
  if (patch.tags !== undefined) session.tags = patch.tags;
  if (patch.notes !== undefined) session.notes = patch.notes;
  await saveSession(session);
}

function toListItem(s: DataLayerSession): SessionListItem {
  return {
    id: s.id,
    title: s.title,
    createdAt: s.createdAt,
    url: s.url,
    totalPushes: s.metadata.totalPushes,
    validationErrors: s.metadata.validationErrors,
    consentViolations: s.metadata.consentViolations,
  };
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = (): void => resolve();
    tx.onerror = (): void => reject(tx.error);
    tx.onabort = (): void => reject(tx.error);
  });
}

/** Test-only: reset internal cached DB connection. */
export function _resetSessionStoreForTests(): void {
  _dbPromise = null;
}
