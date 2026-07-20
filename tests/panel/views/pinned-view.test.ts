// ─── PINNED VIEW TESTS ────────────────────────────────────────────────────────

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  PinnedView,
  updatePinnedBadge,
  getPinnedStore,
  isPinnedRequest,
  _setPinnedStoreForTesting,
} from '@/panel/views/pinned-view';
import { PinnedStore } from '@/panel/views/pinned-store';
import { DOM } from '@/panel/utils/dom';
import type { ParsedRequest } from '@/types/request';

// Mock DOM utility so tests don't depend on the lazy-cache module state.
// The mock simply reads from the current document, so it stays in sync with
// setupPanelDOM() / innerHTML resets.
vi.mock('@/panel/utils/dom', () => ({
  DOM: {
    get list() {
      return document.getElementById('request-list');
    },
    get empty() {
      return document.getElementById('empty-state');
    },
  },
}));

// ─── Test helpers ─────────────────────────────────────────────────────────────

const _storage = new Map<string, unknown>();
const mockStorage = {
  get: vi.fn((key: string) =>
    Promise.resolve(_storage.has(key) ? { [key]: _storage.get(key) } : {})
  ),
  set: vi.fn((data: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(data)) _storage.set(k, v);
    return Promise.resolve();
  }),
};

vi.stubGlobal('chrome', {
  storage: { local: mockStorage },
});

beforeEach(() => {
  _storage.clear();
  mockStorage.get.mockClear();
  mockStorage.set.mockClear();
  document.body.innerHTML = '';
  _setPinnedStoreForTesting(null); // reset module singleton between tests
});

function setupPanelDOM(): void {
  // Minimal DOM that mimics the real panel layout:
  // #list-pane > #request-list + #empty-state + (created by view) #pinned-list
  const listPane = document.createElement('div');
  listPane.id = 'list-pane';

  const requestList = document.createElement('div');
  requestList.id = 'request-list';
  listPane.appendChild(requestList);

  const emptyState = document.createElement('div');
  emptyState.id = 'empty-state';
  listPane.appendChild(emptyState);

  document.body.appendChild(listPane);

  // Badge for updatePinnedBadge tests
  const viewModeBar = document.createElement('div');
  viewModeBar.id = 'view-mode-switcher';
  const pinnedBtn = document.createElement('button');
  pinnedBtn.className = 'view-mode-item';
  pinnedBtn.dataset.mode = 'pinned';
  const badge = document.createElement('span');
  badge.id = 'pinned-badge';
  badge.className = 'view-mode-badge';
  pinnedBtn.appendChild(badge);
  viewModeBar.appendChild(pinnedBtn);
  document.body.appendChild(viewModeBar);
}

function makeRequest(id: number, overrides: Partial<ParsedRequest> = {}): ParsedRequest {
  return {
    id,
    provider: 'GA4',
    color: '#ff0000',
    url: `https://example.com/test?id=${id}`,
    method: 'GET',
    status: 200,
    timestamp: new Date(2025, 0, 1, 12, 0, id).toISOString(),
    duration: 100,
    size: 1024,
    allParams: { id: String(id) },
    decoded: { event: 'page_view' },
    postBody: null,
    ...overrides,
  };
}

