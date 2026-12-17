import type { Provider } from '@/types/provider';
import { getParams } from '../url-parser';

export const hotjar: Provider = {
  name: 'Hotjar',
  color: '#FF3C00',
  pattern: /hotjar\.com\/(h\.js|hjboot|hj\.|api\/v)/,

  parseParams(url: string): Record<string, string | undefined> {
    const p = getParams(url);
    const typeMatch = url.match(/hotjar\.com\/([^?/]+)/);
    const path = url.split('?')[0];
    const lastSegment = path.split('/').filter(Boolean).pop() ?? '';
    let label = typeMatch?.[1];
    if (/hotjar\.com\/api\/v/.test(path)) label = lastSegment;
    else if (path.includes('hjboot')) label = 'Boot';
    else if (/hotjar\.com\/(h\.js|hj\.)/.test(path)) label = 'Script';
    const result: Record<string, string | undefined> = {
      'Site ID': p.hjid || p.siteId,
      'Request Type': typeMatch?.[1],
    };
    result._eventName = label;

    return result;
  },
} as const;
