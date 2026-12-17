import { describe, it, expect } from 'vitest';
import { ga4 } from '@/providers/google/ga4';
import { mixpanel } from '@/providers/analytics/mixpanel';
import { aepWebSDK } from '@/providers/adobe/aep-websdk';
import { amplitude } from '@/providers/analytics/amplitude';
import { decodeBase64Utf8, batchLabel } from '@/providers/parse-helpers';

describe('GA4 batched events', () => {
  const url =
    'https://www.google-analytics.com/g/collect?v=2&tid=G-AAA&cid=1.2&sid=9&en=page_view&_et=10&dl=https%3A%2F%2Fx.cz%2F';
  const body =
    'en=scroll&epn.percent_scrolled=90&_et=5\r\nen=click&ep.link_url=https%3A%2F%2Fa.cz&_et=6';

  it('keeps the first event (URL) and lists the others separately', () => {
    const r = ga4.parseParams(url, body);
    expect(r['Event']).toBe('page_view');
    expect(r['Engagement']).toBe('10ms');
    expect(r['Events in request']).toBe('page_view, scroll, click');
    expect(r['#2 en']).toBe('scroll');
    expect(r['#2 epn.percent_scrolled']).toBe('90');
    expect(r['#3 ep.link_url']).toBe('https://a.cz');
    expect(r['ep.link_url']).toBeUndefined();
    expect(r._eventName).toBe('page_view +2');
  });

  it('when the URL has no event, the first body line is the first event', () => {
    const r = ga4.parseParams(
      'https://www.google-analytics.com/g/collect?v=2&tid=G-AAA&cid=1.2',
      'en=page_view&_et=1\r\nen=scroll'
    );
    expect(r['Event']).toBe('page_view');
    expect(r['#2 en']).toBe('scroll');
  });

  it('single event is unchanged', () => {
    const r = ga4.parseParams(url, null);
    expect(r._eventName).toBe('page_view');
    expect(r['Events in request']).toBeUndefined();
  });
});

describe('Mixpanel', () => {
  it('decodes UTF-8 (Czech diacritics) and lists batched events', () => {
    const json = JSON.stringify([
      {
        event: 'Zobrazení produktu',
        properties: { distinct_id: 'u1', token: 't', name: 'Příliš žluťoučký kůň' },
      },
      { event: 'second', properties: {} },
    ]);
    const b64 = Buffer.from(json, 'utf8').toString('base64');
    const r = mixpanel.parseParams(
      'https://api-js.mixpanel.com/track/',
      'data=' + encodeURIComponent(b64)
    );
    expect(r['Event']).toBe('Zobrazení produktu');
    expect(r['Name']).toBe('Příliš žluťoučký kůň');
    expect(r['Events in request']).toBe('Zobrazení produktu, second');
    expect(r._eventName).toBe('Zobrazení produktu +1');
  });
  it('base64 helper handles url-safe and unpadded input', () => {
    const b64 = Buffer.from('žluťoučký??>>', 'utf8').toString('base64url');
    expect(decodeBase64Utf8(b64)).toBe('žluťoučký??>>');
    expect(batchLabel([undefined, 'a', 'b'])).toBe('a +1');
  });
});

describe('Adobe Web SDK', () => {
  it('lists batched events and reads XDM-native analytics fields', () => {
    const payload = {
      events: [
        {
          xdm: {
            eventType: 'web.webpagedetails.pageViews',
            web: { webPageDetails: { name: 'Home', URL: 'https://x.cz/' } },
            _experience: {
              analytics: {
                customDimensions: { eVars: { eVar1: 'a' }, props: { prop2: 'b' } },
                event1to100: { event5: { value: 1 }, event6: { value: 9 } },
              },
            },
          },
        },
        { xdm: { eventType: 'web.webinteraction.linkClicks' } },
      ],
    };
    const r = aepWebSDK.parseParams(
      'https://edge.adobedc.net/ee/v2/interact?configId=abc',
      JSON.stringify(payload)
    );
    expect(r['Page name']).toBe('Home');
    expect(r['eVar1']).toBe('a');
    expect(r['prop2']).toBe('b');
    expect(r['Events']).toBe('event5,event6=9');
    expect(r['Events in request']).toBe(
      'web.webpagedetails.pageViews, web.webinteraction.linkClicks'
    );
    expect(r._eventName).toBe('web.webpagedetails.pageViews +1');
  });
});

