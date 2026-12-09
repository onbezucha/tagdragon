// ─── TELEMETRY TESTS (F12, stabilization audit) ─────────────────────────────
// Covers the opt-in FSM: pending → allowed/denied, counter gating
// (only counted when opted in), persistence round-trips, corrupt data.

import { describe, it, expect, beforeEach, vi } from 'vitest';

const { savePanelSetting, loadPanelSetting } = vi.hoisted(() => ({
  savePanelSetting: vi.fn(async (): Promise<void> => {}),
  loadPanelSetting: vi.fn(async (_key: string, fallback: unknown) => fallback),
}));

vi.mock('@/panel/utils/persistence', () => ({ savePanelSetting, loadPanelSetting }));

import {
  initTelemetry,
  getTelemetryOptin,
  setTelemetryOptin,
  trackEvent,
  getCounters,
  resetCounters,
  _resetTelemetryForTests,
} from '@/panel/session/telemetry';

beforeEach(() => {
  _resetTelemetryForTests();
  vi.clearAllMocks();
  loadPanelSetting.mockImplementation(async (_key: string, fallback: unknown) => fallback);
});

describe('telemetry — opt-in state machine', () => {
  it('defaults to pending when nothing is stored', async () => {
    await initTelemetry();

    expect(getTelemetryOptin()).toBe('pending');
    expect(loadPanelSetting).toHaveBeenCalledWith('telemetry_optin', 'pending');
  });

  it('loads a stored allowed decision', async () => {
    loadPanelSetting.mockImplementation(async () => 'allowed');
    await initTelemetry();

    expect(getTelemetryOptin()).toBe('allowed');
  });

  it('falls back to pending for an invalid stored value', async () => {
    loadPanelSetting.mockImplementation(async () => 'garbage');
    await initTelemetry();

    expect(getTelemetryOptin()).toBe('pending');
  });

  it('setTelemetryOptin updates state and persists', async () => {
    await setTelemetryOptin('denied');

    expect(getTelemetryOptin()).toBe('denied');
    expect(savePanelSetting).toHaveBeenCalledWith('telemetry_optin', 'denied');
  });
});

describe('telemetry — event gating', () => {
  it('does not count events while opt-in is pending', async () => {
    await initTelemetry();
    await trackEvent('export_json');

    expect(getCounters()).toEqual({});
  });

  it('does not count events when denied', async () => {
    await setTelemetryOptin('denied');
    await trackEvent('export_json');

    expect(getCounters()).toEqual({});
  });

  it('counts events only when allowed, and persists per event', async () => {
    await setTelemetryOptin('allowed');
    await trackEvent('export_json');
    await trackEvent('export_json');
    await trackEvent('save_session');

    expect(getCounters()).toEqual({ export_json: 2, save_session: 1 });
    expect(savePanelSetting).toHaveBeenCalledWith(
      'telemetry_counters',
      JSON.stringify({ export_json: 2, save_session: 1 })
    );
  });
});

describe('telemetry — persistence round-trips', () => {
  it('restores counters from storage on init', async () => {
    loadPanelSetting.mockImplementation(async (_key: string, fallback: unknown) =>
      _key === 'telemetry_counters' ? JSON.stringify({ export_csv: 3 }) : fallback
    );
    await initTelemetry();

    expect(getCounters()).toEqual({ export_csv: 3 });
  });

  it('resets to empty counters when stored JSON is corrupt', async () => {
    loadPanelSetting.mockImplementation(async (_key: string, fallback: unknown) =>
      _key === 'telemetry_counters' ? 'not-json{' : fallback
    );

    // Must not throw
    await expect(initTelemetry()).resolves.toBeUndefined();
    expect(getCounters()).toEqual({});
  });

  it('resetCounters clears state and persists an empty object', async () => {
    await setTelemetryOptin('allowed');
    await trackEvent('export_json');
    await resetCounters();

    expect(getCounters()).toEqual({});
    expect(savePanelSetting).toHaveBeenCalledWith('telemetry_counters', '{}');
  });
});
