/**
 * ═══════════════════════════════════════════════════════════════════════════
 * EXT_REQUEST RELAY — BUG-7: targeted port delivery (no broadcast)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * When an extension request arrives via chrome.webRequest, the background
 * service worker must deliver it only to the DevTools panel inspecting
 * the originating tab — not to every open DevTools window. Falls back to
 * chrome.runtime.sendMessage only when tabId is -1 (extension-initiated,
 * no originating tab).
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

// ─── STUB GLOBAL CHROME BEFORE IMPORT ──────────────────────────────────────

interface WebRequestListener {
  (details: {
    tabId: number;
    url: string;
    method: string;
    initiator?: string;
    requestHeaders?: Array<{ name: string; value: string }>;
  }): void;
}

interface PortListener {
  (port: { name?: string; postMessage: ReturnType<typeof vi.fn> }): void;
}

const webRequestListeners: WebRequestListener[] = [];
const portListeners: PortListener[] = [];

interface FakePort {
  postMessage: ReturnType<typeof vi.fn>;
  name?: string;
}

interface FakeChrome {
  runtime: {
    id: string;
    sendMessage: ReturnType<typeof vi.fn>;
    onMessage: { addListener: ReturnType<typeof vi.fn> };
    onConnect: { addListener: (fn: PortListener) => void };
  };
  webRequest: {
    onBeforeSendHeaders: {
      addListener: (fn: WebRequestListener) => void;
    };
  };
  declarativeNetRequest: {
    updateDynamicRules: ReturnType<typeof vi.fn>;
    getDynamicRules: ReturnType<typeof vi.fn>;
  };
  storage: {
    local: { get: ReturnType<typeof vi.fn>; set: ReturnType<typeof vi.fn> };
  };
  cookies: {
    getAll: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
  };
  tabs: {
    sendMessage: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    onActivated: { addListener: ReturnType<typeof vi.fn> };
    onUpdated: { addListener: ReturnType<typeof vi.fn> };
    onRemoved: { addListener: ReturnType<typeof vi.fn> };
  };
  scripting: { executeScript: ReturnType<typeof vi.fn> };
  action: {
    setBadgeBackgroundColor: ReturnType<typeof vi.fn>;
    setBadgeText: ReturnType<typeof vi.fn>;
    setTitle: ReturnType<typeof vi.fn>;
  };
}

const sendMessageMock = vi.fn().mockResolvedValue(undefined);

const fakeChrome: FakeChrome = {
  runtime: {
    id: 'self-extension-id',
    sendMessage: sendMessageMock,
    onMessage: { addListener: vi.fn() },
    onConnect: {
      addListener: (fn) => {
        portListeners.push(fn);
      },
    },
  },
  webRequest: {
    onBeforeSendHeaders: {
      addListener: (fn) => {
        webRequestListeners.push(fn);
      },
    },
  },
  declarativeNetRequest: {
    updateDynamicRules: vi.fn().mockResolvedValue(undefined),
    getDynamicRules: vi.fn().mockResolvedValue([]),
  },
  storage: {
    local: { get: vi.fn().mockResolvedValue({}), set: vi.fn().mockResolvedValue(undefined) },
  },
  cookies: {
    getAll: vi.fn().mockResolvedValue([]),
    remove: vi.fn().mockResolvedValue(undefined),
  },
  tabs: {
    sendMessage: vi.fn().mockResolvedValue(undefined),
    get: vi.fn(),
    onActivated: { addListener: vi.fn() },
    onUpdated: { addListener: vi.fn() },
    onRemoved: { addListener: vi.fn() },
  },
  scripting: { executeScript: vi.fn().mockResolvedValue(undefined) },
  action: {
    setBadgeBackgroundColor: vi.fn(),
    setBadgeText: vi.fn(),
    setTitle: vi.fn(),
  },
};

vi.stubGlobal('chrome', fakeChrome);

// ─── HELPERS ────────────────────────────────────────────────────────────────

/** Register a fake DevTools port for a given tabId — what the background does
 *  on `chrome.runtime.onConnect` in the production code. We invoke the
 *  registered port listener so production's `devToolsPorts.set(tabId, port)`
 *  runs. */