describe('Amplitude batch', () => {
  it('labels batches', () => {
    const body = JSON.stringify({
      api_key: 'k',
      events: [{ event_type: 'a' }, { event_type: 'b' }],
    });
    const r = amplitude.parseParams('https://api2.amplitude.com/2/httpapi', body);
    expect(r._eventName).toBe('a +1');
    expect(r['Events in request']).toBe('a, b');
  });
});

import { adobeAA } from '@/providers/adobe/analytics';

describe('Adobe Analytics context data and demdex', () => {
  it('parses real `c.` … `.c` wrapped context data with nested namespaces', () => {
    const u =
      'https://x.sc.omtrdc.net/b/ss/rs1/1/JS-2.22.0/s123?AQB=1&pageName=home&c.&a.&activitymap.&page=Home&link=Buy&.activitymap&.a&my.&foo=bar&.my&.c&cc=EUR&vid=cust1&xact=T1&c1=p1&AQE=1';
    const r = adobeAA.parseParams(u, null);
    expect(JSON.parse(r['Context data'] as string)).toEqual({
      'a.activitymap.page': 'Home',
      'a.activitymap.link': 'Buy',
      'my.foo': 'bar',
    });
    expect(r['Currency']).toBe('EUR');
    expect(r['Customer visitor ID']).toBe('cust1');
    expect(r['Transaction ID']).toBe('T1');
    expect(r['prop1']).toBe('p1');
  });

  it('demdex /event is not shown as an Analytics page view', () => {
    const r = adobeAA.parseParams('https://dpm.demdex.net/event?d_orgid=ABC%40AdobeOrg', null);
    expect(r['Hit type']).toBe('Audience Manager');
    expect(r._eventName).toBe('Audience Manager event');
    const ibs = adobeAA.parseParams('https://dpm.demdex.net/ibs:dpid=1&dpuuid=u1', null);
    expect(ibs._eventName).toBe('Partner ID sync');
    expect(ibs['Partner ID']).toBe('1');
  });
});

import { criteo } from '@/providers/marketing/criteo';

describe('Criteo OneTag packed events', () => {
  it('decodes p0..pN', () => {
    const r = criteo.parseParams(
      'https://sslwidget.criteo.com/event?a=1234&v=5.23.0&p0=e%3Dexd%26site_type%3Dd&p1=e%3Dvp%26p%3DABC&p2=e%3Ddis&adce=1',
      null
    );
    expect(r['Account']).toBe('1234');
    expect(r['Event']).toBe('viewItem');
    expect(r['Events in request']).toBe('extraData, viewItem, display');
    expect(r['#2 viewItem: p']).toBe('ABC');
    expect(r._eventName).toBe('viewItem +2');
  });
});

import { matchProvider } from '@/providers';
import { metaPixel } from '@/providers/meta/pixel';
import { validatePush, PRESET_RULES } from '@/panel/datalayer/utils/validator';
import { buildPush } from '@/devtools/data-layer-relay';

describe('GA4 consent / items decoding and pattern', () => {
  it('decodes gcs and item params, matches ?rcb=…&v=2 first-party paths', () => {
    const u =
      'https://www.example.cz/metrics/gs/g/collect?rcb=1&v=2&tid=G-A&en=purchase&gcs=G110&pr1=id123~nmShirt~pr19.9~qt2~caApparel';
    expect(matchProvider(u)?.name).toBe('GA4');
    const r = ga4.parseParams(u, null);
    expect(r['Consent (decoded)']).toBe('ad_storage granted, analytics_storage denied');
    expect(r['Item 1']).toBe(
      'item_id=123, item_name=Shirt, price=19.9, quantity=2, item_category=Apparel'
    );
    expect(ga4.parseParams(u.replace('G110', 'G1--'), null)['Consent (decoded)']).toBe(
      'ad_storage not set, analytics_storage not set'
    );
  });
});

