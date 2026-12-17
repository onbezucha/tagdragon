// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('Segment: methods replaced after analytics.js loads are wrapped again', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    for (const k of [
      '__tagdragon_main__',
      '__tagdragon_generation__',
      'dataLayer',
      'utag',
      'adobeDataLayer',
      '_satellite',
      'analytics',
      'digitalData',
    ]) {
      delete (window as unknown as Record<string, unknown>)[k];
    }
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('captures track() calls made on the real library after the stub was wrapped', async () => {
    const spy = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
    const stubTrack = vi.fn();
    const analytics: Record<string, unknown> = { track: stubTrack };
    (window as unknown as Record<string, unknown>)['analytics'] = analytics;

    await import('@/content/data-layer-main');

    // analytics.js finishes loading and replaces the stub method
    const realTrack = vi.fn();
    analytics['track'] = realTrack;
    await vi.advanceTimersByTimeAsync(1100);

    (analytics['track'] as (...a: unknown[]) => void)('Order Completed', { total: 5 });

    expect(realTrack).toHaveBeenCalledWith('Order Completed', { total: 5 });
    const pushes = spy.mock.calls
      .map((c) => c[0] as Record<string, unknown>)
      .filter((m) => m?.type === 'TAGDRAGON_DL_PUSH' && m.source === 'segment');
    expect(pushes).toHaveLength(1);
    expect(pushes[0].data).toMatchObject({ _method: 'track', name: 'Order Completed' });
  });
});
