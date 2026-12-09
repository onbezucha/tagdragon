// ─── TELEMETRY (Phase 2 — opt-in anonymous usage stats) ────────────────────
// Tracks feature usage counts. NEVER captures dataLayer content, URLs, or PII.
// Opt-in via first export modal. Local-only buffering in Phase 2 (no network).

import { savePanelSetting, loadPanelSetting } from '@/panel/utils/persistence';

export type TelemetryEvent =
  | 'export_markdown'
  | 'export_csv'
  | 'export_json'
  | 'export_audit_csv'
  | 'save_session'
  | 'load_session'
  | 'delete_session'
  | 'import_session'
  | 'compare_sessions';

export type TelemetryOptin = 'pending' | 'allowed' | 'denied';

// ─── STATE ─────────────────────────────────────────────────────────────────

const TELEMETRY_KEY = 'telemetry_optin';
const COUNTERS_KEY = 'telemetry_counters';

let _optin: TelemetryOptin = 'pending';
let _counters: Partial<Record<TelemetryEvent, number>> = {};
let _initialized = false;

/** Initialize telemetry — load opt-in decision and counter state from storage. */
export async function initTelemetry(): Promise<void> {
  if (_initialized) return;
  _initialized = true;
  const stored = await loadPanelSetting(TELEMETRY_KEY, 'pending');
  _optin = stored === 'allowed' || stored === 'denied' ? stored : 'pending';
  try {
    const countersJson = await loadPanelSetting(COUNTERS_KEY, '{}');
    const parsed = JSON.parse(countersJson) as Partial<Record<TelemetryEvent, number>>;
    _counters = parsed;
  } catch {
    _counters = {};
  }
}

export function getTelemetryOptin(): TelemetryOptin {
  return _optin;
}

export async function setTelemetryOptin(value: TelemetryOptin): Promise<void> {
  _optin = value;
  await savePanelSetting(TELEMETRY_KEY, value);
}

/** Increment counter for a feature event. Only effective when opted in. */
export async function trackEvent(event: TelemetryEvent): Promise<void> {
  if (_optin !== 'allowed') return;
  _counters[event] = (_counters[event] ?? 0) + 1;
  await savePanelSetting(COUNTERS_KEY, JSON.stringify(_counters));
}

/** Read all counters (for debugging or future export). */
export function getCounters(): Readonly<Partial<Record<TelemetryEvent, number>>> {
  return _counters;
}

/** Reset counters (e.g., on user request or weekly rollover). */
export async function resetCounters(): Promise<void> {
  _counters = {};
  await savePanelSetting(COUNTERS_KEY, '{}');
}

/**
 * Test-only escape hatch — reset internal state without touching storage.
 * Production code must NOT use this.
 */
export function _resetTelemetryForTests(): void {
  _optin = 'pending';
  _counters = {};
  _initialized = false;
}
