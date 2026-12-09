import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock session-store (in-memory fake)
const _store = new Map<string, unknown>();
vi.mock('@/panel/session/session-store', async () => {
  const real = await vi.importActual<typeof import('@/panel/session/session-store')>(
    '@/panel/session/session-store'
  );
  return {
    ...real,
    saveSession: vi.fn(async (session: import('@/types/session').DataLayerSession) => {
      _store.set(session.id, structuredClone(session));
    }),
    getSession: vi.fn(
      async (id: string) =>
        (_store.get(id) ?? null) as Promise<import('@/types/session').DataLayerSession | null>
    ),
    listSessions: vi.fn(async () => {
      return Array.from(_store.values()).map((s: any) => ({
        id: s.id,
        title: s.title,
        createdAt: s.createdAt,
        url: s.url,
        totalPushes: s.metadata.totalPushes,
        validationErrors: s.metadata.validationErrors,
        consentViolations: s.metadata.consentViolations,
      }));
    }),
    deleteSession: vi.fn(async (id: string) => {
      _store.delete(id);
    }),
  };
});

import {
  initSessionUi,
  isSessionModalOpen,
  openSessionModal,
  closeSessionModal,
  _resetSessionUiForTests,
} from '@/panel/session/session-ui';
import { _resetDomCachesForTests } from '@/panel/utils/dom';
import { setupPanelFixture } from '../helpers/panel-fixture';

beforeEach(() => {
  _store.clear();
  setupPanelFixture();
  // The fixture doesn't include session modal — add it manually
  const modal = document.createElement('div');
  modal.id = 'session-modal';
  modal.hidden = true;
  modal.innerHTML = `
    <div class="session-modal-content">
      <div class="session-modal-header">
        <span class="session-modal-title">Saved Sessions</span>
        <button id="btn-session-close" data-tooltip="Close (Esc)" aria-label="Close">
          <i data-lucide="x"></i>
        </button>
      </div>
      <div id="session-list" class="session-list"></div>
      <div class="session-modal-footer">
        <span id="session-storage-info" class="session-storage-info"></span>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  _resetDomCachesForTests();
  _resetSessionUiForTests();
  initSessionUi();
  // Reset confirmation state across tests
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

describe('session-ui', () => {
  it('initializes and registers with popover manager', () => {
    // After initSessionUi(), the popover manager has 'session' registered
    // (verified by closeAllPopovers closing it — see last test).
    expect(typeof initSessionUi).toBe('function');
  });

  it('modal lifecycle: open → close → state reflects', () => {
    expect(isSessionModalOpen()).toBe(false);
    openSessionModal();
    expect(isSessionModalOpen()).toBe(true);
    closeSessionModal();
    expect(isSessionModalOpen()).toBe(false);
  });

  it('clicking close button closes modal', () => {
    openSessionModal();
    expect(isSessionModalOpen()).toBe(true);
    const closeBtn = document.getElementById('btn-session-close');
    expect(closeBtn).not.toBeNull();
    closeBtn?.click();
    expect(isSessionModalOpen()).toBe(false);
  });

  it('empty state shows "No saved sessions yet" when list is empty', async () => {
    openSessionModal();
    // Wait for render
    await new Promise((r) => setTimeout(r, 10));
    const list = document.getElementById('session-list');
    expect(list?.textContent).toContain('No saved sessions yet');
  });

  it('renders session rows when sessions exist', async () => {
    const { saveSession, listSessions } = await import('@/panel/session/session-store');
    const session = {
      schemaVersion: 1 as const,
      id: 'row-test',
      createdAt: '2025-07-28T14:32:00.000Z',
      url: 'https://shop.example.com',
      title: 'shop.example.com — 2025-07-28',
      sources: ['gtm'],
      sourceLabels: { gtm: 'GTM' },
      entries: [],
      consentTimeline: [],
      validationResults: {},
      correlations: [],
      tags: [],
      metadata: {
        totalPushes: 47,
        totalNavMarkers: 0,
        ecommerceEvents: 0,
        consentViolations: 0,
        validationErrors: 2,
        duration: 184000,
      },
    };
    await saveSession(session);
    openSessionModal();
    await new Promise((r) => setTimeout(r, 10));
    const list = document.getElementById('session-list');
    const rows = list?.querySelectorAll('.session-row');
    expect(rows?.length).toBe(1);
    expect(list?.textContent).toContain('shop.example.com — 2025-07-28');
    expect(list?.textContent).toContain('47 pushes');
    expect(list?.textContent).toContain('❌ 2 errors');
  });

  it('updates storage info text with session count', async () => {
    const { saveSession } = await import('@/panel/session/session-store');
    await saveSession({
      schemaVersion: 1,
      id: 'a',
      createdAt: new Date().toISOString(),
      url: 'https://example.com',
      title: 'A',
      sources: [],
      sourceLabels: {},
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
    });
    openSessionModal();
    await new Promise((r) => setTimeout(r, 10));
    const info = document.getElementById('session-storage-info');
    expect(info?.textContent).toContain('1 session saved');
  });

  it('closeAllPopovers() closes the session modal (popover manager integration)', async () => {
    const { closeAllPopovers } = await import('@/panel/utils/popover-manager');
    openSessionModal();
    expect(isSessionModalOpen()).toBe(true);
    closeAllPopovers();
    expect(isSessionModalOpen()).toBe(false);
  });
});
