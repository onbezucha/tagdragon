import type { Provider } from '@/types/provider';
import { getParams } from '../url-parser';

/**
 * Lytics (acquired by Contentstack, December 2024)
 * Continues to operate under the Lytics brand. Endpoints unchanged.
 */
export const lytics: Provider = {
  name: 'Lytics',
  color: '#6C3FEE',
  pattern: /c\.lytics\.io/,

  parseParams(url: string, postBody: unknown): Record<string, string | undefined> {
    const p = getParams(url, postBody);
    const result: Record<string, string | undefined> = {
      Event: p.event,
      'User ID': p.uid,
      URL: p.url,
      'Client ID': p.cid,
    };
    result._eventName = p.event;
    return result;
  },
} as const;
