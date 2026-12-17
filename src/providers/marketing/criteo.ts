import type { Provider } from '@/types/provider';
import { getParams } from '../url-parser';
import { parsePostBodyJson, batchLabel } from '../parse-helpers';

// OneTag event codes (p0=e%3Dvp%26…). Unknown codes are shown as-is.
const EVENT_CODES: Record<string, string> = {
  vh: 'viewHome',
  vp: 'viewItem',
  vl: 'viewList',
  vb: 'viewBasket',
  vs: 'viewSearch',
  exd: 'extraData',
  dis: 'display',
};

export const criteo: Provider = {
  name: 'Criteo',
  color: '#F5821F',
  pattern: /dis\.criteo\.com|sslwidget\.criteo\.com|static\.criteo\.net/,
  parseParams(url: string, postBody: unknown): Record<string, string | undefined> {
    const p = getParams(url, postBody);
    const body = parsePostBodyJson(postBody);
    const str = (v: unknown) => (v != null ? String(v) : undefined);

    const result: Record<string, string | undefined> = {
      Account: p.a ?? str(body.a),
      Event: p.e ?? str(body.e),
    };

    // E-commerce
    if (p.item) result['Product IDs'] = p.item;
    if (p.price) result['Price'] = p.price;
    if (p.id) result['Transaction ID'] = p.id;
    if (p.quantity) result['Quantity'] = p.quantity;
    if (p.zip) result['Zip Code'] = p.zip;

    // JSON body data
    if (body?.customer_email) result['Email (hashed)'] = str(body.customer_email);

    // dp params pass-through
    for (const [key, value] of Object.entries(p)) {
      if (key.startsWith('dp.') && value) {
        result[key] = value;
      }
    }

    // OneTag packs each event into p0, p1, … as an encoded query string
    // (e.g. p0=e%3Dvp%26p%3DSKU1 → { e: 'vp', p: 'SKU1' }).
    const packed = Object.keys(p)
      .filter((k) => /^p\d+$/.test(k) && p[k].includes('='))
      .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))
      .map((k) => getParams('?' + p[k]));
    if (packed.length > 0) {
      const names = packed.map((ev) => (ev.e ? (EVENT_CODES[ev.e] ?? ev.e) : undefined));
      const main = packed.findIndex((ev) => ev.e && ev.e !== 'exd' && ev.e !== 'dis');
      const first = main === -1 ? 0 : main;
      result['Event'] = names[first];
      result['Events in request'] = names.map((n) => n ?? '(no event)').join(', ');
      packed.forEach((ev, i) => {
        for (const [key, value] of Object.entries(ev)) {
          if (key === 'e' || !value) continue;
          result[`#${i + 1} ${names[i] ?? 'event'}: ${key}`] = value;
        }
      });
      result._eventName = batchLabel([names[first], ...names.filter((_, i) => i !== first)]);
      return result;
    }

    result._eventName = p.e ?? str(body.e);

    return result;
  },
} as const;
