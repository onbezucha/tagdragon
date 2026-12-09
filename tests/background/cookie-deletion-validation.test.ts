// ─── COOKIE DELETION ORIGIN VALIDATION ──────────────────────────────────────
// Unit tests for `shouldAllowCookieDeletion` in src/background/redirect-utils.ts.
// The function is the security gate for the CLEAR_COOKIES message handler —
// a bug here lets a malicious site wipe cookies for an unrelated origin.
//
// No chrome.* mocking needed: the function is pure and synchronous.

import { describe, it, expect } from 'vitest';
import {
  shouldAllowCookieDeletion,
  type CookieDeletionRequest,
  type CookieDeletionSender,
} from '@/background/redirect-utils';

const TARGET_URL = 'https://example.com/page';
const TARGET_ORIGIN = 'https://example.com';
const OTHER_ORIGIN = 'https://evil.com';

function makeRequest(overrides: Partial<CookieDeletionRequest> = {}): CookieDeletionRequest {
  return { url: TARGET_URL, ...overrides };
}

function makeSender(overrides: Partial<CookieDeletionSender> = {}): CookieDeletionSender {
  return overrides;
}

// ─── PATH 1: Direct tab sender ──────────────────────────────────────────────

describe('shouldAllowCookieDeletion — direct tab sender', () => {
  it('allows when sender tab origin matches target origin', () => {
    const result = shouldAllowCookieDeletion(
      makeRequest(),
      makeSender({ tab: { url: `${TARGET_ORIGIN}/some/page` } })
    );
    expect(result).toBe(true);
  });

  it('rejects when sender tab origin differs from target origin', () => {
    const result = shouldAllowCookieDeletion(
      makeRequest(),
      makeSender({ tab: { url: `${OTHER_ORIGIN}/some/page` } })
    );
    expect(result).toBe(false);
  });

  it('rejects when sender tab URL is malformed', () => {
    const result = shouldAllowCookieDeletion(
      makeRequest(),
      makeSender({ tab: { url: 'not-a-valid-url' } })
    );
    expect(result).toBe(false);
  });

  it('rejects when target URL is malformed (direct tab sender path)', () => {
    const result = shouldAllowCookieDeletion(
      makeRequest({ url: 'not-a-valid-url' }),
      makeSender({ tab: { url: `${TARGET_ORIGIN}/safe` } })
    );
    expect(result).toBe(false);
  });

  it('treats ports as part of origin — different port → reject', () => {
    const result = shouldAllowCookieDeletion(
      makeRequest({ url: 'https://example.com:8443/page' }),
      makeSender({ tab: { url: 'https://example.com:443/page' } })
    );
    expect(result).toBe(false);
  });

  it('treats protocol as part of origin — http vs https → reject', () => {
    const result = shouldAllowCookieDeletion(
      makeRequest({ url: 'https://example.com/page' }),
      makeSender({ tab: { url: 'http://example.com/page' } })
    );
    expect(result).toBe(false);
  });

  it('treats subdomains as different origins', () => {
    const result = shouldAllowCookieDeletion(
      makeRequest({ url: 'https://example.com/page' }),
      makeSender({ tab: { url: 'https://sub.example.com/page' } })
    );
    expect(result).toBe(false);
  });

  it('handles tab with explicit undefined url', () => {
    // tab prop exists but URL is undefined — falls through to devtools path
    const result = shouldAllowCookieDeletion(
      makeRequest({ source: 'devtools', tabId: 42 }),
      makeSender({ tab: { url: undefined } })
    );
    expect(result).toBe(true);
  });
});

// ─── PATH 2: DevTools panel sender ──────────────────────────────────────────

