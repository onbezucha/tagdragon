// ─── PINNED STATE ACCESSOR TESTS ──────────────────────────────────────────────
// Covers the lightweight cycle-free accessor used by request-list.ts to check
// pin state without creating an import cycle through pinned-view.ts.

import { describe, it, expect, beforeEach } from 'vitest';
import { PinnedStore } from '@/panel/views/pinned-store';
import { isPinnedRequest, setPinnedStore } from '@/panel/views/pinned-state';

function makeRequest(id: number) {
  return {
    id,
    provider: 'GA4',
    color: '#ff0000',
    url: `https://example.com/test?id=${id}`,
    method: 'GET',
    status: 200,
    timestamp: new Date().toISOString(),
    duration: 100,
    size: 1024,
    allParams: {},
    decoded: {},
    postBody: null,
  } as const;
}

describe('pinned-state accessor', () => {
  beforeEach(() => {
    // Reset the module-level singleton between tests
    setPinnedStore(null);
  });

  describe('isPinnedRequest()', () => {
    it('returns false when no store has been registered', () => {
      expect(isPinnedRequest('1')).toBe(false);
    });

    it('returns true for requestIds present in the registered store', () => {
      const store = new PinnedStore(() => 'example.com');
      store.pin(makeRequest(42));
      setPinnedStore(store);

      expect(isPinnedRequest('42')).toBe(true);
      expect(isPinnedRequest('999')).toBe(false);
    });

    it('reflects subsequent unpin operations', () => {
      const store = new PinnedStore(() => 'example.com');
      store.pin(makeRequest(7));
      setPinnedStore(store);
      expect(isPinnedRequest('7')).toBe(true);

      store.unpinByRequestId('7');
      expect(isPinnedRequest('7')).toBe(false);
    });

    it('clears lookup when store is set back to null', () => {
      const store = new PinnedStore(() => 'example.com');
      store.pin(makeRequest(1));
      setPinnedStore(store);
      expect(isPinnedRequest('1')).toBe(true);

      setPinnedStore(null);
      expect(isPinnedRequest('1')).toBe(false);
    });
  });

  describe('setPinnedStore()', () => {
    it('replaces a previously registered store', () => {
      const storeA = new PinnedStore(() => 'a.com');
      storeA.pin(makeRequest(1));
      setPinnedStore(storeA);
      expect(isPinnedRequest('1')).toBe(true);

      const storeB = new PinnedStore(() => 'b.com');
      // storeB has no pins yet
      setPinnedStore(storeB);
      // Even though storeA still has the item in memory, the accessor
      // now points to storeB which doesn't, so lookup returns false.
      expect(isPinnedRequest('1')).toBe(false);
    });
  });
});
