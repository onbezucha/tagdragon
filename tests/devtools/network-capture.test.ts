/**
 * ═══════════════════════════════════════════════════════════════════════════
 * NETWORK-CAPTURE TESTS — BUG-2: base64 response body decoding
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Chrome's chrome.devtools.network.Request.getContent() callback signature is
 * (content: string, encoding: string). The second parameter can be 'base64',
 * in which case `content` is the base64-encoded raw bytes of the response.
 * We must atob() it before storing so the panel shows readable text.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

// ─── HEAVY DATA STORE EXPOSED FOR ASSERTION ──────────────────────────────────

const capturedHeavy = vi.hoisted(() => {
  const store = new Map<
    number,
    {
      responseBody: string;
      requestHeaders: Record<string, string>;
      responseHeaders: Record<string, string>;
    }
  >();
  return {
    map: store,
    reset(): void {
      store.clear();
    },
    last():
      | {
          responseBody: string;
          requestHeaders: Record<string, string>;
          responseHeaders: Record<string, string>;
        }
      | undefined {
      let last: typeof store extends Map<number, infer V> ? V : never;
      // ts: capture last inserted entry
      let lastKey = -1;
      store.forEach((v, k) => {
        if (k > lastKey) {
          lastKey = k;
          last = v as never;
        }
      });
      return last;
    },
  };
});

// ─── MOCKS ──────────────────────────────────────────────────────────────────

vi.mock('@/devtools/panel-bridge', () => ({
  sendToPanel: vi.fn(),
  heavyDataStore: {
    set: (id: number, value: { responseBody: string }) => {
      capturedHeavy.map.set(id, value as never);
    },
    get: capturedHeavy.map.get.bind(capturedHeavy.map),
  },
  getPanelWindow: () => null,
  clearHeavyData: vi.fn(),
}));

// Headers utility — mock to keep tests isolated from network shape
vi.mock('@/shared/http-utils', () => ({
  headersToObj: (headers: Array<{ name: string; value: string }> | undefined) => {
    const out: Record<string, string> = {};
    if (!headers) return out;
    for (const h of headers) out[h.name] = h.value;
    return out;
  },
}));

// Provider matcher — return null for non-tracking URLs so we can skip them;
// return a stub provider for our test URL
const mockProvider = {
  name: 'TestProvider',
  color: '#000',
  parseParams: () => ({ v: '2' }),
};

vi.mock('@/providers/index', () => ({
  matchProvider: (url: string) => (url.includes('tracking.test') ? mockProvider : null),
}));

vi.mock('@/providers/url-parser', () => ({
  getParams: () => ({}),
}));

vi.mock('@/shared/id-gen', () => ({
  generateId: () => 1,
}));

vi.mock('@/devtools/script-tracker', () => ({
  getScriptTracker: () => ({
    setInitiator: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  }),
}));

// ─── CHROME API STUB ────────────────────────────────────────────────────────

interface ChromeGlobal {
  devtools: {
    inspectedWindow: { tabId: number; eval: (expr: string, cb: (r: unknown) => void) => void };
    network: {
      onRequestFinished: { addListener: (fn: (req: unknown) => void) => void };
      onNavigated: { addListener: (fn: (url: string) => void) => void };
    };
    panels: {
      create: (name: string, icon: string, path: string, cb: (panel: unknown) => void) => void;
    };
  };
  runtime: {
    id: string;
    sendMessage: ReturnType<typeof vi.fn>;
    onMessage: { addListener: (fn: (msg: unknown) => void) => void };
    connect: ReturnType<typeof vi.fn>;
    onConnect: { addListener: (fn: (port: unknown) => void) => void };
  };
  storage: { session: { get: ReturnType<typeof vi.fn> } };
}

let getContentCallback: ((content: string | null, encoding?: string) => void) | null = null;

const fakeChrome: ChromeGlobal = {
  devtools: {
    inspectedWindow: {
      tabId: 1,
      eval: (_expr: string, cb: (r: unknown) => void) => cb('https://example.com'),
    },
    network: {
      onRequestFinished: {
        addListener: (_fn: (req: unknown) => void) => {
          /* not exercised in this test */
        },
      },
      onNavigated: {
        addListener: (_fn: (url: string) => void) => {
          /* not exercised */
        },
      },
    },
    panels: {
      create: (_name: string, _icon: string, _path: string, _cb: (panel: unknown) => void) => {
        /* not exercised */
      },
    },
  },
  runtime: {
    id: 'mock',
    sendMessage: vi.fn().mockResolvedValue(undefined),
    onMessage: { addListener: (_fn: (msg: unknown) => void) => void 0 },
    connect: vi.fn().mockReturnValue({
      onMessage: { addListener: vi.fn() },
      onDisconnect: { addListener: vi.fn() },
    }),
    onConnect: { addListener: vi.fn() },
  },
  storage: { session: { get: vi.fn().mockResolvedValue({}) } },
};

vi.stubGlobal('chrome', fakeChrome);

// ─── HELPERS ─────────────────────────────────────────────────────────────────

