// @vitest-environment jsdom
// ─── GROUPED VIEW DOM TESTS ────────────────────────────────────────────────────
// Integration smoke tests for GroupedView — verify the view renders into
// #list-pane and exposes the expected toolbar/groups DOM structure.

import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { ParsedRequest } from '@/types/request';

// ─── MOCK STATE ───────────────────────────────────────────────────────────────

const mockState = vi.hoisted(() => {
  const allRequests: ParsedRequest[] = [];
  let filteredIds: Set<string> = new Set();
  const hiddenProviders = new Set<string>();
  return {
    allRequests,
    get filteredIds() {
      return filteredIds;
    },
    set filteredIds(v: Set<string>) {
      filteredIds = v;
    },
    hiddenProviders,
    reset() {
      allRequests.length = 0;
      filteredIds = new Set();
      hiddenProviders.clear();
    },
  };
});

vi.mock('@/panel/state', () => ({
  getAllRequests: () => mockState.allRequests,
  getFilteredIds: () => mockState.filteredIds,
  getHiddenProviders: () => mockState.hiddenProviders,
  getRequestMap: () => new Map(mockState.allRequests.map((r) => [String(r.id), r])),
  getConfig: () => ({ timestampFormat: 'absolute' as const }),
}));

// ─── HELPERS ──────────────────────────────────────────────────────────────────

function makeRequest(overrides: Partial<ParsedRequest> = {}): ParsedRequest {
  return {
    id: overrides.id ?? Math.floor(Math.random() * 1_000_000),
    provider: 'GA4',
    color: '#e37400',
    url: 'https://example.com/x',
    method: 'GET',
    status: 200,
    timestamp: new Date().toISOString(),
    duration: 100,
    size: 100,
    allParams: {},
    decoded: {},
    postBody: null,
    ...overrides,
  };
}

function setupListPane(): void {
  document.body.innerHTML = `
    <div id="list-pane">
      <div id="request-list">
        <div id="empty-state"></div>
      </div>
    </div>
  `;
}

beforeEach(() => {
  mockState.reset();
  setupListPane();
});

// ─── DYNAMIC IMPORT (after mocks) ─────────────────────────────────────────────

async function loadGroupedView(): Promise<{
  GroupedView: new () => {
    id: string;
    label: string;
    activate(): void;
    deactivate(): void;
    onRequestAdded?(req: ParsedRequest): void;
    onFilterChange?(): void;
    onClear?(): void;
  };
  initGroupedView: () => void;
}> {
  vi.resetModules();
  const mod = await import('@/panel/views/grouped-view');
  return mod as never;
}

// ─── TESTS ────────────────────────────────────────────────────────────────────

