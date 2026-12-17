import { describe, it, expect } from 'vitest';
import { wrapArrayPush, normalizeGtagArguments, isArgumentsObject } from '@/content/wrap-push';

describe('wrapArrayPush', () => {
  it('delegates to the currently installed push (GTM-style override keeps working)', () => {
    const dl: unknown[] = [];
    const processed: unknown[] = [];
    const nativePush = dl.push;
    // GTM replaces push with a function that processes each message
    dl.push = function (...args: unknown[]) {
      const r = nativePush.apply(dl, args as never);
      processed.push(...args);
      return r;
    };
    const seen: Array<[unknown, number]> = [];
    wrapArrayPush(dl, (arg, i) => seen.push([arg, i]));

    dl.push({ event: 'a' }, { event: 'b' });

    expect(processed).toEqual([{ event: 'a' }, { event: 'b' }]);
    expect(seen).toEqual([
      [{ event: 'a' }, 0],
      [{ event: 'b' }, 1],
    ]);
    expect(dl).toHaveLength(2);
  });

  it('returns the original return value and survives a throwing observer', () => {
    const dl: unknown[] = [1];
    wrapArrayPush(dl, () => {
      throw new Error('boom');
    });
    expect(dl.push('x')).toBe(2);
    expect(Array.from(dl)).toEqual([1, 'x']);
  });

  it('goes quiet when isActive() turns false (older generation) but still pushes', () => {
    const dl: unknown[] = [];
    let active = true;
    const seen: unknown[] = [];
    wrapArrayPush(
      dl,
      (a) => seen.push(a),
      () => active
    );
    dl.push(1);
    active = false;
    dl.push(2);
    expect(seen).toEqual([1]);
    expect(Array.from(dl)).toEqual([1, 2]);
  });
});

describe('normalizeGtagArguments', () => {
  function args(..._a: unknown[]): IArguments {
    // eslint-disable-next-line prefer-rest-params
    return arguments;
  }

  it('detects Arguments objects', () => {
    expect(isArgumentsObject(args('a'))).toBe(true);
    expect(isArgumentsObject({ 0: 'a' })).toBe(false);
  });

  it('names consent commands "consent default" / "consent update"', () => {
    const r = normalizeGtagArguments(args('consent', 'default', { ad_storage: 'denied' }));
    expect(r).toMatchObject({
      event: 'consent default',
      ad_storage: 'denied',
      _gtag: { command: 'consent', action: 'default' },
    });
  });

  it('flattens event params next to the event name', () => {
    const r = normalizeGtagArguments(args('event', 'purchase', { value: 5, currency: 'EUR' }));
    expect(r).toMatchObject({ event: 'purchase', value: 5, currency: 'EUR' });
  });

  it('handles config and set', () => {
    expect(normalizeGtagArguments(args('config', 'G-1', { send_page_view: false }))).toMatchObject({
      event: 'config',
      _gtag: { command: 'config', target: 'G-1' },
    });
    expect(normalizeGtagArguments(args('set', 'url_passthrough', true))).toMatchObject({
      event: 'set',
      url_passthrough: true,
    });
  });
});