describe('shouldAllowCookieDeletion — devtools panel sender', () => {
  it('proceeds when source is devtools and tabId is a positive integer', () => {
    const result = shouldAllowCookieDeletion(
      makeRequest({ source: 'devtools', tabId: 42 }),
      makeSender()
    );
    expect(result).toBe(true);
  });

  it('proceeds with tabId=0 (special "no tab" sentinel — caller is responsible)', () => {
    // tabId=0 is technically `typeof number`; the synchronous validator
    // cannot distinguish it from a real tab ID. The caller must verify
    // origin via chrome.tabs.get() before performing deletion.
    const result = shouldAllowCookieDeletion(
      makeRequest({ source: 'devtools', tabId: 0 }),
      makeSender()
    );
    expect(result).toBe(true);
  });

  it('passes through non-integer tabId (caller must validate via chrome.tabs.get)', () => {
    // Synchronous validator only checks `typeof === 'number'`. Non-integer
    // values do pass through here — the caller must catch the eventual
    // chrome.tabs.get() failure and respond with `{ deleted: 0 }`.
    const result = shouldAllowCookieDeletion(
      makeRequest({ source: 'devtools', tabId: 42.5 }),
      makeSender()
    );
    expect(result).toBe(true);
  });

  it('passes through negative tabId (caller must validate via chrome.tabs.get)', () => {
    const result = shouldAllowCookieDeletion(
      makeRequest({ source: 'devtools', tabId: -1 }),
      makeSender()
    );
    expect(result).toBe(true);
  });

  it('passes through NaN tabId (caller must validate via chrome.tabs.get)', () => {
    // NaN is `typeof number`; the function cannot distinguish it from a
    // real tab ID at this stage. The caller catches the chrome.tabs.get()
    // failure and responds with `{ deleted: 0 }`.
    const result = shouldAllowCookieDeletion(
      makeRequest({ source: 'devtools', tabId: NaN }),
      makeSender()
    );
    expect(result).toBe(true);
  });

  it('rejects when source is devtools but tabId is missing', () => {
    const result = shouldAllowCookieDeletion(makeRequest({ source: 'devtools' }), makeSender());
    expect(result).toBe(false);
  });

  it('rejects when source is devtools but tabId is a string', () => {
    const result = shouldAllowCookieDeletion(
      makeRequest({ source: 'devtools', tabId: '42' as unknown as number }),
      makeSender()
    );
    expect(result).toBe(false);
  });

  it('rejects when source is not devtools and no tab is attached', () => {
    const result = shouldAllowCookieDeletion(
      makeRequest({ source: 'extension', tabId: 42 }),
      makeSender()
    );
    expect(result).toBe(false);
  });
});

// ─── PATH 3: Unknown / malformed senders ─────────────────────────────────────

describe('shouldAllowCookieDeletion — unknown sender', () => {
  it('rejects when sender is empty and no metadata given', () => {
    const result = shouldAllowCookieDeletion(makeRequest(), makeSender());
    expect(result).toBe(false);
  });

  it('rejects when sender is empty even with source field', () => {
    const result = shouldAllowCookieDeletion(makeRequest({ source: 'webpage' }), makeSender());
    expect(result).toBe(false);
  });

  it('rejects when sender tab is empty object (no url)', () => {
    const result = shouldAllowCookieDeletion(makeRequest(), makeSender({ tab: {} }));
    expect(result).toBe(false);
  });

  it('rejects when target URL is malformed (no tab)', () => {
    const result = shouldAllowCookieDeletion(makeRequest({ url: '::::' }), makeSender());
    expect(result).toBe(false);
  });

  it('rejects when target URL is empty string', () => {
    const result = shouldAllowCookieDeletion(makeRequest({ url: '' }), makeSender());
    expect(result).toBe(false);
  });
});

// ─── EDGE: Tab sender AND devtools metadata ──────────────────────────────────

describe('shouldAllowCookieDeletion — precedence', () => {
  it('prefers direct tab sender over devtools metadata when both present', () => {
    // When sender.tab.url is set, the function should validate that origin
    // synchronously and ignore the devtools-specific async path. This avoids
    // the extra chrome.tabs.get() round-trip when the answer is already known.
    const result = shouldAllowCookieDeletion(
      makeRequest({ source: 'devtools', tabId: 42 }),
      makeSender({ tab: { url: `${TARGET_ORIGIN}/page` } })
    );
    expect(result).toBe(true);
  });

  it('rejects when tab sender origin mismatches even though devtools metadata is valid', () => {
    const result = shouldAllowCookieDeletion(
      makeRequest({ source: 'devtools', tabId: 42 }),
      makeSender({ tab: { url: `${OTHER_ORIGIN}/page` } })
    );
    expect(result).toBe(false);
  });
});
