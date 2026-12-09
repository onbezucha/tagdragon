// ─── SESSION BARREL (Phase 7) ──────────────────────────────────────────────
// Public API surface for the session module.

export { serializeSession } from './session-serializer';

export {
  saveSession,
  getSession,
  listSessions,
  deleteSession,
  deleteAllSessions,
  updateSessionMeta,
  isSessionStoreSupported,
  type SessionListItem,
} from './session-store';

export {
  initSessionUi,
  isSessionModalOpen,
  openSessionModal,
  closeSessionModal,
  toggleSessionModal,
} from './session-ui';

export {
  enterReadOnlyMode,
  exitReadOnlyMode,
  getLoadedSession,
  getLoadedSessionId,
} from './session-readonly';
