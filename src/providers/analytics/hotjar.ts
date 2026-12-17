import type { Provider } from '@/types/provider';
import { getParams } from '../url-parser';

export const hotjar: Provider = {
  name: 'Hotjar',
  color: '#FF3C00',
  pattern: /hotjar\.(?:com|io)\/(?:h\.js|hjboot|hj\.|api\/v|c\/hotjar-)|\.hotjar\.io\//,

  parseParams(url: string): Record<string, string | undefined> {
    const p = getParams(url);
    const path = url.split('?')[0];
    const typeMatch = url.match(/hotjar\.(?:com|io)\/([^?/]+)/);
    const lastSegment = path.split('/').filter(Boolean).pop() ?? '';

    // Site ID: query (?hjid=), REST path (/sites/1234567/...) or script name (hotjar-1234567.js)
    const siteId =
      p.hjid ||
      p.siteId ||
      path.match(/\/sites\/(\d+)/)?.[1] ||
      path.match(/\/hotjar-(\d+)\.js/)?.[1];

    let label = typeMatch?.[1];
    if (/hotjar\.(?:com|io)\/api\/v/.test(path)) label = lastSegment;
    else if (path.includes('hjboot')) label = 'Boot';
    else if (/hotjar\.com\/(h\.js|hj\.|c\/hotjar-)/.test(path)) label = 'Script';
    else if (/\.hotjar\.io\//.test(path)) label = lastSegment || label;

    const result: Record<string, string | undefined> = {
      'Site ID': siteId,
      'Request Type': typeMatch?.[1],
    };
    result._eventName = label;

    return result;
  },
} as const;