function registerPort(tabId: number): FakePort {
  const port: FakePort = {
    postMessage: vi.fn(),
    name: `devtools_${tabId}`,
    onDisconnect: { addListener: vi.fn() },
  } as FakePort & { onDisconnect: { addListener: ReturnType<typeof vi.fn> } };
  // Trigger every registered port listener so devToolsPorts gets populated.
  for (const listener of portListeners) {
    listener(port as unknown as { name?: string; postMessage: ReturnType<typeof vi.fn> });
  }
  return port;
}

/** Trigger a fake extension request — what `chrome.webRequest.onBeforeSendHeaders`
 *  delivers to the listener. */
function triggerExtensionRequest(details: {
  tabId: number;
  url?: string;
  method?: string;
  initiator?: string;
}): void {
  const listener = webRequestListeners[0];
  if (!listener) throw new Error('No webRequest listener registered');
  listener({
    tabId: details.tabId,
    url: details.url ?? 'https://other-extension.com/api',
    method: details.method ?? 'GET',
    initiator: details.initiator ?? 'chrome-extension://other-extension-id',
    requestHeaders: [{ name: 'user-agent', value: 'jest' }],
  });
}

// ─── TESTS ──────────────────────────────────────────────────────────────────

describe('EXT_REQUEST relay targeting (BUG-7)', () => {
  beforeEach(async () => {
    webRequestListeners.length = 0;
    portListeners.length = 0;
    sendMessageMock.mockClear();
    // Import dynamically per test so the listener registration runs again.
    vi.resetModules();
    // Re-stub chrome after module reset (stubGlobal survives per describe,
    // but resetModules wipes module-level chrome references)
    vi.stubGlobal('chrome', fakeChrome);
    await import('@/background/index');
    // After import, the module registered one onBeforeSendHeaders listener
    // and one onConnect listener.
    expect(webRequestListeners.length).toBe(1);
    expect(portListeners.length).toBe(1);
  });

  it('posts to the port matching details.tabId', () => {
    const port5 = registerPort(5);

    triggerExtensionRequest({ tabId: 5 });

    expect(port5.postMessage).toHaveBeenCalledTimes(1);
    const msg = port5.postMessage.mock.calls[0][0] as { type: string; data: { url: string } };
    expect(msg.type).toBe('EXT_REQUEST');
    expect(msg.data.url).toBe('https://other-extension.com/api');
    expect(sendMessageMock).not.toHaveBeenCalled();
  });

  it('does NOT broadcast to other tabs when their ports are registered', () => {
    const port5 = registerPort(5);
    const port7 = registerPort(7);

    triggerExtensionRequest({ tabId: 5 });

    expect(port5.postMessage).toHaveBeenCalledTimes(1);
    expect(port7.postMessage).not.toHaveBeenCalled();
    expect(sendMessageMock).not.toHaveBeenCalled();
  });

  it('falls back to broadcast when tabId is -1 (extension-initiated)', () => {
    registerPort(5);

    triggerExtensionRequest({ tabId: -1 });

    expect(sendMessageMock).toHaveBeenCalledTimes(1);
    const msg = sendMessageMock.mock.calls[0][0] as { type: string };
    expect(msg.type).toBe('EXT_REQUEST');
  });

  it('drops the message when tabId > 0 but no port registered', () => {
    registerPort(5);
    sendMessageMock.mockClear();

    triggerExtensionRequest({ tabId: 99 });

    // No port for tabId 99, no broadcast — message is dropped
    expect(sendMessageMock).not.toHaveBeenCalled();
  });

  it('ignores requests initiated by our own extension', () => {
    const port5 = registerPort(5);
    sendMessageMock.mockClear();

    triggerExtensionRequest({
      tabId: 5,
      initiator: 'chrome-extension://self-extension-id',
    });

    // Our own request — never relayed
    expect(port5.postMessage).not.toHaveBeenCalled();
    expect(sendMessageMock).not.toHaveBeenCalled();
  });

  it('ignores requests without an extension initiator', () => {
    const port5 = registerPort(5);
    sendMessageMock.mockClear();

    // Listener won't fire for non-initiator or non-extension URLs.
    // The production code's `if` guard rejects them.
    triggerExtensionRequest({ tabId: 5, initiator: 'https://example.com' });

    expect(port5.postMessage).not.toHaveBeenCalled();
    expect(sendMessageMock).not.toHaveBeenCalled();
  });
});
