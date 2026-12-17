// ─── ARRAY PUSH WRAPPER + GTAG NORMALIZATION ─────────────────────────────────
// Helpers used by data-layer-main.ts (MAIN world). Kept separate so they can
// be unit-tested without executing the self-running content script.

/**
 * Observe `arr.push(...)` without changing what the page does.
 *
 * IMPORTANT: the wrapper delegates to the push that is installed RIGHT NOW,
 * not to Array.prototype.push. GTM (and Adobe's ACDL) replace `push` on their
 * array with a function that processes the message (updates the data model,
 * fires triggers, notifies listeners). Bypassing it silently breaks the
 * measured site — TagDragon must stay a passive observer.
 *
 * `isActive` lets an older wrapper go quiet after TagDragon is re-injected
 * (another tool may have wrapped our wrapper, so we cannot unwrap it).
 */
export function wrapArrayPush(
  arr: unknown[],
  onPush: (arg: unknown, index: number) => void,
  isActive: () => boolean = () => true
): void {
  const previous = arr.push;
  const wrapped = function (this: unknown, ...args: unknown[]): number {
    if (isActive()) {
      const start = arr.length;
      for (let i = 0; i < args.length; i++) {
        try {
          onPush(args[i], start + i);
        } catch {
          /* never let observation break the page */
        }
      }
    }
    return previous.apply(arr, args as never);
  };
  arr.push = wrapped as typeof arr.push;
}

/**
 * `gtag()` pushes its `arguments` object into dataLayer
 * (`function gtag(){dataLayer.push(arguments)}`). That object cannot be
 * structured-cloned and would otherwise surface as `{0:'consent',1:'default',2:{…}}`
 * without an event name. Convert it into a readable, named object.
 *
 *   gtag('event','purchase',{value:1})        → { event:'purchase', value:1, _gtag:{command:'event'} }
 *   gtag('consent','default',{ad_storage:..}) → { event:'consent default', ad_storage:.., _gtag:{command:'consent',action:'default'} }
 *   gtag('config','G-XXX',{…})                → { event:'config', …, _gtag:{command:'config',target:'G-XXX'} }
 *   gtag('set',{…}) / gtag('set','k',v)       → { event:'set', …, _gtag:{command:'set'} }
 *   gtag('js', new Date())                    → { event:'js', _gtag:{command:'js'}, value:<date> }
 */
export function isArgumentsObject(value: unknown): boolean {
  return Object.prototype.toString.call(value) === '[object Arguments]';
}

export function normalizeGtagArguments(args: ArrayLike<unknown>): Record<string, unknown> {
  const list = Array.prototype.slice.call(args) as unknown[];
  const command = typeof list[0] === 'string' ? list[0] : String(list[0]);
  const isObj = (v: unknown): v is Record<string, unknown> =>
    v !== null && typeof v === 'object' && !Array.isArray(v);

  if (command === 'event') {
    const name = typeof list[1] === 'string' ? list[1] : '(unnamed)';
    return { event: name, ...(isObj(list[2]) ? list[2] : {}), _gtag: { command } };
  }
  if (command === 'consent') {
    const action = typeof list[1] === 'string' ? list[1] : undefined;
    return {
      event: action ? `consent ${action}` : 'consent',
      ...(isObj(list[2]) ? list[2] : {}),
      _gtag: { command, action },
    };
  }
  if (command === 'config') {
    return {
      event: 'config',
      ...(isObj(list[2]) ? list[2] : {}),
      _gtag: { command, target: list[1] },
    };
  }
  if (command === 'set') {
    const params = isObj(list[1])
      ? list[1]
      : typeof list[1] === 'string'
        ? { [list[1]]: list[2] }
        : {};
    return { event: 'set', ...params, _gtag: { command } };
  }
  return {
    event: command,
    _gtag: { command },
    ...(list.length > 1 ? { args: list.slice(1) } : {}),
  };
}
