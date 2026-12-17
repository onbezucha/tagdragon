import type { Provider } from '@/types/provider';
import { getParams, postBodyToString } from '@/providers/url-parser';
import { batchLabel } from '@/providers/parse-helpers';

/**
 * `gcs=G1xy` — x: ad_storage, y: analytics_storage (1 = granted, 0 = denied, `-` = not set).
 */
function decodeGcs(gcs: string | undefined): string | undefined {
  const m = gcs?.match(/^G1([01-])([01-])/);
  if (!m) return undefined;
  const label = (v: string) => (v === '1' ? 'granted' : v === '0' ? 'denied' : 'not set');
  return `ad_storage ${label(m[1])}, analytics_storage ${label(m[2])}`;
}

const ITEM_KEYS: Record<string, string> = {
  id: 'item_id',
  nm: 'item_name',
  br: 'item_brand',
  ca: 'item_category',
  ca2: 'item_category2',
  ca3: 'item_category3',
  ca4: 'item_category4',
  ca5: 'item_category5',
  va: 'item_variant',
  pr: 'price',
  qt: 'quantity',
  cp: 'coupon',
  ds: 'discount',
  lp: 'index',
  li: 'item_list_id',
  ln: 'item_list_name',
  af: 'affiliation',
  lo: 'location_id',
};

/**
 * Item parameter `prN=id123~nmShirt~pr19.9~qt2` → `item_id=123, item_name=Shirt, price=19.9, quantity=2`.
 */
function decodeItem(value: string): string {
  return value
    .split('~')
    .map((token) => {
      const two = token.slice(0, 2);
      const three = token.slice(0, 3);
      if (ITEM_KEYS[three] && /^ca\d/.test(three)) return `${ITEM_KEYS[three]}=${token.slice(3)}`;
      if (ITEM_KEYS[two]) return `${ITEM_KEYS[two]}=${token.slice(2)}`;
      return token;
    })
    .join(', ');
}

export const ga4: Provider = {
  name: 'GA4',
  color: '#E8710A',
  // Matches standard GA4, analytics.google.com, and server-side GTM custom domains (v=2 = GA4 Measurement Protocol)
  pattern:
    /google-analytics\.com\/g\/collect|analytics\.google\.com\/g\/collect|\/g\/collect\?(?:[^#]*&)?v=2(?:&|$)/,

  parseParams(url: string, postBody: unknown): Record<string, string | undefined> {
    // GA4 batches several events into one request: the URL carries the shared
    // parameters (and the first event), further events are POST body lines
    // (`en=scroll&ep.x=1\r\nen=click&…`). Parse every line on its own — merging them
    // into one map would overwrite the first event with the last.
    const urlParams = getParams(url, null);
    const bodyText = postBodyToString(postBody);
    const lines = bodyText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.includes('='))
      .map((l) => getParams('?' + l));
    // URL has no event name → the first body line is the first event
    const urlHasEvent = urlParams.en !== undefined;
    const p = urlHasEvent || lines.length === 0 ? urlParams : { ...urlParams, ...lines[0] };
    const extraEvents = urlHasEvent ? lines : lines.slice(1);

    const decoded: Record<string, string | undefined> = {
      // Hit Info
      Event: p.en,
      _eventName: p.en,
      'Session ID': p.sid,
      'Session Count': p.sct,
      'Session Engaged': p.seg,
      'Hit Sequence': p._s,
      Engagement: p._et && Number(p._et) > 0 ? `${p._et}ms` : undefined,
      // User & Session
      'Client ID': p.cid,
      'User ID': p.uid,
      ECID: p.ecid,
      // Page & Content
      Page: p.dl ?? p.dp,
      'Page title': p.dt,
      Referrer: p.dr,
      // Measurement
      'Measurement ID': p.tid,
      'GTM Version': p.gtm,
      // Consent & Privacy
      'Consent State': p.gcs,
      'Consent (decoded)': decodeGcs(p.gcs),
      'Consent Defaults': p.gcd,
      'Non-personalized Ads': p.npa,
      'DMA Compliance': p.dma,
      'DMA Consent': p.dma_cps,
      // Ecommerce
      Currency: p.cu,
      // Device & Browser
      'Screen Resolution': p.sr,
      'User Language': p.ul,
    };

    // Dynamic parameters — forwarded with prefix intact so categorizer prefixMatch works
    for (const [key, value] of Object.entries(p)) {
      // Event parameters: ep.item_name, epn.value, etc.
      if ((key.startsWith('ep.') && key.length > 3) || (key.startsWith('epn.') && key.length > 4)) {
        decoded[key] = value;
      }
      // User properties: up.*, upn.*
      else if (
        (key.startsWith('up.') && key.length > 3) ||
        (key.startsWith('upn.') && key.length > 4)
      ) {
        decoded[key] = value;
      }
      // Product-scoped: pr1, pr1id, pr1nm, etc.
      else if (key.length > 2 && /^pr\w/.test(key)) {
        decoded[key] = value;
        if (/^pr\d+$/.test(key)) decoded[`Item ${key.slice(2)}`] = decodeItem(value);
      }
    }

    // Campaign attribution IDs
    if (p.gclid) decoded['gclid'] = p.gclid;
    if (p.dclid) decoded['dclid'] = p.dclid;
    if (p.gbraid) decoded['gbraid'] = p.gbraid;
    if (p.wbraid) decoded['wbraid'] = p.wbraid;
    if (p.srsltid) decoded['srsltid'] = p.srsltid;

    // Debug
    if (p._dbg) decoded['_dbg'] = p._dbg;
    if (p.fid) decoded['fid'] = p.fid;

    // Additional events batched into the same request
    if (extraEvents.length > 0) {
      decoded['Events in request'] = [p.en, ...extraEvents.map((e) => e.en)]
        .map((n) => n ?? '(no name)')
        .join(', ');
      extraEvents.forEach((ev, i) => {
        const n = i + 2;
        for (const [key, value] of Object.entries(ev)) {
          decoded[`#${n} ${key}`] = value;
        }
      });
      decoded._eventName = batchLabel([p.en, ...extraEvents.map((e) => e.en)]);
    }

    return decoded;
  },
} as const;
