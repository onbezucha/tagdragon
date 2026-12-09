// ─── DATA LAYER BRIDGE (ISOLATED WORLD) ──────────────────────────────────────
// Runs in ISOLATED world (content script context). Listens for postMessage
// events from MAIN world and relays them to the background service worker.
// Also injects the MAIN world script dynamically.

(function () {
  // NOTE: data-layer-main.js is no longer injected via a <script> tag here.
  // The background injects it with chrome.scripting.executeScript({ world: 'MAIN' })
  // which bypasses page CSP. The bridge's sole job is to relay messages.

  // ─── GUARD: prevent double execution ─────────────────────────────────────
  // Bridge is injected both by content_scripts (manifest) AND by INJECT_DATALAYER
  // via chrome.scripting.executeScript. Without this guard, each panel open
  // accumulates duplicate message listeners, causing duplicate pushes.
  const winRef = window as unknown as Record<string, unknown>;
  if (winRef['__tagdragon_bridge__']) return;
  winRef['__tagdragon_bridge__'] = true;

  // ─── SAFE SEND ───────────────────────────────────────────────────────────
  // After the extension is reloaded/updated, content scripts already running in open
  // pages are orphaned: chrome.runtime.sendMessage then THROWS synchronously
  // ("Extension context invalidated"), which a trailing .catch() cannot handle.
  function safeSend(message: Record<string, unknown>): void {
    try {
      if (!chrome.runtime?.id) return;
      chrome.runtime.sendMessage(message).catch(() => {});
    } catch {
      // Context invalidated — nothing to relay to until the page is reloaded.
    }
  }

  // ─── RELAY PUSHES AND SOURCES TO BACKGROUND ──────────────────────────────
  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window) return;
    if (!event.data) return;

    if (event.data.type === 'TAGDRAGON_DL_PUSH') {
      const { source, pushIndex, timestamp, data, isReplay } = event.data;
      safeSend({
        type: 'DATALAYER_PUSH',
        source,
        pushIndex,
        timestamp,
        data,
        isReplay: isReplay === true,
      });
      return;
    }

    if (event.data.type === 'TAGDRAGON_DL_SOURCES') {
      safeSend({
        type: 'DATALAYER_SOURCES',
        sources: event.data.sources,
        labels: event.data.labels,
      });
      return;
    }
  });

  // ─── SNAPSHOT / REPLAY REQUEST HANDLER ───────────────────────────────────
  try {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message.type === 'DATALAYER_SNAPSHOT_REQUEST') {
        window.postMessage({ type: 'TAGDRAGON_DL_REPLAY_REQUEST' }, window.location.origin);
        sendResponse({ ok: true });
      }
    });
  } catch {
    // Context invalidated — bridge is orphaned, ignore.
  }

  // ─── ANNOUNCE BRIDGE READY TO MAIN WORLD ─────────────────────────────────
  window.postMessage({ type: 'TAGDRAGON_BRIDGE_READY' }, window.location.origin);
})();
