import type { Provider } from '@/types/provider';
import { getParams } from '../url-parser';
import { parsePostBodyJson, formatJsonValue, batchLabel } from '../parse-helpers';

export const braze: Provider = {
  name: 'Braze',
  color: '#FF9900',
  pattern: /sdk\.(?:iad|fra|us)-\d+\.braze\.(?:com|eu)|dev\.appboy\.com|sdk\.braze\.com/,

  parseParams(url: string, postBody: unknown): Record<string, string | undefined> {
    const p = getParams(url, postBody);
    let eventName: string | undefined;
    const body = parsePostBodyJson(postBody);
    try {
      const events = body.events as Array<Record<string, unknown>> | undefined;
      if (Array.isArray(events) && events.length > 0) {
        eventName = events[0].name as string | undefined;
      }
      if (!eventName) {
        eventName = (body.event_name ?? body.name) as string | undefined;
      }
    } catch {
      /* ignore */
    }

    const result: Record<string, string | undefined> = {
      'App ID': p.app_id,
      Event: eventName ?? p.event_name ?? p.name,
      'User ID': p.external_user_id,
      'Session ID': p.session_id,
      'SDK Version': p.sdk_version,
    };

    // Event properties
    if (Array.isArray(body.events) && body.events.length > 0) {
      const props = body.events[0].properties as Record<string, unknown> | undefined;
      if (props) {
        for (const [key, value] of Object.entries(props)) {
          if (key.startsWith('ep_')) {
            result[`ep.${key.slice(3)}`] = formatJsonValue(value);
          } else {
            result[`ep.${key}`] = formatJsonValue(value);
          }
        }
      }
    }

    if (Array.isArray(body.events) && body.events.length > 1) {
      const names = (body.events as Array<Record<string, unknown>>).map(
        (e) => e.name as string | undefined
      );
      result['Events in request'] = names.map((n) => n ?? '(no name)').join(', ');
      result._eventName = batchLabel(names);
    } else {
      result._eventName = eventName ?? p.event_name ?? p.name;
    }

    return result;
  },
} as const;
