import { describe, it, expect } from 'vitest';
import { gtm } from '@/providers/google/gtm';
import { adobeECID } from '@/providers/adobe/ecid';
import { adobeTarget } from '@/providers/adobe/target';
import { adobeLaunchChina } from '@/providers/adobe/launch-china';

describe('row event labels for providers without a native event name', () => {
  it('GTM shows the container', () => {
    const r = gtm.parseParams('https://www.googletagmanager.com/gtm.js?id=GTM-ABC123', null);
    expect(r._eventName).toBe('Container GTM-ABC123');
  });

  it('ECID shows ID sync', () => {
    expect(adobeECID.parseParams('https://dpm.demdex.net/id?d_mid=1', null)._eventName).toBe(
      'ID sync'
    );
  });

  it('Target lists mbox names, falls back to Delivery', () => {
    const body = { request: { execute: { mboxes: [{ name: 'home-hero' }, { name: 'cart' }] } } };
    expect(
      adobeTarget.parseParams('https://x.tt.omtrdc.net/rest/v1/delivery?client=x', body)._eventName
    ).toBe('home-hero, cart');
    expect(
      adobeTarget.parseParams('https://x.tt.omtrdc.net/rest/v1/delivery?client=x', {})._eventName
    ).toBe('Delivery');
  });

  it('Launch CN shows Library load', () => {
    expect(
      adobeLaunchChina.parseParams('https://assets.adobedc.cn/launch-ENabc123.min.js')._eventName
    ).toBe('Library load');
  });
});