describe('GroupedView', () => {
  it('exports GroupedView with correct id and label', async () => {
    const { GroupedView } = await loadGroupedView();
    const view = new GroupedView();
    expect(view.id).toBe('grouped');
    expect(view.label).toBe('Grouped');
  });

  it('activate() creates a #grouped-list-container inside #list-pane', async () => {
    const { GroupedView } = await loadGroupedView();
    const view = new GroupedView();
    view.activate();

    const container = document.getElementById('grouped-list-container');
    expect(container).not.toBeNull();
    expect(container?.classList.contains('grouped-list')).toBe(true);
    expect(container?.parentElement?.id).toBe('list-pane');
  });

  it('activate() hides the stream-view #request-list and #empty-state', async () => {
    const { GroupedView } = await loadGroupedView();
    const view = new GroupedView();
    view.activate();

    expect(document.getElementById('request-list')?.style.display).toBe('none');
    expect(document.getElementById('empty-state')?.style.display).toBe('none');
  });

  it('deactivate() restores the stream-view list display', async () => {
    const { GroupedView } = await loadGroupedView();
    const view = new GroupedView();
    view.activate();
    view.deactivate();

    expect(document.getElementById('request-list')?.style.display).toBe('');
    expect(document.getElementById('grouped-list-container')?.style.display).toBe('none');
  });

  it('renders a toolbar with pivot select and expand/collapse buttons', async () => {
    const { GroupedView } = await loadGroupedView();
    mockState.allRequests.push(makeRequest({ provider: 'GA4' }));
    mockState.filteredIds = new Set(mockState.allRequests.map((r) => String(r.id)));

    const view = new GroupedView();
    view.activate();

    const toolbar = document.getElementById('grouped-toolbar');
    expect(toolbar).not.toBeNull();
    expect(toolbar?.querySelector('select.grouped-pivot-select')).not.toBeNull();
    expect(toolbar?.querySelector('button.grouped-expand-all')).not.toBeNull();
    expect(toolbar?.querySelector('button.grouped-collapse-all')).not.toBeNull();
    expect(toolbar?.querySelector('.grouped-count')).not.toBeNull();

    // 8 pivot options
    const opts = toolbar?.querySelectorAll('select option');
    expect(opts?.length).toBe(8);
  });

  it('renders one .group-wrap per provider with count badges', async () => {
    const { GroupedView } = await loadGroupedView();
    mockState.allRequests.push(
      makeRequest({ provider: 'GA4' }),
      makeRequest({ provider: 'GA4' }),
      makeRequest({ provider: 'Meta Pixel' })
    );
    mockState.filteredIds = new Set(mockState.allRequests.map((r) => String(r.id)));

    const view = new GroupedView();
    view.activate();

    const groups = document.querySelectorAll('.group-wrap');
    expect(groups.length).toBe(2);

    const headers = document.querySelectorAll('.group-header');
    // Sorted by count desc → GA4 first (2 requests)
    expect(headers[0].querySelector('.group-label')?.textContent).toBe('GA4');
    expect(headers[0].querySelector('.group-count-badge')?.textContent).toBe('2');
    expect(headers[1].querySelector('.group-label')?.textContent).toBe('Meta Pixel');
    expect(headers[1].querySelector('.group-count-badge')?.textContent).toBe('1');
  });

  it('creates row elements inside .group-children (not in #request-list)', async () => {
    const { GroupedView } = await loadGroupedView();
    mockState.allRequests.push(makeRequest({ provider: 'GA4' }));
    mockState.filteredIds = new Set(mockState.allRequests.map((r) => String(r.id)));

    const view = new GroupedView();
    view.activate();

    const streamList = document.getElementById('request-list');
    expect(streamList?.querySelectorAll('.req-row').length).toBe(0);

    const groupedChildren = document.querySelectorAll('.group-children .req-row');
    expect(groupedChildren.length).toBe(1);
  });

  it('header click toggles .collapsed class', async () => {
    const { GroupedView } = await loadGroupedView();
    mockState.allRequests.push(makeRequest({ provider: 'GA4' }));
    mockState.filteredIds = new Set(mockState.allRequests.map((r) => String(r.id)));

    const view = new GroupedView();
    view.activate();

    const header = document.querySelector<HTMLElement>('.group-header');
    expect(header).not.toBeNull();
    expect(header?.classList.contains('collapsed')).toBe(false);

    header?.click();
    expect(header?.classList.contains('collapsed')).toBe(true);

    header?.click();
    expect(header?.classList.contains('collapsed')).toBe(false);
  });

  it('changing pivot select re-renders and clears collapsed state', async () => {
    const { GroupedView } = await loadGroupedView();
    mockState.allRequests.push(
      makeRequest({ provider: 'GA4', _eventName: 'page_view' }),
      makeRequest({ provider: 'Meta Pixel', _eventName: 'click' })
    );
    mockState.filteredIds = new Set(mockState.allRequests.map((r) => String(r.id)));

    const view = new GroupedView();
    view.activate();

    // Collapse all
    const collapseBtn = document.querySelector<HTMLButtonElement>('.grouped-collapse-all');
    collapseBtn?.click();
    const headers = document.querySelectorAll<HTMLElement>('.group-header');
    expect(headers[0].classList.contains('collapsed')).toBe(true);

    // Switch pivot
    const select = document.querySelector<HTMLSelectElement>('select.grouped-pivot-select');
    expect(select).not.toBeNull();
    select!.value = 'eventName';
    select!.dispatchEvent(new Event('change'));

    // After change, no group should be collapsed
    const headersAfter = document.querySelectorAll<HTMLElement>('.group-header');
    headersAfter.forEach((h) => {
      expect(h.classList.contains('collapsed')).toBe(false);
    });

    // New labels reflect event names
    const labels = Array.from(headersAfter).map(
      (h) => h.querySelector('.group-label')?.textContent
    );
    expect(labels).toContain('page_view');
    expect(labels).toContain('click');
  });

  it('shows empty state when no requests match filter', async () => {
    const { GroupedView } = await loadGroupedView();
    // No requests, no filter
    mockState.filteredIds = new Set(); // empty filter → no requests

    const view = new GroupedView();
    view.activate();

    expect(document.querySelector('.grouped-empty')).not.toBeNull();
  });

  it('onClear() re-renders (handles clearing)', async () => {
    const { GroupedView } = await loadGroupedView();
    mockState.allRequests.push(makeRequest({ provider: 'GA4' }));
    mockState.filteredIds = new Set(mockState.allRequests.map((r) => String(r.id)));

    const view = new GroupedView();
    view.activate();
    expect(document.querySelectorAll('.group-wrap').length).toBe(1);

    // Simulate clear
    mockState.allRequests.length = 0;
    mockState.filteredIds = new Set();
    view.onClear?.();

    expect(document.querySelectorAll('.group-wrap').length).toBe(0);
    expect(document.querySelector('.grouped-empty')).not.toBeNull();
  });
});

describe('initGroupedView', () => {
  it('is callable and does not throw', async () => {
    const { initGroupedView } = await loadGroupedView();
    expect(() => initGroupedView()).not.toThrow();
  });
});
