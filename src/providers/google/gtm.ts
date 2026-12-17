import type { Provider } from '@/types/provider';
import { getParams } from '@/providers/url-parser';

export const gtm: Provider = {
  name: 'GTM',
  color: '#4285F4',
  // gtm.js (container), gtag/js (Google tag: GTM-, G-, AW-, DC-, GT- IDs) and /a? (preview)
  pattern: /googletagmanager\.com\/(?:gtm\.js|gtag\/js|a\?)/,

  parseParams(url: string, postBody: unknown): Record<string, string | undefined> {
    const p = getParams(url, postBody);

    const isPreview = /googletagmanager\.com\/a\?/.test(url);
    const kind = p.id?.startsWith('G-')
      ? 'GA4 tag'
      : p.id?.startsWith('AW-')
        ? 'Google Ads tag'
        : p.id?.startsWith('DC-')
          ? 'Floodlight tag'
          : p.id?.startsWith('GT-')
            ? 'Google tag'
            : 'Container';
    return {
      _eventName: isPreview ? 'Preview' : p.id ? `${kind} ${p.id}` : 'Container',
      'Container ID': p.id,
      'Preview Auth': p.gtm_auth,
      'Preview Env': p.gtm_preview,
      'Preview Cookies': p.gtm_cookies_win,
    };
  },
} as const;