describe('Meta advanced matching', () => {
  it('shows ud[...] fields', () => {
    const r = metaPixel.parseParams(
      'https://www.facebook.com/tr/?id=1&ev=Lead&ud[em]=abc&ud[ph]=def&a=tmgoogletagmanager',
      null
    );
    expect(r['User data: Email']).toBe('abc');
    expect(r['User data: Phone']).toBe('def');
    expect(r['Agent / partner']).toBe('tmgoogletagmanager');
  });
});

describe('GA4 purchase validation no longer flags correct pushes', () => {
  const rules = PRESET_RULES.filter((r) => r.enabled);
  const mk = (data: Record<string, unknown>) =>
    buildPush({ source: 'gtm', pushIndex: 1, timestamp: new Date().toISOString(), data });

  it('correct GA4 purchase has no errors', () => {
    const push = mk({
      event: 'purchase',
      ecommerce: {
        transaction_id: 'T1',
        value: 39.8,
        currency: 'EUR',
        items: [{ item_id: 'a', item_name: 'x', price: 19.9, quantity: 2 }],
      },
    });
    expect(validatePush(push, rules).filter((r) => r.severity === 'error')).toEqual([]);
  });

  it('gtag-style flat purchase is accepted too', () => {
    const push = mk({
      event: 'purchase',
      transaction_id: 'T1',
      value: 5,
      currency: 'EUR',
      items: [{ item_id: 'a' }],
      _gtag: { command: 'event' },
    });
    expect(validatePush(push, rules).filter((r) => r.severity === 'error')).toEqual([]);
  });

  it('missing transaction_id is still an error', () => {
    const push = mk({ event: 'purchase', ecommerce: { value: 1, currency: 'EUR', items: [{}] } });
    expect(validatePush(push, rules).some((r) => r.severity === 'error')).toBe(true);
  });
});

import { mparticle } from '@/providers/cdp/mparticle';
import { splitIo } from '@/providers/abtesting/split-io';
import { braze } from '@/providers/engagement/braze';

describe('other batch providers', () => {
  it('mParticle, Split, Braze label batches', () => {
    expect(
      mparticle.parseParams(
        'https://nativesdks.mparticle.com/v2/key/events',
        JSON.stringify({ events: [{ data: { event_name: 'a' } }, { data: { event_name: 'b' } }] })
      )._eventName
    ).toBe('a +1');
    expect(
      splitIo.parseParams(
        'https://events.split.io/api/events/bulk',
        JSON.stringify([{ eventTypeId: 'x' }, { eventTypeId: 'y' }])
      )._eventName
    ).toBe('x +1');
    expect(
      braze.parseParams(
        'https://sdk.iad-01.braze.com/api/v3/data',
        JSON.stringify({ events: [{ name: 'p' }, { name: 'q' }] })
      )._eventName
    ).toBe('p +1');
  });
});

import { tiktokPixel } from '@/providers/marketing/tiktok';

describe('TikTok pixel (format captured live from analytics.tiktok.com, lib 2.2.1)', () => {
  it('reads pixel code from context.pixel.code and labels diagnostics', () => {
    const ev = JSON.stringify({
      event: 'ViewContent',
      event_id: 'e1',
      timestamp: '2026-12-17T10:53:39.276Z',
      context: {
        user: { anonymous_id: 'anon' },
        pixel: { code: 'CTEST' },
        page: { url: 'https://x.cz/', referrer: '' },
        library: { name: 'pixel.js', version: '2.2.1' },
      },
      properties: { content_id: 'sku1', value: 12.5, currency: 'EUR' },
    });
    const r = tiktokPixel.parseParams('https://analytics.tiktok.com/api/v2/pixel', ev);
    expect(r['Pixel Code']).toBe('CTEST');
    expect(r['Event ID']).toBe('e1');
    expect(r['Anonymous ID']).toBe('anon');
    expect(r._eventName).toBe('ViewContent');
    const mon = tiktokPixel.parseParams(
      'https://analytics.tiktok.com/api/v2/monitor',
      JSON.stringify({ metric_name: 'init_end', pixel_code: 'CTEST' })
    );
    expect(mon._eventName).toBe('Diagnostics: init_end');
    const act = tiktokPixel.parseParams(
      'https://analytics.tiktok.com/api/v2/pixel/act',
      JSON.stringify({ action: 'Metadata', context: { pixel: { code: 'CTEST' } } })
    );
    expect(act._eventName).toBe('Metadata');
  });
});
