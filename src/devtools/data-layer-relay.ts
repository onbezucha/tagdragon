// ─── DATA LAYER RELAY ─────────────────────────────────────────────────────────
// Helpers to relay DataLayer messages from background port to the panel window.
// Buffers pushes that arrive before the panel window is ready, like panel-bridge
// does for network requests.

import { getPanelWindow } from './panel-bridge';
import type { DataLayerPush, DataLayerSource } from '@/types/datalayer';
import { detectEcommerceType } from '@/shared/ecommerce';
import { generateId } from '@/shared/id-gen';

import { SOURCE_DESCRIPTIONS } from '@/shared/datalayer-constants';
import { MAX_BUFFER } from '@/shared/constants';
let dlBuffer: DataLayerPush[] = [];

export function buildPush(msg: {
  source: DataLayerSource;
  sourceLabel?: string;
  pushIndex: number;
  timestamp: string;
  data: Record<string, unknown>;
  isReplay?: boolean;
}): DataLayerPush {
  return {
    id: generateId(),
    source: msg.source,
    sourceLabel: msg.sourceLabel ?? SOURCE_DESCRIPTIONS[msg.source] ?? msg.source,
    pushIndex: msg.pushIndex,
    timestamp: msg.timestamp,
    data: msg.data,
    cumulativeState: {},
    isReplay: msg.isReplay ?? false,
    _eventName: extractEventName(msg.data, msg.source),
    _ecommerceType: detectEcommerceType(msg.data),
  };
}

/**
 * Flush buffered pushes to the panel window.
 * Called by devtools/index.ts when panel.onShown fires.
 */
export function flushDataLayerBuffer(): void {
  if (!dlBuffer.length) return;
  const win = getPanelWindow();
  if (!win || win.closed) return;
  if (typeof win.receiveDataLayerPush !== 'function') return;
  const toFlush = dlBuffer;
  dlBuffer = [];
  for (const push of toFlush) {
    try {
      win.receiveDataLayerPush(push);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Send a DataLayer push to the panel window.
 * Buffers if the panel window is not yet available.
 */
export function sendDataLayerPushToPanel(msg: {
  source: DataLayerSource;
  sourceLabel?: string;
  pushIndex: number;
  timestamp: string;
  data: Record<string, unknown>;
  isReplay?: boolean;
}): void {
  const push = buildPush(msg);
  const win = getPanelWindow();
  if (!win || win.closed || typeof win.receiveDataLayerPush !== 'function') {
    // Panel not ready — buffer for later
    dlBuffer.push(push);
    if (dlBuffer.length > MAX_BUFFER) dlBuffer = dlBuffer.slice(-MAX_BUFFER);
    return;
  }
  try {
    win.receiveDataLayerPush(push);
  } catch {
    // Panel window threw — buffer it
    dlBuffer.push(push);
  }
}

/**
 * Send detected DataLayer sources to the panel window.
 */
export function sendDataLayerSourcesToPanel(
  sources: DataLayerSource[],
  labels: Record<string, string>
): void {
  const win = getPanelWindow();
  if (!win || win.closed) return;
  try {
    if (typeof win.receiveDataLayerSources === 'function') {
      win.receiveDataLayerSources(sources, labels as Record<DataLayerSource, string>);
    }
  } catch {
    // ignore
  }
}

export function extractEventName(
  data: Record<string, unknown>,
  source?: DataLayerSource
): string | undefined {
  if (typeof data['event'] === 'string') return data['event'];
  if (typeof data['eventName'] === 'string') return data['eventName'];
  if (typeof data['event_name'] === 'string') return data['event_name'];

  const str = (v: unknown): string | undefined =>
    typeof v === 'string' && v.trim() !== '' ? v : undefined;

  switch (source) {
    case 'segment': {
      // Wrapper shape: { _method: 'track'|'page'|'identify'|'group', name?, properties? }
      const method = str(data['_method']);
      const name = str(data['name']);
      if (method === 'track') return name ?? 'track';
      if (method === 'page') return name ? `page: ${name}` : 'page';
      return method;
    }
    case 'tealium': {
      const evt = str(data['tealium_event']);
      if (evt) return evt;
      const method = str(data['_method']);
      return method ? `utag.${method}` : 'utag.data';
    }
    case 'adobe': {
      // _satellite.track(rule, info) is wrapped as { _type: 'track', rule, info }
      if (data['_type'] === 'track') {
        const rule = str(data['rule']);
        return rule ? `_satellite.track: ${rule}` : '_satellite.track';
      }
      return str(data['@type']) ?? (data['data'] !== undefined ? 'data' : undefined);
    }
    case 'digitalData': {
      // W3C CEDDL: digitalData.event is an array of { eventInfo: { eventName } }
      const events = data['event'];
      if (Array.isArray(events) && events.length > 0) {
        const last = events[events.length - 1] as Record<string, unknown> | undefined;
        const info = last?.['eventInfo'] as Record<string, unknown> | undefined;
        const name = str(info?.['eventName']);
        if (name) return name;
      }
      return 'digitalData';
    }
    default:
      return undefined;
  }
}
