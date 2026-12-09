// @vitest-environment jsdom
// ─── VIEW MODE LIFECYCLE ────────────────────────────────────────────────────────
// Integration tests for the cross-cutting fixes in
// docs/specs/view-mode-lifecycle/PLAN-2026-08-16.md:
//
//   Phase 1 — BUG #2: Grouped view live updates (notifyRequestAdded wiring)
//   Phase 2 — BUG #1: Stream view divider re-sync on re-entry
//
// We test the wiring (manager → hook, StreamView → window.resyncPageDividers)
// rather than the full receiveRequest → DOM.render integration, because
// that's covered by manual Chrome DevTools verification in the plan.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { ParsedRequest } from '@/types/request';

function makeRequest(id: number): ParsedRequest {
  return {
    id,
    provider: 'GA4',
    color: '#ff0000',
    url: `https://www.google-analytics.com/g/collect?id=${id}`,
    method: 'POST',
    status: 200,
    timestamp: '2026-08-16T10:00:00.000Z',
    duration: 150,
    size: 1024,
    allParams: {},
    decoded: {},
    postBody: null,
  };
}

describe('View Mode Lifecycle', () => {
  beforeEach(() => {
    // Minimal DOM setup for both tests
    document.body.innerHTML = `
      <div id="list-pane">
        <div id="request-list"></div>
        <div id="empty-state"></div>
      </div>
    `;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── BUG #2 wiring: ViewModeManager.notifyRequestAdded → active mode hook ──

  it('ViewModeManager.notifyRequestAdded calls the active view mode onRequestAdded hook', async () => {
    // The plan's goal: prove that when receiveRequest() calls
    // getViewModeManager()?.notifyRequestAdded(data), the routing reaches
    // GroupedView.onRequestAdded (which implements the hook and updates
    // its DOM incrementally). We test the routing layer directly.
    const { ViewModeManager } = await import('@/panel/views/view-mode-manager');

    const manager = new ViewModeManager();
    const onRequestAdded = vi.fn();
    manager.register({
      id: 'test',
      label: 'Test',
      activate: vi.fn(),
      deactivate: vi.fn(),
      onRequestAdded,
    });
    manager.switchTo('test');

    const request = makeRequest(1);
    manager.notifyRequestAdded(request);

    expect(onRequestAdded).toHaveBeenCalledOnce();
    expect(onRequestAdded).toHaveBeenCalledWith(request);
  });

  it('ViewModeManager.notifyRequestAdded is a no-op when the active mode has no onRequestAdded hook', async () => {
    // StreamView, PinnedView, and any custom view without onRequestAdded
    // should not throw. This is the existing production behavior — we
    // verify the routing respects the optional hook signature.
    const { ViewModeManager } = await import('@/panel/views/view-mode-manager');

    const manager = new ViewModeManager();
    manager.register({
      id: 'streamlike',
      label: 'Stream-like (no onRequestAdded)',
      activate: vi.fn(),
      deactivate: vi.fn(),
      // NOTE: no onRequestAdded — must not throw
    });
    manager.switchTo('streamlike');

    expect(() => manager.notifyRequestAdded(makeRequest(2))).not.toThrow();
  });

  // ── BUG #1 wiring: StreamView.activate → window.resyncPageDividers ──

  it('StreamView.activate() calls window.resyncPageDividers', async () => {
    // Spy on the window-resyncPageDividers function that network-controller
    // registers at init. We assign a fresh mock before importing StreamView
    // so the call resolves to our spy (window is the actual global in
    // jsdom — there's no separate "chrome" object for this API).
    const spy = vi.fn();
    window.resyncPageDividers = spy;

    // Dynamic import so the spy is in place before StreamView's module
    // reads window.resyncPageDividers (it doesn't, but defensive — also
    // ensures module cache is fresh).
    const { StreamView } = await import('@/panel/views/stream-view');
    const view = new StreamView();
    view.activate();

    expect(spy).toHaveBeenCalledOnce();
  });

  it('StreamView.activate() does not throw when window.resyncPageDividers is not registered', async () => {
    // Defensive: an old build without the resync fix should not crash
    // StreamView.activate(). Restore undefined to simulate that state.
    // @ts-expect-error — deliberately undefined for this test
    delete window.resyncPageDividers;

    const { StreamView } = await import('@/panel/views/stream-view');
    const view = new StreamView();
    expect(() => view.activate()).not.toThrow();
  });
});