interface FakeRequest {
  request: {
    url: string;
    method: string;
    postData?: unknown;
    headers: Array<{ name: string; value: string }>;
  };
  response: {
    status: number;
    bodySize: number;
    content?: { size: number };
    headers: Array<{ name: string; value: string }>;
  };
  time: number;
  getContent: (cb: (content: string | null, encoding?: string) => void) => void;
}

function makeFakeRequest(opts: {
  url?: string;
  content?: string | null;
  encoding?: string;
  responseStatus?: number;
}): FakeRequest {
  const url = opts.url ?? 'https://tracking.test/collect';
  const cb = opts.content !== undefined ? opts.content : null;
  const enc = opts.encoding;
  return {
    request: {
      url,
      method: 'GET',
      headers: [{ name: 'user-agent', value: 'jest' }],
    },
    response: {
      status: opts.responseStatus ?? 200,
      bodySize: 100,
      content: { size: 100 },
      headers: [{ name: 'content-type', value: 'text/plain' }],
    },
    time: 0.123,
    getContent: (c) => {
      // Trigger the registered callback synchronously
      getContentCallback = c;
      // Call immediately with test-provided content
      Promise.resolve().then(() => c(cb, enc));
    },
  };
}

async function flushAsync(): Promise<void> {
  // Let microtasks (Promise.resolve().then) settle
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

// ─── TESTS ──────────────────────────────────────────────────────────────────

describe('processRequest getContent encoding (BUG-2)', () => {
  beforeEach(() => {
    capturedHeavy.reset();
    getContentCallback = null;
    vi.resetModules();
  });

  it('decodes base64-encoded response bodies', async () => {
    // 'Hello' base64-encoded is 'SGVsbG8='
    const req = makeFakeRequest({
      url: 'https://tracking.test/collect',
      content: 'SGVsbG8=',
      encoding: 'base64',
    });

    // We need to import and call processRequest. It's not exported, but
    // initNetworkCapture adds it as a listener — so we capture via a side-effect.
    // For testability, simulate by directly importing the listener registration:
    // The simplest route is to add a fake listener via the global chrome mock.
    let capturedListener: ((r: FakeRequest) => void) | null = null;
    fakeChrome.devtools.network.onRequestFinished.addListener = (fn: (r: unknown) => void) => {
      capturedListener = fn as (r: FakeRequest) => void;
    };

    await import('@/devtools/network-capture');
    // initNetworkCapture must be called by the module side-effect; but the
    // module only exports it. Call it now:
    const { initNetworkCapture } = await import('@/devtools/network-capture');
    initNetworkCapture();

    expect(capturedListener).not.toBeNull();
    capturedListener!(req);
    await flushAsync();

    const stored = capturedHeavy.last();
    expect(stored).toBeDefined();
    expect(stored!.responseBody).toBe('Hello');
  });

  it('stores plain text bodies unchanged', async () => {
    const req = makeFakeRequest({
      url: 'https://tracking.test/collect',
      content: 'plain text',
      encoding: undefined,
    });

    let capturedListener: ((r: FakeRequest) => void) | null = null;
    fakeChrome.devtools.network.onRequestFinished.addListener = (fn: (r: unknown) => void) => {
      capturedListener = fn as (r: FakeRequest) => void;
    };

    await import('@/devtools/network-capture');
    const { initNetworkCapture } = await import('@/devtools/network-capture');
    initNetworkCapture();

    capturedListener!(req);
    await flushAsync();

    const stored = capturedHeavy.last();
    expect(stored).toBeDefined();
    expect(stored!.responseBody).toBe('plain text');
  });

  it('falls back to raw when atob throws (invalid base64)', async () => {
    const req = makeFakeRequest({
      url: 'https://tracking.test/collect',
      content: '!!!not-base64!!!',
      encoding: 'base64',
    });

    let capturedListener: ((r: FakeRequest) => void) | null = null;
    fakeChrome.devtools.network.onRequestFinished.addListener = (fn: (r: unknown) => void) => {
      capturedListener = fn as (r: FakeRequest) => void;
    };

    await import('@/devtools/network-capture');
    const { initNetworkCapture } = await import('@/devtools/network-capture');
    initNetworkCapture();

    capturedListener!(req);
    await flushAsync();

    const stored = capturedHeavy.last();
    expect(stored).toBeDefined();
    // atob throws on invalid input — we swallow and keep raw
    expect(stored!.responseBody).toBe('!!!not-base64!!!');
  });

  it('stores empty body when content is null', async () => {
    const req = makeFakeRequest({
      url: 'https://tracking.test/collect',
      content: null,
      encoding: undefined,
    });

    let capturedListener: ((r: FakeRequest) => void) | null = null;
    fakeChrome.devtools.network.onRequestFinished.addListener = (fn: (r: unknown) => void) => {
      capturedListener = fn as (r: FakeRequest) => void;
    };

    await import('@/devtools/network-capture');
    const { initNetworkCapture } = await import('@/devtools/network-capture');
    initNetworkCapture();

    capturedListener!(req);
    await flushAsync();

    const stored = capturedHeavy.last();
    expect(stored).toBeDefined();
    expect(stored!.responseBody).toBe('');
  });
});