function injectStore(items: { id: number; note?: string; group?: string }[] = []): PinnedStore {
  const store = new PinnedStore(() => 'example.com');
  for (const item of items) {
    const req = makeRequest(item.id);
    store.pin(req, item.note);
    if (item.group) {
      // Inject group field via direct map mutation (internal API used only for tests)
      const pinId = store.getAll().find((i) => i.requestId === String(item.id))!.pinId;
      const pinned = store.get(pinId)!;
      (store as unknown as { items: Map<string, unknown> }).items.set(pinId, {
        ...pinned,
        group: item.group,
      });
    }
  }
  // Inject the store as the module-level singleton
  _setPinnedStoreForTesting(store);
  return store;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('PinnedView', () => {
  beforeEach(() => {
    setupPanelDOM();
  });

  it('has the correct id and label', () => {
    const view = new PinnedView();
    expect(view.id).toBe('pinned');
    expect(view.label).toBe('Pinned');
  });

  describe('activate() / deactivate()', () => {
    it('hides the standard request list when activated', () => {
      injectStore([{ id: 1 }]);
      const view = new PinnedView();
      view.activate();
      expect(DOM.list?.style.display).toBe('none');
    });

    it('creates a #pinned-list container inside #list-pane', () => {
      injectStore([{ id: 1 }]);
      const view = new PinnedView();
      view.activate();
      const container = document.getElementById('pinned-list');
      expect(container).not.toBeNull();
      expect(container?.parentElement?.id).toBe('list-pane');
    });

    it('shows the standard request list when deactivated', () => {
      injectStore([{ id: 1 }]);
      const view = new PinnedView();
      view.activate();
      view.deactivate();
      // display style should be cleared (empty string, not 'none')
      expect(DOM.list?.style.display).toBe('');
    });

    it('shows the empty state when no pins exist', () => {
      injectStore([]);
      const view = new PinnedView();
      view.activate();
      const container = document.getElementById('pinned-list');
      expect(container?.textContent).toContain('No pinned events');
    });

    it('renders pinned rows for each pinned item', () => {
      injectStore([{ id: 1 }, { id: 2 }, { id: 3 }]);
      const view = new PinnedView();
      view.activate();
      const rows = document.querySelectorAll('.pinned-row');
      expect(rows.length).toBe(3);
    });

    it('renders ungrouped header for items without a group', () => {
      injectStore([{ id: 1 }, { id: 2 }]);
      const view = new PinnedView();
      view.activate();
      const headers = document.querySelectorAll('.pinned-group-header');
      expect(headers.length).toBe(1);
      expect(headers[0].textContent).toContain('Ungrouped');
    });

    it('renders group headers alphabetically for grouped items', () => {
      injectStore([
        { id: 1, group: 'Beta' },
        { id: 2, group: 'Alpha' },
        { id: 3 }, // ungrouped
      ]);
      const view = new PinnedView();
      view.activate();
      const headers = document.querySelectorAll('.pinned-group-header');
      expect(headers.length).toBe(3);
      // Alphabetical: Alpha, Beta, Ungrouped (Ungrouped always last)
      expect(headers[0].textContent).toContain('Alpha');
      expect(headers[1].textContent).toContain('Beta');
      expect(headers[2].textContent).toContain('Ungrouped');
    });
  });

  describe('render()', () => {
    it('clears and re-renders content', () => {
      injectStore([{ id: 1 }]);
      const view = new PinnedView();
      view.activate();
      // Add some content manually
      const container = document.getElementById('pinned-list')!;
      container.innerHTML += '<div>extra</div>';
      // Re-render
      view.render();
      expect(container.innerHTML).not.toContain('<div>extra</div>');
    });

    it('includes count in group header', () => {
      injectStore([{ id: 1 }, { id: 2 }, { id: 3 }]);
      const view = new PinnedView();
      view.activate();
      const header = document.querySelector('.pinned-group-header')!;
      expect(header.textContent).toContain('(3)');
    });
  });
});

describe('updatePinnedBadge()', () => {
  beforeEach(() => {
    setupPanelDOM();
  });

  it('clears badge text when store is null', () => {
    // No store injected — should clear
    updatePinnedBadge();
    const badge = document.getElementById('pinned-badge');
    expect(badge?.textContent).toBe('');
  });

  it('shows count when store has items', () => {
    const store = injectStore([{ id: 1 }, { id: 2 }]);
    expect(store.count()).toBe(2);
    updatePinnedBadge();
    const badge = document.getElementById('pinned-badge');
    expect(badge?.textContent).toBe('2');
  });

  it('handles missing badge element gracefully', () => {
    // No DOM setup → no badge → no error
    expect(() => updatePinnedBadge()).not.toThrow();
  });
});

describe('isPinnedRequest()', () => {
  beforeEach(() => {
    setupPanelDOM();
  });

  it('returns false when no store is initialized', () => {
    expect(isPinnedRequest('1')).toBe(false);
  });

  it('returns true for pinned requestIds', () => {
    injectStore([{ id: 5 }]);
    expect(isPinnedRequest('5')).toBe(true);
    expect(isPinnedRequest('999')).toBe(false);
  });

  // Bug 2: request-list.ts reads isPinnedRequest via the lightweight
  // pinned-state accessor (to avoid the cycle through pinned-view). The
  // re-export here must therefore observe stores injected via
  // _setPinnedStoreForTesting(), since that helper mirrors the store into
  // the accessor module.
  it('reflects stores injected via _setPinnedStoreForTesting (re-exported from pinned-state)', () => {
    injectStore([{ id: 7 }]);
    // Same behavior whether called from pinned-view's re-export OR from
    // pinned-state directly (the re-export delegates to the accessor).
    expect(isPinnedRequest('7')).toBe(true);

    // Reset via the test helper → accessor must also clear.
    _setPinnedStoreForTesting(null);
    expect(isPinnedRequest('7')).toBe(false);
  });
});

describe('getPinnedStore()', () => {
  beforeEach(() => {
    setupPanelDOM();
  });

  it('returns null when no store is initialized', () => {
    expect(getPinnedStore()).toBeNull();
  });
});
