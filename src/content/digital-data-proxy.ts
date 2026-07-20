// ─── DIGITAL DATA PROXY ──────────────────────────────────────────────────────
// Extracted from data-layer-main.ts so it can be tested in isolation (BUG-5).
//
// Creates a deep Proxy that fires a debounced callback on every property set,
// including nested mutations. The debounce coalesces rapid mutations
// (e.g. SPA route changes) into a single callback invocation.
//
// Cycle detection: a WeakSet of already-proxied targets prevents infinite
// recursion when an object references itself.

/**
 * Options for {@link makeDigitalDataProxy}.
 *
 * `onMutate` is the debounced snapshot callback — invoked ~50ms after the
 * last mutation so multiple writes in one tick collapse into one call.
 */
export interface DigitalDataProxyOptions {
  /** Snapshot callback fired after debounce settles. */
  onMutate: () => void;
  /** Debounce delay in ms. Defaults to 50. */
  debounceMs?: number;
}

/**
 * Wrap `target` in a deep Proxy. Every property set — including on nested
 * plain objects/arrays — schedules a debounced call to `opts.onMutate`.
 *
 * Nested objects are wrapped in their own Proxy on first access so mutations
 * at any depth are intercepted. The WeakSet prevents infinite recursion on
 * circular references.
 */
export function makeDigitalDataProxy(
  target: Record<string, unknown>,
  opts: DigitalDataProxyOptions,
  seen: WeakSet<object> = new WeakSet()
): object {
  return new Proxy(target, {
    get(obj, prop) {
      const value = (obj as Record<string, unknown>)[prop as string];
      // Wrap nested plain objects/arrays lazily so the consumer sees a proxy,
      // not the raw value. This is what makes deep mutation work — without
      // it, `proxy.user.id = 'x'` would write to the raw inner object and
      // bypass interception entirely.
      if (value && typeof value === 'object' && !seen.has(value)) {
        seen.add(value);
        return makeDigitalDataProxy(value as Record<string, unknown>, opts, seen);
      }
      return value;
    },
    set(obj, prop, value) {
      // Also wrap on set — covers the case where a new nested object is
      // assigned and immediately read back via the proxy.
      if (value && typeof value === 'object' && !seen.has(value)) {
        seen.add(value);
        value = makeDigitalDataProxy(value as Record<string, unknown>, opts, seen);
      }
      (obj as Record<string, unknown>)[prop as string] = value;
      scheduleMutation(opts);
      return true;
    },
  });
}

// ─── DEBOUNCE STATE ────────────────────────────────────────────────────────

let _ddDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let _ddOnMutate: (() => void) | null = null;

function scheduleMutation(opts: DigitalDataProxyOptions): void {
  _ddOnMutate = opts.onMutate;
  if (_ddDebounceTimer !== null) clearTimeout(_ddDebounceTimer);
  const ms = opts.debounceMs ?? 50;
  _ddDebounceTimer = setTimeout(() => {
    _ddDebounceTimer = null;
    const cb = _ddOnMutate;
    _ddOnMutate = null;
    if (cb) cb();
  }, ms);
}

/**
 * Test-only: cancel any pending debounced callback. Production code clears
 * it on `beforeunload` so the service worker doesn't receive a stale push.
 */
export function __cancelPendingMutationForTests(): void {
  cancelPendingMutation();
}

/**
 * Cancel any pending debounced mutation. Called from `beforeunload` in
 * data-layer-main.ts to prevent a stale callback firing on a torn-down page.
 */
export function cancelPendingMutation(): void {
  if (_ddDebounceTimer !== null) {
    clearTimeout(_ddDebounceTimer);
    _ddDebounceTimer = null;
  }
  _ddOnMutate = null;
}
