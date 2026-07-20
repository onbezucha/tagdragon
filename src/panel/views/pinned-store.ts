// ─── PINNED STORE ────────────────────────────────────────────────────────────
// Persists pinned requests per-domain in chrome.storage.local.
// Deep-clones the request at pin-time so pinned items survive stream Clear,
// but heavy data (responseBody, headers) is null after reload — see
// pinned-view.ts for the detail-pane fallback behavior.

import type { PinnedItem } from '@/types/view-mode';
import type { ParsedRequest } from '@/types/request';
import { generateId } from '@/shared/id-gen';

// Maximum items retained per domain. Oldest pinnedAt gets evicted first (LRU).
const MAX_PINNED_ITEMS = 200;

// ─── STORAGE HELPERS ──────────────────────────────────────────────────────────

/**
 * Build the storage key for a given domain.
 */
function storageKeyForDomain(domain: string): string {
  return `tagdragon_pinned_${domain}`;
}

/**
 * Deep-clone a ParsedRequest via JSON. Heavy fields (responseBody, headers)
 * may be undefined on the source — that's fine, they just won't appear
 * after reload.
 */
function cloneForPin(request: ParsedRequest): ParsedRequest {
  return JSON.parse(JSON.stringify(request)) as ParsedRequest;
}

// ─── PINNED STORE ─────────────────────────────────────────────────────────────

export class PinnedStore {
  private items: Map<string, PinnedItem> = new Map();
  private requestIndex: Map<string, Set<string>> = new Map();
  private readonly domainResolver: () => string;

  /**
   * @param domainResolver Function that returns the current domain string.
   *   Resolved lazily on every save() / load() call so the store picks up the
   *   hostname AFTER requests have arrived — instead of being locked to
   *   `'unknown'` at panel init time when no requests exist yet.
   */
  constructor(domainResolver: () => string) {
    this.domainResolver = domainResolver;
  }

  /**
   * Compute the current per-domain storage key. Resolves the domain at
   * call-time (not at construction), so it stays correct as the panel
   * transitions from "no requests" → "first request captured".
   */
  private getStorageKey(): string {
    return storageKeyForDomain(this.domainResolver());
  }

  /**
   * Pin a request. Returns the new pinId.
   * Adds to items map and updates reverse index (requestId → pinIds).
   */
  pin(request: ParsedRequest, note?: string): string {
    const pinId = String(generateId());
    const item: PinnedItem = {
      pinId,
      requestId: String(request.id),
      request: cloneForPin(request),
      pinnedAt: new Date().toISOString(),
      ...(note !== undefined ? { note } : {}),
    };
    this.items.set(pinId, item);

    const set = this.requestIndex.get(item.requestId);
    if (set) {
      set.add(pinId);
    } else {
      this.requestIndex.set(item.requestId, new Set([pinId]));
    }

    return pinId;
  }

  /**
   * Remove a pinned item by pinId. Cleans up reverse index.
   */
  unpin(pinId: string): void {
    const item = this.items.get(pinId);
    if (!item) return;
    this.items.delete(pinId);
    const set = this.requestIndex.get(item.requestId);
    if (set) {
      set.delete(pinId);
      if (set.size === 0) this.requestIndex.delete(item.requestId);
    }
  }

  /**
   * Remove all pinned items for a given requestId.
   * Used when user un-pins from the stream view.
   */
  unpinByRequestId(requestId: string): void {
    const set = this.requestIndex.get(requestId);
    if (!set) return;
    for (const pinId of [...set]) {
      this.items.delete(pinId);
    }
    this.requestIndex.delete(requestId);
  }

  /**
   * Check if any pinned item exists for a requestId.
   */
  isPinned(requestId: string): boolean {
    const set = this.requestIndex.get(requestId);
    return !!set && set.size > 0;
  }

  /**
   * Get a single pinned item by pinId.
   */
  get(pinId: string): PinnedItem | undefined {
    return this.items.get(pinId);
  }

  /**
   * Return all pinned items, ordered by pinnedAt ascending (oldest first).
   */
  getAll(): PinnedItem[] {
    return [...this.items.values()].sort((a, b) => a.pinnedAt.localeCompare(b.pinnedAt));
  }

  /**
   * Update the note on a pinned item.
   */
  updateNote(pinId: string, note: string): void {
    const item = this.items.get(pinId);
    if (!item) return;
    this.items.set(pinId, { ...item, note });
  }

  /**
   * Total number of pinned items.
   */
  count(): number {
    return this.items.size;
  }

  /**
   * Persist to chrome.storage.local.
   * Applies LRU eviction when over MAX_PINNED_ITEMS (oldest pinnedAt first).
   */
  async save(): Promise<void> {
    // Evict oldest items first if over limit
    if (this.items.size > MAX_PINNED_ITEMS) {
      const sorted = this.getAll();
      const toEvict = sorted.slice(0, this.items.size - MAX_PINNED_ITEMS);
      for (const item of toEvict) {
        this.unpin(item.pinId);
      }
    }

    const payload: PinnedItem[] = this.getAll();
    const key = this.getStorageKey();
    try {
      await chrome.storage.local.set({ [key]: payload });
    } catch (error) {
      console.warn('[TagDragon] PinnedStore.save failed', error);
    }
  }

  /**
   * Load from chrome.storage.local, rebuild both maps + reverse index.
   * Silently no-ops if storage is empty or corrupted.
   */
  async load(): Promise<void> {
    try {
      const key = this.getStorageKey();
      const result = await chrome.storage.local.get(key);
      const stored = result[key] as PinnedItem[] | undefined;
      if (!Array.isArray(stored)) return;

      this.items.clear();
      this.requestIndex.clear();

      for (const item of stored) {
        // Validate basic shape — skip malformed entries
        if (
          !item ||
          typeof item.pinId !== 'string' ||
          typeof item.requestId !== 'string' ||
          !item.request ||
          typeof item.pinnedAt !== 'string'
        ) {
          continue;
        }
        this.items.set(item.pinId, item);
        const set = this.requestIndex.get(item.requestId);
        if (set) {
          set.add(item.pinId);
        } else {
          this.requestIndex.set(item.requestId, new Set([item.pinId]));
        }
      }
    } catch (error) {
      console.warn('[TagDragon] PinnedStore.load failed', error);
    }
  }
}
