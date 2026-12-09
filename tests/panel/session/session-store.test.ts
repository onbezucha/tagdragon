import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  saveSession,
  getSession,
  listSessions,
  deleteSession,
  deleteAllSessions,
  updateSessionMeta,
  _resetSessionStoreForTests,
} from '@/panel/session/session-store';
import type { DataLayerSession } from '@/types/session';
import { SESSION_SCHEMA_VERSION } from '@/shared/constants';

function makeSession(overrides: Partial<DataLayerSession> = {}): DataLayerSession {
  return {
    schemaVersion: SESSION_SCHEMA_VERSION,
    id: 'session-' + Math.random().toString(36).slice(2, 10),
    createdAt: '2025-07-28T14:32:00.000Z',
    url: 'https://shop.example.com',
    title: 'Test session',
    sources: ['gtm'],
    sourceLabels: { gtm: 'GTM' },
    entries: [],
    consentTimeline: [],
    validationResults: {},
    correlations: [],
    tags: [],
    metadata: {
      totalPushes: 0,
      totalNavMarkers: 0,
      ecommerceEvents: 0,
      consentViolations: 0,
      validationErrors: 0,
      duration: 0,
    },
    ...overrides,
  };
}

describe('session-store', () => {
  beforeEach(async () => {
    _resetSessionStoreForTests();
    await deleteAllSessions();
  });

  it('saves and retrieves a session', async () => {
    const session = makeSession({ title: 'Persisted' });
    await saveSession(session);
    const loaded = await getSession(session.id);
    expect(loaded).not.toBeNull();
    expect(loaded!.title).toBe('Persisted');
    expect(loaded!.id).toBe(session.id);
  });

  it('returns null for unknown id', async () => {
    const result = await getSession('does-not-exist');
    expect(result).toBeNull();
  });

  it('listSessions returns newest first', async () => {
    const older = makeSession({ createdAt: '2025-07-28T10:00:00.000Z', title: 'older' });
    const newer = makeSession({ createdAt: '2025-07-28T20:00:00.000Z', title: 'newer' });
    await saveSession(older);
    await saveSession(newer);
    const list = await listSessions();
    expect(list).toHaveLength(2);
    expect(list[0].title).toBe('newer'); // newest first
    expect(list[1].title).toBe('older');
  });

  it('listSessions includes metadata counts', async () => {
    const session = makeSession({
      title: 'With metadata',
      metadata: {
        totalPushes: 47,
        totalNavMarkers: 3,
        ecommerceEvents: 5,
        consentViolations: 2,
        validationErrors: 1,
        duration: 184000,
      },
    });
    await saveSession(session);
    const list = await listSessions();
    expect(list[0]).toMatchObject({
      totalPushes: 47,
      validationErrors: 1,
      consentViolations: 2,
    });
  });

  it('deletes a session by id', async () => {
    const session = makeSession();
    await saveSession(session);
    expect(await getSession(session.id)).not.toBeNull();
    await deleteSession(session.id);
    expect(await getSession(session.id)).toBeNull();
  });

  it('deleteSession on unknown id does not throw', async () => {
    // Should not throw — best-effort delete
    await expect(deleteSession('nonexistent')).resolves.toBeUndefined();
  });

  it('deleteAllSessions removes all', async () => {
    await saveSession(makeSession({ title: 'a' }));
    await saveSession(makeSession({ title: 'b' }));
    await saveSession(makeSession({ title: 'c' }));
    expect((await listSessions()).length).toBe(3);
    await deleteAllSessions();
    expect((await listSessions()).length).toBe(0);
  });

  it('saveSession throws on schema version mismatch', async () => {
    const session = makeSession({ schemaVersion: 999 as never });
    await expect(saveSession(session)).rejects.toThrow(/Schema version mismatch/);
  });

  it('getSession returns null on schema mismatch in stored data', async () => {
    const session = makeSession();
    await saveSession(session);
    // Manually corrupt the stored version via direct put
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('tagdragon_sessions');
      req.onsuccess = (): void => resolve(req.result);
      req.onerror = (): void => reject(req.error);
    });
    const tx = db.transaction('sessions', 'readwrite');
    const store = tx.objectStore('sessions');
    const corrupted = { ...session, schemaVersion: 999 };
    await new Promise<void>((resolve, reject) => {
      const req = store.put(corrupted);
      req.onsuccess = (): void => resolve();
      req.onerror = (): void => reject(req.error);
    });
    const loaded = await getSession(session.id);
    expect(loaded).toBeNull();
  });

  it('updateSessionMeta patches title without rewriting entries', async () => {
    const originalEntries = [
      { id: 1, source: 'gtm', sourceLabel: 'GTM', pushIndex: 0, timestamp: 't', data: {} },
    ];
    const session = makeSession({ entries: originalEntries as never, title: 'old' });
    await saveSession(session);
    await updateSessionMeta(session.id, { title: 'new' });
    const loaded = await getSession(session.id);
    expect(loaded!.title).toBe('new');
    expect(loaded!.entries).toHaveLength(1);
  });
});
