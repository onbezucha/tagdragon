// ─── DATA LAYER MAIN WORLD SCRIPT ────────────────────────────────────────────
// Runs in MAIN world (page context). Intercepts data layer pushes and sends
// them to the ISOLATED world bridge via window.postMessage.

import { SOURCE_DESCRIPTIONS } from '@/shared/datalayer-constants';
import { sanitize } from './sanitize';
import { makeDigitalDataProxy, cancelPendingMutation } from './digital-data-proxy';
import { wrapArrayPush, isArgumentsObject, normalizeGtagArguments } from './wrap-push';

(function () {
  // ─── GUARD: prevent double execution when injected more than once ─────────
  const win = window as unknown as Record<string, unknown>;
  if (win['__tagdragon_main__']) return;
  win['__tagdragon_main__'] = true;

  // Track injection generation — survives guard clearing on re-inject
  const prevGeneration = (win['__tagdragon_generation__'] as number) || 0;
  const generation = prevGeneration + 1;
  win['__tagdragon_generation__'] = generation;
  const isReinject = generation > 1;

  // ─── HELPERS ─────────────────────────────────────────────────────────────

  function sendPush(
    source: string,
    pushIndex: number,
    timestamp: string,
    data: unknown,
    isReplay?: boolean
  ): void {
    let sanitized: unknown;

    // gtag() pushes its `arguments` object — turn it into a named, cloneable object.
    if (isArgumentsObject(data)) {
      data = normalizeGtagArguments(data as ArrayLike<unknown>);
    }
    // Functions (GTM callbacks) and primitives carry no data worth showing.
    if (typeof data === 'function' || data === null || typeof data !== 'object') return;

    // Try native structuredClone first (much faster than manual sanitize)
    try {
      sanitized = structuredClone(data);
    } catch {
      // Fallback to manual sanitize for non-cloneable data
      try {
        sanitized = sanitize(data);
      } catch {
        sanitized = { _error: 'Data could not be serialized' };
      }
    }

    try {
      window.postMessage(
        {
          type: 'TAGDRAGON_DL_PUSH',
          source,
          pushIndex,
          timestamp,
          data: sanitized,
          isReplay: isReplay === true,
        },
        window.location.origin
      );
    } catch {
      window.postMessage(
        {
          type: 'TAGDRAGON_DL_PUSH',
          source,
          pushIndex,
          timestamp,
          data: { _error: 'Data could not be serialized' },
          isReplay: isReplay === true,
        },
        window.location.origin
      );
    }
  }

  // ─── GTM / window.dataLayer ──────────────────────────────────────────────

  function replayDataLayer(dataLayer: unknown[]): void {
    const navStart =
      window.performance?.timeOrigin ?? window.performance?.timing?.navigationStart ?? Date.now();
    for (let i = 0; i < dataLayer.length; i++) {
      const item = dataLayer[i];
      if (item === null || typeof item !== 'object') continue;
      const record = item as Record<string, unknown>;
      const ts = record['gtm.start']
        ? new Date(navStart + (record['gtm.start'] as number)).toISOString()
        : new Date(navStart).toISOString();
      sendPush('gtm', i, ts, record, true);
    }
  }

  function interceptDataLayer(dataLayer: unknown[]): void {
    // Skip replay on re-inject — panel already has this data (or user cleared it)
    if (!isReinject && Array.isArray(dataLayer) && dataLayer.length > 0) {
      replayDataLayer(dataLayer);
    }

    // Delegate to the push that is installed now (GTM replaces it with its own
    // processing function — bypassing it would stop GTM from reacting to pushes).
    // Older wrappers from previous injections go quiet via the generation check.
    wrapArrayPush(
      dataLayer,
      (arg, index) => sendPush('gtm', index, new Date().toISOString(), arg, false),
      () => win['__tagdragon_generation__'] === generation
    );
  }

  // ─── SOURCE REPORTING ────────────────────────────────────────────────────
  // Post detected sources to bridge via postMessage.
  // ISOLATED world cannot see MAIN world variables (e.g. window.digitalData),
  // so source detection must happen here and be forwarded via postMessage.

  function postDetectedSources(): void {
    const sources: string[] = [];
    if (detected.gtm) sources.push('gtm');
    if (detected.tealium) sources.push('tealium');
    if (detected.adobe) sources.push('adobe');
    if (detected.segment) sources.push('segment');
    if (detected.digitalData) sources.push('digitalData');
    if (!sources.length) return;
    window.postMessage(
      {
        type: 'TAGDRAGON_DL_SOURCES',
        sources,
        labels: SOURCE_DESCRIPTIONS,
      },
      window.location.origin
    );
  }

  // Listen for replay requests from the ISOLATED world bridge
  // (sent when DevTools panel opens after the page already loaded)
  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window) return;
    if (!event.data) return;

    if (event.data.type === 'TAGDRAGON_BRIDGE_READY') {
      // Fresh bridge is ready — re-detect and replay everything.
      // This handles the extension reload race: bridge posts READY after its listeners
      // are set up, so by the time MAIN world responds, the bridge is guaranteed ready.
      detectAndIntercept();
      postDetectedSources();
      return;
    }

    if (event.data.type === 'TAGDRAGON_DL_REPLAY_REQUEST') {
      // Only replay if this is the first generation (fresh page load)
      // On re-inject, the panel cleared its data — don't re-fill it
      if (generation <= 1) {
        const dl = win['dataLayer'];
        if (Array.isArray(dl)) replayDataLayer(dl);
        if (
          detected.digitalData ||
          (win['digitalData'] && typeof win['digitalData'] === 'object')
        ) {
          sendDigitalDataSnapshot(true);
        }
      }
    }
  });

  // ─── TEALIUM / window.utag.data ──────────────────────────────────────────

  function interceptTealium(): void {
    const utag = (window as unknown as Record<string, unknown>)['utag'] as
      | Record<string, unknown>
      | undefined;
    if (!utag || typeof utag !== 'object') return;

    const utagData = utag['data'];
    if (!utagData || typeof utagData !== 'object') return;

    // Initial snapshot — skip on re-inject (panel already has this)
    if (!isReinject) {
      sendPush('tealium', 0, new Date().toISOString(), utagData as Record<string, unknown>, true);
    }

    // Wrap utag.link / utag.view if they exist
    let tealiumIdx = 1;
    for (const fn of ['link', 'view'] as const) {
      const orig = utag[fn];
      if (typeof orig === 'function') {
        utag[fn] = function (...args: unknown[]) {
          const payload =
            args[0] && typeof args[0] === 'object' ? (args[0] as Record<string, unknown>) : {};
          sendPush(
            'tealium',
            tealiumIdx++,
            new Date().toISOString(),
            { _method: fn, ...payload },
            false
          );
          return (orig as (...a: unknown[]) => unknown).apply(utag, args);
        };
      }
    }
  }

  // ─── ADOBE (_satellite / adobeDataLayer) ─────────────────────────────────

  function interceptAdobe(): void {
    const win = window as unknown as Record<string, unknown>;
    let adobeIdx = 0;

    // Adobe Client Data Layer (ACDL)
    const acdl = win['adobeDataLayer'] as unknown[] | undefined;
    if (Array.isArray(acdl)) {
      // Skip replay on re-inject
      if (!isReinject) {
        for (let i = 0; i < acdl.length; i++) {
          sendPush('adobe', adobeIdx++, new Date().toISOString(), acdl[i], true);
        }
      }
      // ACDL replaces push with its own state/listener logic — delegate to it.
      wrapArrayPush(
        acdl,
        (arg) => sendPush('adobe', adobeIdx++, new Date().toISOString(), arg, false),
        () => win['__tagdragon_generation__'] === generation
      );
    }

    // Adobe Launch _satellite.track
    const satellite = win['_satellite'] as Record<string, unknown> | undefined;
    if (satellite && typeof satellite === 'object') {
      const origTrack = satellite['track'];
      if (typeof origTrack === 'function') {
        satellite['track'] = function (...args: unknown[]) {
          sendPush(
            'adobe',
            adobeIdx++,
            new Date().toISOString(),
            { _type: 'track', rule: args[0], info: args[1] },
            false
          );
          return (origTrack as (...a: unknown[]) => unknown)(...args);
        };
      }
    }
  }

  // ─── SEGMENT / window.analytics ──────────────────────────────────────────

  function interceptSegment(): void {
    const analytics = (window as unknown as Record<string, unknown>)['analytics'] as
      | Record<string, unknown>
      | undefined;
    if (!analytics || typeof analytics !== 'object') return;

    let segIdx = 0;

    // Segment's `page` method has two overloads:
    //   page(name, properties?)
    //   page(category, name, properties?)
    // We detect which form was called by inspecting arg count.
    const wrappedPage = function (...args: unknown[]): unknown {
      const hasCategory = args.length >= 3;
      const name = (hasCategory ? args[1] : args[0]) as string | undefined;
      const properties = hasCategory ? args[2] : args[1];
      const category = hasCategory ? (args[0] as string | undefined) : undefined;
      sendPush(
        'segment',
        segIdx++,
        new Date().toISOString(),
        {
          _method: 'page',
          name,
          category,
          properties,
        },
        false
      );
      return (pageOrig as (...a: unknown[]) => unknown)(...args);
    };

    const trackOrig = analytics['track'];
    if (typeof trackOrig === 'function') {
      analytics['track'] = function (...args: unknown[]): unknown {
        sendPush(
          'segment',
          segIdx++,
          new Date().toISOString(),
          { _method: 'track', name: args[0], properties: args[1] },
          false
        );
        return (trackOrig as (...a: unknown[]) => unknown)(...args);
      };
    }

    const pageOrig = analytics['page'];
    if (typeof pageOrig === 'function') {
      analytics['page'] = wrappedPage;
    }

    const identifyOrig = analytics['identify'];
    if (typeof identifyOrig === 'function') {
      analytics['identify'] = function (...args: unknown[]): unknown {
        sendPush(
          'segment',
          segIdx++,
          new Date().toISOString(),
          { _method: 'identify', userId: args[0], traits: args[1] },
          false
        );
        return (identifyOrig as (...a: unknown[]) => unknown)(...args);
      };
    }

    const groupOrig = analytics['group'];
    if (typeof groupOrig === 'function') {
      analytics['group'] = function (...args: unknown[]): unknown {
        sendPush(
          'segment',
          segIdx++,
          new Date().toISOString(),
          { _method: 'group', groupId: args[0], traits: args[1] },
          false
        );
        return (groupOrig as (...a: unknown[]) => unknown)(...args);
      };
    }
  }

  // ─── W3C DIGITAL DATA ────────────────────────────────────────────────────
  // digitalData is a plain mutable object — no native push mechanism.
  // Strategy:
  //   1. Send a snapshot of the current state as push #0 (isReplay: true)
  //   2. Wrap window.digitalData with a deep Proxy that fires on every
  //      property set, including nested mutations (BUG-5)
  //   3. Debounce rapid mutations (e.g. SPA route changes) into single pushes

  let ddPushIndex = 0;
  let ddProxy: object | null = null;

  function sendDigitalDataSnapshot(isReplay = false): void {
    const raw = win['digitalData'];
    if (!raw || typeof raw !== 'object') return;
    sendPush(
      'digitalData',
      ddPushIndex++,
      new Date().toISOString(),
      raw as Record<string, unknown>,
      isReplay
    );
  }

  function interceptDigitalData(): void {
    const raw = win['digitalData'];
    if (!raw || typeof raw !== 'object') return;

    // Send initial snapshot — skip on re-inject
    if (!isReinject) {
      sendDigitalDataSnapshot(true);
    }

    // Install Proxy to catch future mutations (top-level + nested via deep proxy).
    try {
      ddProxy = makeDigitalDataProxy(raw as Record<string, unknown>, {
        onMutate: () => sendDigitalDataSnapshot(false),
      });
      Object.defineProperty(window, 'digitalData', {
        get() {
          return ddProxy;
        },
        set(newVal) {
          // Page replaced the whole object (SPA hard navigation)
          if (newVal && typeof newVal === 'object') {
            ddProxy = makeDigitalDataProxy(newVal as Record<string, unknown>, {
              onMutate: () => sendDigitalDataSnapshot(false),
            });
          } else {
            ddProxy = newVal as object;
          }
          sendDigitalDataSnapshot(false);
        },
        configurable: true,
      });
    } catch {
      // Object.defineProperty failed (non-configurable) — snapshot only
    }
  }

  // ─── DETECTION WITH RETRY ────────────────────────────────────────────────

  const detected = {
    gtm: false,
    tealium: false,
    adobe: false,
    segment: false,
    digitalData: false,
  };

  function detectAndIntercept(): void {
    try {
      if (!detected.gtm) {
        const dl = win['dataLayer'];
        if (Array.isArray(dl)) {
          interceptDataLayer(dl as unknown[]);
          detected.gtm = true;
        }
      }
    } catch {
      /* skip */
    }

    try {
      if (!detected.tealium) {
        const utag = win['utag'];
        if (utag && typeof utag === 'object' && (utag as Record<string, unknown>)['data']) {
          detected.tealium = true;
          interceptTealium();
        }
      }
    } catch {
      /* skip */
    }

    try {
      if (!detected.adobe) {
        if (win['_satellite'] || win['adobeDataLayer']) {
          detected.adobe = true;
          interceptAdobe();
        }
      }
    } catch {
      /* skip */
    }

    try {
      if (!detected.segment) {
        const analytics = win['analytics'];
        if (
          analytics &&
          typeof analytics === 'object' &&
          typeof (analytics as Record<string, unknown>)['track'] === 'function'
        ) {
          detected.segment = true;
          interceptSegment();
        }
      }
    } catch {
      /* skip */
    }

    try {
      if (!detected.digitalData) {
        if (win['digitalData'] && typeof win['digitalData'] === 'object') {
          detected.digitalData = true;
          interceptDigitalData();
        }
      }
    } catch {
      /* skip */
    }
  }

  // Initial detection
  detectAndIntercept();
  postDetectedSources();

  // Retry for late-initialized globals
  let retries = 0;
  let lastNewDetection = 0;
  const MAX_RETRIES = 20;
  const STALE_THRESHOLD = 3;
  const RETRY_INTERVAL_MS = 500;
  const retryInterval = setInterval(() => {
    const allDetected =
      detected.gtm &&
      detected.tealium &&
      detected.adobe &&
      detected.segment &&
      detected.digitalData;
    if (allDetected || retries >= MAX_RETRIES) {
      clearInterval(retryInterval);
      return;
    }
    // Count sources before this attempt
    const beforeCount =
      (detected.gtm ? 1 : 0) +
      (detected.tealium ? 1 : 0) +
      (detected.adobe ? 1 : 0) +
      (detected.segment ? 1 : 0) +
      (detected.digitalData ? 1 : 0);

    detectAndIntercept();
    retries++;

    // Count sources after this attempt
    const afterCount =
      (detected.gtm ? 1 : 0) +
      (detected.tealium ? 1 : 0) +
      (detected.adobe ? 1 : 0) +
      (detected.segment ? 1 : 0) +
      (detected.digitalData ? 1 : 0);

    if (afterCount > beforeCount) {
      lastNewDetection = retries;
    }

    // Stop if no new sources detected in the last STALE_THRESHOLD retries
    // (avoids wasting CPU checking for non-existent sources)
    if (retries - lastNewDetection >= STALE_THRESHOLD && retries > 0) {
      clearInterval(retryInterval);
      return;
    }
  }, RETRY_INTERVAL_MS);

  // Also detect on DOMContentLoaded
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => detectAndIntercept(), { once: true });
  }

  // Cleanup debounce timer on page unload to avoid stale callbacks
  window.addEventListener(
    'beforeunload',
    () => {
      cancelPendingMutation();
    },
    { once: true }
  );
})();
