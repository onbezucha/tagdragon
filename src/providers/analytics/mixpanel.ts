import type { Provider } from '@/types/provider';
import { getParams } from '../url-parser';
import { titleCase, formatJsonValue, decodeBase64Utf8, batchLabel } from '../parse-helpers';

/**
 * Decode Mixpanel base64-encoded data parameter.
 */
function decodeMixpanelData(data: string | undefined): Record<string, unknown>[] {
  if (!data) return [];
  try {
    const decoded = JSON.parse(decodeBase64Utf8(data));
    return (Array.isArray(decoded) ? decoded : [decoded]).filter(
      (e): e is Record<string, unknown> => !!e && typeof e === 'object'
    );
  } catch {
    return [];
  }
}

export const mixpanel: Provider = {
  name: 'Mixpanel',
  color: '#7856FF',
  pattern: /mixpanel\.com\/(track|engage|import)/,
  parseParams(url: string, postRaw: unknown): Record<string, string | undefined> {
    const p = getParams(url, postRaw);
    const str = (v: unknown) => (v != null ? String(v) : undefined);

    // Base from URL params
    let eventName: string | undefined = p.event;
    let distinctId: string | undefined;
    let token: string | undefined;

    // Decode base64 data param
    const events = decodeMixpanelData(p.data);
    const decoded = events[0] ?? null;

    // Pass-through all properties from decoded JSON
    const result: Record<string, string | undefined> = {};

    if (decoded) {
      eventName = str(decoded.event) ?? eventName;
      const props = (decoded.properties as Record<string, unknown>) ?? {};
      distinctId = str(props.distinct_id);
      token = str(props.token);

      // All properties as flat pass-through
      for (const [key, value] of Object.entries(props)) {
        // Skip internal system params we already have explicitly
        if (key === 'distinct_id' || key === 'token') continue;

        // Remove $ prefix for cleaner display
        const displayKey = key.startsWith('$') ? key.slice(1) : key;
        result[titleCase(displayKey)] = formatJsonValue(value);
      }
    }

    // Core (always at the beginning)
    const core: Record<string, string | undefined> = {
      Event: eventName,
      _eventName: eventName,
      'Distinct ID': distinctId,
      Token: token,
    };

    const batch: Record<string, string | undefined> = {};
    if (events.length > 1) {
      batch['Events in request'] = events.map((e) => str(e.event) ?? '(no name)').join(', ');
      core._eventName = batchLabel(events.map((e) => str(e.event)));
    }

    return { ...core, ...batch, ...result };
  },
} as const;
