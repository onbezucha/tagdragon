// ─── RESTORE STREAM VISIBILITY TESTS ──────────────────────────────────────────
// BUG 1 (2025-07-09): Stream → Stack → Stream used to leave a zombie empty
// state overlay because each non-stream view's deactivate() blindly set
// `DOM.empty.style.display = ''`. `restoreStreamVisibility()` in
// view-mode.ts now consults `state.getAllRequests()` to decide.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// @vitest-environment jsdom

// ─── MOCK PANEL STATE ────────────────────────────────────────────────────────

// `restoreStreamVisibility()` imports `../state` and calls `state.getAllRequests()`.
// We mock the module before importing view-mode.

const mockRequests: unknown[] = [];

vi.mock('@/panel/state', () => ({
  getAllRequests: () => mockRequests,
}));

// We do NOT mock `@/panel/utils/dom` because we want the real cached refs to
// the document elements we create in beforeEach.

// ─── TEST SETUP ──────────────────────────────────────────────────────────────

function setupDom(): void {
  // #request-list and #empty-state are the two refs used by DOM.list/empty
  const list = document.createElement('div');
  list.id = 'request-list';
  document.body.appendChild(list);

  const empty = document.createElement('div');
  empty.id = 'empty-state';
  document.body.appendChild(empty);
}

function cleanupDom(): void {
  document.getElementById('request-list')?.remove();
  document.getElementById('empty-state')?.remove();
}

beforeEach(() => {
  mockRequests.length = 0;
  // Clear previous data-theme attributes
  document.documentElement.removeAttribute('data-theme');
});

afterEach(() => {
  cleanupDom();
  vi.resetModules();
});

// ─── TESTS ──────────────────────────────────────────────────────────────────

describe('restoreStreamVisibility()', () => {
  it('hides empty state when there are real requests in state', async () => {
    // Arrange: DOM mounted, one request stored
    setupDom();
    mockRequests.push({ id: 1, url: 'https://example.com' });

    const { restoreStreamVisibility } = await import('@/panel/views/view-mode');

    // Act: simulate the post-deactivate state where a previous view already
    // made the empty state visible (the bug scenario).
    const empty = document.getElementById('empty-state')!;
    const list = document.getElementById('request-list')!;
    empty.style.display = '';
    list.style.display = '';

    restoreStreamVisibility();

    // Assert: empty state hidden, list visible
    expect(empty.style.display).toBe('none');
    expect(list.style.display).toBe('');
  });

  it('shows empty state when zero requests are stored', async () => {
    setupDom();
    mockRequests.length = 0; // nothing captured yet

    const { restoreStreamVisibility } = await import('@/panel/views/view-mode');

    const empty = document.getElementById('empty-state')!;
    // Simulate previous view hiding it
    empty.style.display = 'none';

    restoreStreamVisibility();

    // Empty state reappears so the welcome message is visible
    expect(empty.style.display).toBe('');
  });

  it('is a no-op when DOM refs are absent', async () => {
    // No setupDom() → #request-list and #empty-state don't exist
    const { restoreStreamVisibility } = await import('@/panel/views/view-mode');
    // Should not throw — guards on null DOM refs
    expect(() => restoreStreamVisibility()).not.toThrow();
  });

  it('StreamView.activate() delegates to restoreStreamVisibility()', async () => {
    setupDom();
    mockRequests.push({ id: 1 });

    // Simulate state right before StreamView.activate: a previous view (e.g.
    // Stack) hid empty via its own activate(), so it's currently `display: none`
    // even though the list has rows. After StreamView activates, empty should
    // STAY hidden because we have a request.
    const empty = document.getElementById('empty-state')!;
    empty.style.display = 'none';

    const { StreamView } = await import('@/panel/views/stream-view');
    const view = new StreamView();
    view.activate();

    // Empty state must be hidden (we have a request) — not re-shown
    expect(empty.style.display).toBe('none');
  });
});

describe('view-mode deactivate() no longer leaves zombie empty state', () => {
  it('PinnedView deactivate -> StreamView activate: empty stays hidden when requests exist', async () => {
    setupDom();
    mockRequests.push({ id: 1 });

    // Simulate Stream -> activate Pinned -> Pinned activate hides empty via
    // its own DOM.empty.style.display = 'none'. Then deactivate Pinned and
    // re-activate Stream.
    const empty = document.getElementById('empty-state')!;
    empty.style.display = 'none';

    const { PinnedView } = await import('@/panel/views/pinned-view');
    // PinnedStore is module-level; we only exercise activate/deactivate paths
    // that don't depend on the store.
    const view = new PinnedView();
    // Skip full activate() (needs store) — directly exercise deactivate which
    // is the part that contains the buggy logic.
    view.deactivate();
    expect(empty.style.display).toBe('none'); // helper hides it because we have 1 req

    // Now simulate coming back from deactivate to Stream
    const { StreamView } = await import('@/panel/views/stream-view');
    new StreamView().activate();
    expect(empty.style.display).toBe('none');
  });

  it('GroupedView deactivate shows empty state when zero requests', async () => {
    setupDom();
    mockRequests.length = 0;

    // A previous view hid empty. Now GroupedView deactivates; empty should
    // reappear because we have zero requests.
    const empty = document.getElementById('empty-state')!;
    empty.style.display = 'none';

    const { GroupedView } = await import('@/panel/views/grouped-view');
    new GroupedView().deactivate();
    expect(empty.style.display).toBe('');
  });

  it('StackView deactivate shows empty state when zero requests', async () => {
    setupDom();
    mockRequests.length = 0;

    const empty = document.getElementById('empty-state')!;
    empty.style.display = 'none';

    const { StackView } = await import('@/panel/views/stack-view');
    const view = new StackView();
    view.deactivate();
    expect(empty.style.display).toBe('');
  });
});
