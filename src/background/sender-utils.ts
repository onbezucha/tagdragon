// ─── MESSAGE SENDER VALIDATION ─────────────────────────────────────────────
// Pure helpers so the trust boundary of chrome.runtime.onMessage is unit-testable.
//
// Two kinds of legitimate senders exist:
//  - Extension pages (DevTools page/panel, popup): sender.id is our own id and
//    there is no sender.tab.
//  - Our content-script bridge: sender.id is our own id and sender.tab is set.
//
// Privileged messages (redirects, cookie deletion, script injection, popup state)
// are only ever sent by extension pages. Data-layer relay messages are only ever
// sent by the content-script bridge.

/** Subset of chrome.runtime.MessageSender used for trust decisions. */
export interface MessageSenderLike {
  id?: string;
  tab?: unknown;
}

/** True when the message comes from one of our own extension pages (panel, popup, devtools). */
export function isExtensionPageSender(sender: MessageSenderLike, extensionId: string): boolean {
  return sender.id === extensionId && sender.tab == null;
}

/** True when the message comes from our own content-script bridge running in a tab. */
export function isContentScriptSender(sender: MessageSenderLike, extensionId: string): boolean {
  return sender.id === extensionId && sender.tab != null;
}

/** Message types that only extension pages may send. */
export const EXTENSION_PAGE_ONLY_TYPES: ReadonlySet<string> = new Set([
  'SET_ADOBE_REDIRECT',
  'CLEAR_ADOBE_REDIRECT',
  'GET_ADOBE_REDIRECT',
  'DATALAYER_SNAPSHOT_REQUEST',
  'INJECT_DATALAYER',
  'CLEAR_COOKIES',
  'UPDATE_POPUP_STATS',
  'UPDATE_POPUP_STATS_BATCH',
  'GET_POPUP_STATS',
  'PAUSE_RECORDING',
  'RESUME_RECORDING',
  'CLEAR_REQUESTS',
]);

/** Message types that only the content-script bridge may send. */
export const CONTENT_SCRIPT_ONLY_TYPES: ReadonlySet<string> = new Set([
  'DATALAYER_PUSH',
  'DATALAYER_SOURCES',
  'DATALAYER_SNAPSHOT_RESPONSE',
]);

/**
 * Decide whether a message of the given type may be handled for this sender.
 * Unknown types return true so unrelated listeners (e.g. RELOAD_INSPECTED_TAB, which
 * the DevTools script handles itself) are not affected.
 */
export function isSenderAllowedForType(
  type: unknown,
  sender: MessageSenderLike,
  extensionId: string
): boolean {
  if (typeof type !== 'string') return false;
  if (EXTENSION_PAGE_ONLY_TYPES.has(type)) return isExtensionPageSender(sender, extensionId);
  if (CONTENT_SCRIPT_ONLY_TYPES.has(type)) return isContentScriptSender(sender, extensionId);
  return true;
}
