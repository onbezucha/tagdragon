import { describe, it, expect } from 'vitest';
import { matchProvider } from '@/providers';
import { googleAds } from '@/providers/google/google-ads';
import { optimizely } from '@/providers/abtesting/optimizely';
import { hotjar } from '@/providers/analytics/hotjar';

describe('endpoints found missing by the v2.0 parsing audit', () => {
  it('Google tag /ccm/collect (first-party path too) → Google Ads', () => {
    const urls = [
      'https://www.alza.cz/metrics/gs/ccm/collect?rcb=10&tid=AW-1035055726&en=page_view&dl=https%3A%2F%2Fwww.alza.cz%2F&gcs=G100&gcd=13p3pPp2p5l1',
      'https://www.google.com/ccm/collect?en=page_view&tid=DC-1',
    ];
    for (const u of urls) expect(matchProvider(u)?.name).toBe('Google Ads');
    const r = googleAds.parseParams(urls[0], null);
    expect(r['Conversion ID']).toBe('AW-1035055726');
    expect(r['Conversion Type']).toBe('Google tag (ccm)');
    expect(r['Consent State']).toBe('G100');
    expect(r['Page URL']).toBe('https://www.alza.cz/');
    expect(r['Event']).toBe('page_view');
  });

  it('Braze EU and us-10 clusters', () => {
    for (const u of [
      'https://sdk.fra-01.braze.eu/api/v3/data',
      'https://sdk.fra-02.braze.eu/api/v3/data',
      'https://sdk.us-10.braze.com/api/v3/data',
      'https://sdk.iad-06.braze.com/api/v3/data',
    ])
      expect(matchProvider(u)?.name).toBe('Braze');
  });

  it('Optimizely Event API v1 body', () => {
    const url = 'https://logx.optimizely.com/v1/events';
    expect(matchProvider(url)?.name).toBe('Optimizely');
    const body = JSON.stringify({
      account_id: '1234',
      visitors: [
        {
          visitor_id: 'v1',
          snapshots: [
            {
              decisions: [{ campaign_id: 'c', experiment_id: 'e', variation_id: 'x' }],
              events: [{ key: 'add_to_cart', entity_id: '1', type: 'add_to_cart' }],
            },
          ],
        },
      ],
    });
    const r = optimizely.parseParams(url, body);
    expect(r['Account ID']).toBe('1234');
    expect(r['Visitor ID']).toBe('v1');
    expect(r['Events']).toBe('add_to_cart');
    expect(r._eventName).toBe('add_to_cart');
  });

  it('Hotjar: Site ID from path, .hotjar.io hosts and script load', () => {
    const rest = 'https://in.hotjar.com/api/v2/client/sites/1234567/visit-data?sv=7';
    expect(hotjar.parseParams(rest)['Site ID']).toBe('1234567');
    const script = 'https://static.hotjar.com/c/hotjar-1234567.js?sv=7';
    expect(matchProvider(script)?.name).toBe('Hotjar');
    expect(hotjar.parseParams(script)).toMatchObject({
      'Site ID': '1234567',
      _eventName: 'Script',
    });
    expect(matchProvider('https://vc.hotjar.io/x')?.name).toBe('Hotjar');
  });

  it('Sklik sem.seznam.cz/rtgconv', () => {
    expect(matchProvider('https://sem.seznam.cz/rtgconv')?.name).toBe('Sklik');
  });
});
