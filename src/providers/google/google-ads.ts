import type { Provider } from '@/types/provider';
import { getParams } from '@/providers/url-parser';

export const googleAds: Provider = {
  name: 'Google Ads',
  color: '#4285F4',
  // Matches same endpoints as Omnibug — /pagead/conversion and /pagead/viewthroughconversion
  // Must be before DoubleClick provider (more specific pattern).
  // Also the Google tag's conversion/remarketing endpoint `/ccm/collect` (www.google.com or a
  // first-party path such as /metrics/gs/ccm/collect) and `/pagead/1p-conversion/`.
  pattern:
    /(googleads\.g\.doubleclick\.net|www\.googleadservices\.com)\/pagead\/(viewthroughconversion|conversion)|\/ccm\/collect(?:\?|$)|\/pagead\/1p-conversion\//,

  parseParams(url: string, postBody: unknown): Record<string, string | undefined> {
    const p = getParams(url, postBody);

    const conversionIdMatch = url.match(/\/(viewthroughconversion|conversion)\/(\d+)/);
    const conversionId = conversionIdMatch?.[2];
    const convType = conversionIdMatch?.[1];
    const isCcm = /\/ccm\/collect(?:\?|$)/.test(url);
    const conversionType = isCcm
      ? 'Google tag (ccm)'
      : convType === 'viewthroughconversion'
        ? 'View-through'
        : 'Click-through';

    let eventName = p.en;

    // Parse e-commerce fields from the semicolon-delimited `data` parameter
    // Format: event=cart;ecomm_totalvalue=1190;ecomm_prodid=SKU1,SKU2;ecomm_pagetype=cart
    let ecommTotalvalue: string | undefined;
    let ecommProdid: string | undefined;
    let ecommPagetype: string | undefined;

    if (p.data) {
      const dataParts = p.data.split(';');
      for (const part of dataParts) {
        const eqIndex = part.indexOf('=');
        if (eqIndex === -1) continue;
        const key = part.substring(0, eqIndex);
        const value = part.substring(eqIndex + 1);
        switch (key) {
          case 'event':
            eventName = value;
            break;
          case 'ecomm_totalvalue':
            ecommTotalvalue = value;
            break;
          case 'ecomm_prodid':
            ecommProdid = value;
            break;
          case 'ecomm_pagetype':
            ecommPagetype = value;
            break;
        }
      }
    }

    const result: Record<string, string | undefined> = {
      'Conversion ID': conversionId ?? p.tid,
      'Conversion Label': p.label,
      'Conversion Type': conversionType,
      Event: eventName,
      _eventName: eventName,
      'Conversion Value': p.value ?? ecommTotalvalue,
      Currency: p.currency_code ?? p.currency,
      'Transaction ID': p.order_id ?? p.transaction_id,
      'Page Title': p.tiba,
      'Page URL': p.url,
      Referrer: p.ref,
      'Google Click ID': p.gclid,
      wbraid: p.wbraid,
      gbraid: p.gbraid,
      'GTM Container': p.gtm,
      'Advertiser User ID': p.auid,
      'Consent State': p.gcs,
      'Consent Details': p.gcd,
      'Non-Personalized': p.npa,
      'DMA Compliance': p.dma,
      'DMA Consent': p.dma_cps,
      'Cookie Present': p.ct_cookie_present,
      'E-Commerce Value': ecommTotalvalue,
      'Product IDs': ecommProdid,
      'E-Commerce Type': ecommPagetype,
    };

    // `/ccm/collect` carries the page URL in `dl` and event parameters as ep.* / epn.*
    if (isCcm) {
      result['Page URL'] = result['Page URL'] ?? p.dl;
      result['Google Data ID'] = p.gdid;
      for (const [key, value] of Object.entries(p)) {
        if ((key.startsWith('ep.') || key.startsWith('epn.')) && value) result[key] = value;
      }
    }
    return result;
  },
} as const;
