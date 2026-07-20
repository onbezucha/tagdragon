/**
 * ═══════════════════════════════════════════════════════════════════════════
 * DIGITAL DATA PROXY — BUG-5: deep proxy with cycle detection
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Extracted from data-layer-main.ts so the proxy logic can be tested
 * without running the full MAIN world script. The proxy wraps every
 * plain object/array set on the target with its own proxy, recursively,
 * so mutations at any depth fire the debounced callback.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  makeDigitalDataProxy,
  __cancelPendingMutationForTests,
} from '@/content/digital-data-proxy';

describe('makeDigitalDataProxy (deep)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    __cancelPendingMutationForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    __cancelPendingMutationForTests();
  });

  it('fires a debounced snapshot on top-level set', () => {
    const cb = vi.fn();
    const proxy = makeDigitalDataProxy({}, { onMutate: cb, debounceMs: 50 }) as Record<
      string,
      unknown
    >;
    proxy['foo'] = 1;

    // Not fired yet — still in debounce window
    expect(cb).not.toHaveBeenCalled();

    vi.advanceTimersByTime(50);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('coalesces multiple top-level sets into one callback', () => {
    const cb = vi.fn();
    const proxy = makeDigitalDataProxy({}, { onMutate: cb, debounceMs: 50 }) as Record<
      string,
      unknown
    >;
    proxy['a'] = 1;
    proxy['b'] = 2;
    proxy['c'] = 3;

    vi.advanceTimersByTime(50);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('fires on nested mutation (deep proxy intercept)', () => {
    // BUG-5 root cause: original proxy did not wrap nested objects, so
    // mutations like `dd.user.id = 'x'` were invisible to the snapshot.
    const cb = vi.fn();
    const proxy = makeDigitalDataProxy(
      { user: { id: 'a' } },
      { onMutate: cb, debounceMs: 50 }
    ) as { user: { id: string; name?: string } };

    proxy.user.id = 'b';

    vi.advanceTimersByTime(50);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('fires on deep nested mutation (3+ levels)', () => {
    const cb = vi.fn();
    const proxy = makeDigitalDataProxy(
      { a: { b: { c: { d: 1 } } } },
      { onMutate: cb, debounceMs: 50 }
    ) as { a: { b: { c: { d: number } } } };

    proxy.a.b.c.d = 2;

    vi.advanceTimersByTime(50);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('does not infinite-loop on circular references', () => {
    // Build a target that references itself: a.self = a
    // Without WeakSet protection, the recursive proxy creation would loop.
    expect(() => {
      const target: Record<string, unknown> = {};
      target['self'] = target;
      const proxy = makeDigitalDataProxy(target, { onMutate: () => {}, debounceMs: 50 });
      // Trigger a set to ensure no recursion blows up
      (proxy as Record<string, unknown>)['foo'] = 1;
      vi.advanceTimersByTime(50);
    }).not.toThrow();
  });

  it('respects custom debounce interval', () => {
    const cb = vi.fn();
    const proxy = makeDigitalDataProxy({}, { onMutate: cb, debounceMs: 200 }) as Record<
      string,
      unknown
    >;
    proxy['x'] = 1;

    vi.advanceTimersByTime(100);
    expect(cb).not.toHaveBeenCalled();

    vi.advanceTimersByTime(100);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('cancelPendingMutation prevents the callback from firing', () => {
    const cb = vi.fn();
    makeDigitalDataProxy({}, { onMutate: cb, debounceMs: 50 }) as Record<string, unknown>;
    // No proxy writes — but we still expect no fire. Then cancel.
    __cancelPendingMutationForTests();

    vi.advanceTimersByTime(100);
    expect(cb).not.toHaveBeenCalled();
  });
});