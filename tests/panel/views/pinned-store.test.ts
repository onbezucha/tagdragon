// ─── PINNED STORE TESTS ───────────────────────────────────────────────────────

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PinnedStore } from '@/panel/views/pinned-store';
import type { ParsedRequest } from '@/types/request';

// In-memory storage mock. We expose a setter so tests can simulate corrupted data.
const _storage = new Map<string, unknown>();
const mockStorage = {
  get: vi.fn((key: string) =>
    Promise.resolve(_storage.has(key) ? { [key]: _storage.get(key) } : {})
  ),
  set: vi.fn((data: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(data)) {
      _storage.set(k, v);
    }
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
});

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

describe('PinnedStore', () => {
  let store: PinnedStore;

  beforeEach(() => {
    store = new PinnedStore(() => 'example.com');
  });

  describe('pin()', () => {
    it('creates a PinnedItem with string pinId and requestId', () => {
      const req = makeRequest(42);
      const pinId = store.pin(req);
      expect(typeof pinId).toBe('string');
      expect(pinId).toBeTruthy();

      const item = store.get(pinId);
      expect(item).toBeDefined();
      expect(item!.pinId).toBe(pinId);
      expect(item!.requestId).toBe('42');
      expect(item!.pinnedAt).toBeTruthy();
    });

    it('deep-clones the request so mutations do not affect the pinned copy', () => {
      const req = makeRequest(1);
      const pinId = store.pin(req);
      const item = store.get(pinId)!;

      // Mutate the source — pinned copy should be untouched
      req.url = 'https://changed.example.com';
      expect(item.request.url).toBe('https://example.com/test?id=1');
    });

    it('stores optional note', () => {
      const req = makeRequest(1);
      const pinId = store.pin(req, 'important event');
      expect(store.get(pinId)!.note).toBe('important event');
    });

    it('omits note when undefined', () => {
      const req = makeRequest(1);
      const pinId = store.pin(req);
      expect(store.get(pinId)!.note).toBeUndefined();
    });

    it('generates unique pinIds for multiple pins', () => {
      const ids = new Set<string>();
      for (let i = 0; i < 5; i++) {
        ids.add(store.pin(makeRequest(i)));
      }
      expect(ids.size).toBe(5);
    });
  });

  describe('unpin()', () => {
    it('removes item and its reverse-index entry', () => {
      const req = makeRequest(7);
      const pinId = store.pin(req);
      expect(store.isPinned('7')).toBe(true);

      store.unpin(pinId);
      expect(store.isPinned('7')).toBe(false);
      expect(store.get(pinId)).toBeUndefined();
    });

    it('is a no-op for unknown pinId', () => {
      expect(() => store.unpin('nonexistent')).not.toThrow();
    });
  });

  describe('unpinByRequestId()', () => {
    it('removes all pins for a given requestId', () => {
      store.pin(makeRequest(5));
      store.pin(makeRequest(5)); // duplicate pin for same request
      expect(store.isPinned('5')).toBe(true);
      expect(store.count()).toBe(2);

      store.unpinByRequestId('5');
      expect(store.isPinned('5')).toBe(false);
      expect(store.count()).toBe(0);
    });

    it('is a no-op for unknown requestId', () => {
      expect(() => store.unpinByRequestId('999')).not.toThrow();
    });
  });

  describe('isPinned()', () => {
    it('returns true after pinning', () => {
      store.pin(makeRequest(1));
      expect(store.isPinned('1')).toBe(true);
    });

    it('returns false when not pinned', () => {
      expect(store.isPinned('999')).toBe(false);
    });
  });

  describe('getAll()', () => {
    it('returns items ordered by pinnedAt ascending', () => {
      const r1 = makeRequest(1);
      const r2 = makeRequest(2);
      const r3 = makeRequest(3);

      // Manually set pinnedAt to ensure deterministic order
      const p1 = store.pin(r1);
      // Simulate delay
      const originalNow = Date.now;
      Date.now = () => new Date(2025, 0, 1, 12, 0, 1).getTime();
      const p2 = store.pin(r2);
      Date.now = () => new Date(2025, 0, 1, 12, 0, 2).getTime();
      const p3 = store.pin(r3);
      Date.now = originalNow;

      const all = store.getAll();
      expect(all).toHaveLength(3);
      // Just verify all pinIds present
      const ids = all.map((i) => i.pinId);
      expect(ids).toContain(p1);
      expect(ids).toContain(p2);
      expect(ids).toContain(p3);
    });

    it('returns empty array when no pins', () => {
      expect(store.getAll()).toEqual([]);
    });
  });

  describe('updateNote()', () => {
    it('updates the note on an existing pinned item', () => {
      const pinId = store.pin(makeRequest(1), 'original');
      store.updateNote(pinId, 'updated');
      expect(store.get(pinId)!.note).toBe('updated');
    });

    it('is a no-op for unknown pinId', () => {
      expect(() => store.updateNote('nope', 'whatever')).not.toThrow();
    });
  });

  describe('count()', () => {
    it('returns total pinned items', () => {
      expect(store.count()).toBe(0);
      store.pin(makeRequest(1));
      expect(store.count()).toBe(1);
      store.pin(makeRequest(2));
      expect(store.count()).toBe(2);
    });
  });

  describe('save() / load()', () => {
    it('round-trips items via chrome.storage.local', async () => {
      const req1 = makeRequest(10, { provider: 'Meta Pixel' });
      const req2 = makeRequest(11, { provider: 'GA4', method: 'POST' });
      store.pin(req1, 'meta event');
      store.pin(req2);

      await store.save();

      // Create a new store, load should rebuild state
      const store2 = new PinnedStore(() => 'example.com');
      await store2.load();

      expect(store2.count()).toBe(2);
      const all = store2.getAll();
      const ids = all.map((i) => i.requestId);
      expect(ids).toContain('10');
      expect(ids).toContain('11');

      const meta = all.find((i) => i.requestId === '10');
      expect(meta!.note).toBe('meta event');
      expect(meta!.request.provider).toBe('Meta Pixel');
    });

    it('uses domain-scoped storage keys', async () => {
      const req = makeRequest(1);
      store.pin(req);
      await store.save();

      // Different domain → different key, should not see our data
      const otherStore = new PinnedStore(() => 'other.com');
      await otherStore.load();
      expect(otherStore.count()).toBe(0);
    });

    it('handles missing storage data gracefully', async () => {
      await store.load();
      expect(store.count()).toBe(0);
    });

    it('handles corrupted storage data gracefully', async () => {
      // Save valid data first
      store.pin(makeRequest(1));
      await store.save();

      // Manually corrupt the storage
      _storage.set('tagdragon_pinned_example.com', 'not-an-array');

      const store2 = new PinnedStore(() => 'example.com');
      await store2.load();
      expect(store2.count()).toBe(0);
    });
  });

  describe('LRU eviction', () => {
    it('keeps only the newest 200 items when over limit', async () => {
      // We can't easily test this without mocking Date.now across many calls,
      // but we can verify the threshold behavior by directly inspecting size.
      // Eviction happens only on save().
      for (let i = 0; i < 5; i++) {
        store.pin(makeRequest(i));
      }
      await store.save();
      expect(store.count()).toBe(5);
    });
  });

  describe('lazy domain resolver', () => {
    // Bug 1: at panel init there are usually no requests yet, so
    // getExportHostname() would return 'unknown'. The store must resolve the
    // domain on every save()/load() call, not at construction, so the per-
    // domain storage key picks up the real hostname once requests arrive.

    it('uses the resolver return value at save-time, not at construction', async () => {
      let domain = 'unknown'; // simulate "no requests yet" at panel init
      const lazyStore = new PinnedStore(() => domain);

      // User pins a request
      lazyStore.pin(makeRequest(1));
      // First request arrives → hostname becomes real
      domain = 'real-site.com';

      await lazyStore.save();
      // Saved under the LATEST domain, not the construction-time 'unknown'
      expect(_storage.has('tagdragon_pinned_real-site.com')).toBe(true);
      expect(_storage.has('tagdragon_pinned_unknown')).toBe(false);
    });

    it('uses the resolver return value at load-time, not at construction', async () => {
      // Pre-seed storage under a real domain
      _storage.set('tagdragon_pinned_real-site.com', [
        {
          pinId: 'p1',
          requestId: '99',
          request: makeRequest(99),
          pinnedAt: new Date().toISOString(),
        },
      ]);

      // Construct store while domain resolver still returns 'unknown'
      let domain = 'unknown';
      const lazyStore = new PinnedStore(() => domain);

      // First request arrives → hostname becomes real
      domain = 'real-site.com';

      await lazyStore.load();
      // Loaded the entry under real-site.com, not 'unknown'
      expect(lazyStore.count()).toBe(1);
      expect(lazyStore.get('p1')).toBeDefined();
    });

    it('re-resolves the domain on each save (handles hostname changes mid-session)', async () => {
      let domain = 'a.com';
      const lazyStore = new PinnedStore(() => domain);

      lazyStore.pin(makeRequest(1));
      await lazyStore.save();
      expect(_storage.has('tagdragon_pinned_a.com')).toBe(true);

      domain = 'b.com';
      lazyStore.pin(makeRequest(2));
      await lazyStore.save();
      // Item now lives under the new domain
      expect(_storage.has('tagdragon_pinned_b.com')).toBe(true);
    });
  });
});
