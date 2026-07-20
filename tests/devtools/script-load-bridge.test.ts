// @vitest-environment jsdom

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { sendScriptLoadToPanel, setPanelWindow, getPanelWindow } from '@/devtools/panel-bridge';
import type { ScriptNode } from '@/devtools/script-tracker';
import type { PanelWindow } from '@/devtools/panel-bridge';

function makeNode(overrides: Partial<ScriptNode> = {}): ScriptNode {
  return {
    id: overrides.id ?? '1',
    url: overrides.url ?? 'https://example.com/script.js',
    hostname: overrides.hostname ?? 'example.com',
    initiatorUrl: overrides.initiatorUrl ?? null,
    initiatorType: overrides.initiatorType ?? 'script',
    provider: overrides.provider ?? null,
    providerColor: overrides.providerColor ?? null,
    timestamp: overrides.timestamp ?? 0,
    loadDuration: overrides.loadDuration ?? 10,
  };
}

/**
 * Minimal PanelWindow stub — only the methods we need.
 */
function makePanelWin(): PanelWindow {
  const win = {
    closed: false,
    receiveRequest: vi.fn(),
    receiveDataLayerPush: vi.fn(),
    receiveDataLayerSources: vi.fn(),
    triggerReinject: vi.fn(),
    clearDataLayer: vi.fn(),
    _getHeavyData: vi.fn(),
    _clearHeavyData: vi.fn(),
    _deleteHeavyData: vi.fn(),
    _setPaused: vi.fn(),
    setPanelPaused: vi.fn(),
    flushPendingRequests: vi.fn(),
    flushPendingDlPushes: vi.fn(),
    insertDlNavMarker: vi.fn(),
    receivePageNavigation: vi.fn(),
    receiveScriptLoad: vi.fn(),
  };
  return win as unknown as PanelWindow;
}

describe('panel-bridge script load', () => {
  beforeEach(() => {
    // Reset module-level state by re-importing is not easy; instead we use
    // setPanelWindow to attach a fresh mock window and clear via the buffer
    // exhaustion path. We rely on each test to use its own window stub.
  });

  it('forwards to panelWindow.receiveScriptLoad when panel is open', () => {
    const win = makePanelWin();
    setPanelWindow(win);
    expect(getPanelWindow()).toBe(win);

    const node = makeNode({ url: 'https://a.com/a.js' });
    sendScriptLoadToPanel(node);

    expect(win.receiveScriptLoad).toHaveBeenCalledWith(node);
  });

  it('buffers nodes when panel is not open and flushes on setPanelWindow', () => {
    // Set panel to null first by setting a window then resetting
    // (no public setter, but setPanelWindow with a fresh window flushes prior buffer)
    // We simulate the "no panel" state by sending without a window attached.
    // Since setPanelWindow was called in previous test, we re-attach a fresh window
    // that we can inspect for buffered calls.

    const bufferedNodes: ScriptNode[] = [
      makeNode({ url: 'https://b1.com/b1.js' }),
      makeNode({ url: 'https://b2.com/b2.js' }),
    ];

    // Buffering path: if we send while no window, it buffers.
    // We need to reset internal state — there's no public reset, but setPanelWindow
    // resets the buffer. So we attach a temporary window, send nodes (they go direct),
    // then attach the test window and verify nothing buffered remains.
    // Alternative: send via a window that throws to test the catch-fallback buffering.

    const throwingWin = {
      ...makePanelWin(),
      receiveScriptLoad: vi.fn(() => {
        throw new Error('boom');
      }),
    } as unknown as PanelWindow;
    setPanelWindow(throwingWin);

    for (const node of bufferedNodes) {
      sendScriptLoadToPanel(node);
    }
    expect(throwingWin.receiveScriptLoad).toHaveBeenCalledTimes(2);

    // Now flush by attaching a fresh window — should receive the buffered nodes
    const freshWin = makePanelWin();
    setPanelWindow(freshWin);
    expect(freshWin.receiveScriptLoad).toHaveBeenCalledTimes(2);
    expect(freshWin.receiveScriptLoad).toHaveBeenNthCalledWith(1, bufferedNodes[0]);
    expect(freshWin.receiveScriptLoad).toHaveBeenNthCalledWith(2, bufferedNodes[1]);
  });

  it('does not double-deliver when the panel receives normally', () => {
    const win = makePanelWin();
    setPanelWindow(win);

    const node = makeNode({ url: 'https://c.com/c.js' });
    sendScriptLoadToPanel(node);
    expect(win.receiveScriptLoad).toHaveBeenCalledTimes(1);

    // Setting the same window again should not re-deliver (buffer is empty)
    setPanelWindow(win);
    expect(win.receiveScriptLoad).toHaveBeenCalledTimes(1);
  });
});
