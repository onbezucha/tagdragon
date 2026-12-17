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
