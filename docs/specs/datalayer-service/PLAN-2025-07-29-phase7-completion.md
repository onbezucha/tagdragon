# Implementation Plan: Phase 7 — Phase 1 Completion + UI Wiring

> **Roadmap:** Phase 7 (completion) of DataLayer Service
> **Origin:** Discovery during code review — 5/9 Phase 1 files were never implemented
> **Decisions:** Per `docs/specs/datalayer-service/DECISIONS.md`
> **Date:** 2025-07-29

---

## Background

During code review of Phases 1-6 (see `CODE_REVIEW.md` #15), discovered that
5 of 9 files promised in `PLAN-2025-07-28.md` (Phase 1) were never created:

**Existing (5):**
- `src/types/session.ts` — `DataLayerSession` types
- `src/panel/utils/export.ts` — `downloadJson` etc.
- `src/panel/session/session-export.ts` — JSON/MD/CSV export pipeline
- `src/panel/session/session-import.ts` — file import + validation
- `src/panel/session/session-compare.ts` — diff engine

**Missing (5):**
- ❌ `session-store.ts` — IndexedDB CRUD (saveSession, listSessions, etc.)
- ❌ `session-serializer.ts` — atomic snapshot + PII redaction
- ❌ `session-ui.ts` — Save button wiring + session list modal
- ❌ `session-readonly.ts` — read-only mode banner + load/exit handlers
- ❌ `index.ts` (barrel) — public API surface

**Impact:** User cannot save sessions. Only export-to-file works. Phase 1 is **half-complete**.

---

## Scope

Complete Phase 1: implement the 5 missing files, wire up the UI, ensure end-to-end
session save → list → load → exit-readonly → delete flow works.

**Phase 7 delivers:**
1. `session-serializer.ts` — atomic snapshot from live state + `PII_ECOMMERCE_FIELDS` redaction
2. `session-store.ts` — IndexedDB CRUD with quota error handling
3. `session-ui.ts` — Save Session button, session list modal, load/export/delete actions
4. `session-readonly.ts` — read-only mode + banner
5. `index.ts` — barrel exports
6. UI wiring: keyboard shortcut Escape + outside-click handler integration
7. Tests: serializer + store (fake-indexeddb) + UI flow

**Phase 7 does NOT deliver:** Persona mode UI toggle (Phase 5 — utility layer done, UI deferred), AI insights, paid tier.

---

## Pre-conditions

```bash
git status --short       # clean tree
npm run test 2>&1 | tail # baseline pass count
```

Add to `package.json` devDependencies: `npm install -D fake-indexeddb`

---

## Files Affected

| File | Change |
|---|---|
| `src/panel/session/session-serializer.ts` | **New** — atomic snapshot + PII redaction |
| `src/panel/session/session-store.ts` | **New** — IndexedDB CRUD |
| `src/panel/session/session-ui.ts` | **New** — Save button + modal + handlers |
| `src/panel/session/session-readonly.ts` | **New** — read-only mode + banner |
| `src/panel/session/index.ts` | **New** — barrel export |
| `src/panel/datalayer/state.ts` | **Modified** — add `isReadOnlyMode()` + setter |
| `src/panel/controllers/datalayer-controller.ts` | **Modified** — `receiveDataLayerPush` respects read-only flag |
| `src/panel/keyboard-shortcuts.ts` | **Modified** — Escape handler includes session modal |
| `src/panel/controllers/toolbar-controller.ts` | **Modified** — outside-click closes session modal |
| `src/panel/index.ts` | **Modified** — call `initSessionUi()` in `init()` |
| `src/panel/utils/dom.ts` | **Modified** — add `dlBtnSaveSession` + `sessionModal` DOM refs |
| `public/panel.html` | **Modified** — add Save Session button + session modal container |
| `tests/panel/session/session-serializer.test.ts` | **New** — serializer + PII redaction tests |
| `tests/panel/session/session-store.test.ts` | **New** — IndexedDB CRUD with fake-indexeddb |
| `tests/panel/session/session-ui.test.ts` | **New** — modal lifecycle + integration |
| `package.json` | **Modified** — add `fake-indexeddb` |

---

## Phases

### Phase 7A: Data Model + Serializer + PII Redaction

**Scope:** Pure functions — no DOM, no IndexedDB, no Chrome API. Fully testable in isolation.

**Anchor points (existing state to read):**
- `src/types/datalayer.ts:9-37` (`DataLayerPush`) — serialize all fields EXCEPT `_consentMatch`, `_searchIndex` (transient caches)
- `src/types/datalayer.ts:42-57` (`DlNavMarker`) — serialize fully
- `src/panel/datalayer/state.ts:17-27` (`DataLayerState`) — `all`, `sources`, `sourceLabels`, `_sourceCountMap`
- `src/panel/state/consent-timeline.ts:79-80` (`_snapshots`) — `getAllConsentSnapshots()`
- `src/panel/datalayer/state.ts:524` (`validationErrors`) — `getValidationErrors(pushId)`
- `src/panel/datalayer/state.ts:454-498` — `computeCumulativeState()` for navigation markers
- `src/panel/datalayer/utils/correlation.ts` — `findCorrelatedRequests(push, allRequests, windowMs)`
- `src/panel/datalayer/utils/consent-matcher.ts:60-118` — `matchConsentToPush(push)` for metadata

**New type — `src/types/session.ts`** (already exists from Phase 1):
```typescript
export interface DataLayerSession { ... }   // ✅ already exists
export interface SessionMetadata { ... }    // ✅ already exists
export interface SessionPushData { ... }     // ✅ already exists
export interface SessionPushCorrelation { ... } // ✅ already exists
```

**New file — `src/panel/session/session-serializer.ts`:**

```typescript
import { PII_ECOMMERCE_FIELDS } from '@/shared/constants';
import type { DataLayerPush, DlNavMarker } from '@/types/datalayer';
import type { DataLayerSession, SessionMetadata } from '@/types/session';
import { computeCumulativeState, getAllDlEntries, getDlSources } from '@/panel/datalayer/state';
import { getValidationErrors } from '@/panel/datalayer/state';
import { getAllConsentSnapshots } from '@/panel/state/consent-timeline';
import { matchConsentToPush } from '@/panel/datalayer/utils/consent-matcher';
import { findCorrelatedRequests } from '@/panel/datalayer/utils/correlation';
import { getAllRequests } from '@/panel/state';

export function serializeSession(): DataLayerSession {
  // Atomic snapshot — all reads in single synchronous tick
  const entries = getAllDlEntries();
  const sources = Array.from(getDlSources());
  const sourceLabels = Object.fromEntries(/* iterate */);
  const correlations = buildCorrelations(entries);
  const metadata = computeMetadata(entries, correlations);
  return {
    schemaVersion: 1,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    url: window.location.href,
    title: defaultTitle(),
    entries: entries.map(serializeEntry),
    sources,
    sourceLabels,
    consentTimeline: getAllConsentSnapshots().map(/* serialize */),
    validationResults: collectValidationResults(entries),
    correlations,
    metadata,
    tags: [],
  };
}

function redactEcommercePii(data: Record<string, unknown>): Record<string, unknown> {
  // Walk push.data, when traversing into 'ecommerce.*' paths,
  // replace values of PII keys with '[REDACTED]'.
  // Non-ecommerce paths are left untouched.
}
```

**Acceptance criteria:**
- [ ] `serializeSession()` produces a complete `DataLayerSession`
- [ ] Transient caches (`_consentMatch`, `_searchIndex`, `_ts`) are excluded
- [ ] PII fields under `ecommerce.*` paths replaced with `'[REDACTED]'`
- [ ] PII fields NOT under `ecommerce.*` (e.g. root-level `user_id`) are LEFT UNTOUCHED
- [ ] Snapshot is atomic: all reads in single synchronous function (no await between)
- [ ] `metadata` correctly computed: totalPushes, ecommerceEvents, consentViolations, validationErrors, duration
- [ ] `duration` = `Date.parse(lastPush.timestamp) - Date.parse(firstPush.timestamp)`, or `0` if <2 pushes
- [ ] Empty session (0 pushes): `entries: []`, `metadata.totalPushes: 0`, still saveable

**Edge cases:**
- Circular references in `data`: use `structuredClone()` with try/catch fallback
- Non-serializable values (functions, DOM nodes): sanitize via `{ _error: 'Data could not be serialized' }` (pattern from `src/content/data-layer-main.ts:33-42`)
- Pruning: snapshot reflects CURRENT state (post-prune), not historical. Documented in session title.

**Dependencies:** None (pure functions).

---

### Phase 7B: IndexedDB Store

**Scope:** Persistence layer. CRUD operations for sessions.

**Why IndexedDB, not chrome.storage.local:**
- `chrome.storage.local` has 10MB total limit — one session with 500 pushes can be 2-5MB
- IndexedDB quota is ~50MB+ in extension context (much higher)
- Supports structured queries (list by date, delete by id)
- No serialization overhead (stores structured objects directly)

**DB Schema:**
```typescript
const DB_NAME = 'tagdragon_sessions';
const DB_VERSION = 1;
const STORE_NAME = 'sessions';
// Key path: 'id' (string UUID)
// Index: 'createdAt' (for chronological listing)
```

**New file — `src/panel/session/session-store.ts`:**

```typescript
export async function saveSession(session: DataLayerSession): Promise<void>;
export async function getSession(id: string): Promise<DataLayerSession | null>;
export async function listSessions(): Promise<SessionListItem[]>;
export async function deleteSession(id: string): Promise<void>;
export async function deleteAllSessions(): Promise<void>;
export async function updateSessionMeta(
  id: string,
  patch: { title?: string; tags?: string[]; notes?: string }
): Promise<void>;

export interface SessionListItem {
  id: string;
  title: string;
  createdAt: string;
  url: string;
  totalPushes: number;
  validationErrors: number;
  consentViolations: number;
}
```

**Feature detection pattern (CRITICAL):**
```typescript
function isOpenStoreSupported(): boolean {
  return typeof indexedDB !== 'undefined';
}
```
DevTools panel pages support IndexedDB (verified). Tests use `fake-indexeddb` polyfill,
and we guard for environments where it might not exist.

**Acceptance criteria:**
- [ ] `saveSession()` persists a session; `getSession(id)` retrieves it identically
- [ ] `listSessions()` returns sessions sorted by `createdAt` descending (newest first)
- [ ] `deleteSession(id)` removes exactly one session; `getSession(id)` returns `null` after
- [ ] `updateSessionMeta()` patches title/tags/notes WITHOUT rewriting the full blob
- [ ] Quota error handling: catch `QuotaExceededError` → user-visible error message
- [ ] All operations wrapped in try/catch — IndexedDB errors never crash panel

**Dependencies:** Phase 7A (types).

---

### Phase 7C: UI Wiring — Save Button + Modal

**HTML changes — `public/panel.html`:**

Add Save Session button to DataLayer toolbar (after `#dl-btn-filter`):
```html
<!-- In #datalayer-context > .ctx-right, after #dl-btn-filter -->
<button id="btn-save-session" class="quick-btn" data-tooltip="Save session" aria-label="Save session">
  <i data-lucide="save"></i>
</button>
```

Add session modal container (in `#popovers` section):
```html
<div id="session-modal" class="session-modal" role="dialog" aria-label="Saved sessions" hidden>
  <div class="session-modal-content">
    <div class="session-modal-header">
      <span class="session-modal-title">Saved Sessions</span>
      <button id="btn-session-close" data-tooltip="Close (Esc)" aria-label="Close">
        <i data-lucide="x"></i>
      </button>
    </div>
    <div id="session-list" class="session-list">
      <!-- Session rows rendered dynamically -->
    </div>
    <div class="session-modal-footer">
      <span id="session-storage-info" class="session-storage-info"></span>
    </div>
  </div>
</div>
```

**DOM refs — `src/panel/utils/dom.ts`:**

Add to `DOMRefs` interface:
```typescript
readonly dlBtnSaveSession: HTMLElement | null;
readonly sessionModal: HTMLElement | null;
readonly sessionList: HTMLElement | null;
readonly btnSessionClose: HTMLElement | null;
```

Add lazy cache variables + getters (follow pattern at lines 173-176).

**⚠️ CRITICAL — Escape handler integration (Q2 pattern completeness):**

The Escape handler in `src/panel/keyboard-shortcuts.ts:118-153` is a hardcoded
list of 7 popovers. The session modal MUST be added here, otherwise Escape won't close it.

In `keyboard-shortcuts.ts`:
1. Import: `import { isSessionModalOpen, closeSessionModal } from '../session/session-ui';`
2. In the Escape handler block (after step 7 "Close settings drawer"), add step 8:
   ```typescript
   // 8. Close session modal
   if (isSessionModalOpen()) {
     closeSessionModal();
     return;
   }
   ```
3. In `isAnyPopoverOpen()` — add `isSessionModalOpen()` to the check so shortcuts like 'e' (export), 't' (theme), '/' (filter) don't fire while modal is open.

**⚠️ CRITICAL — Outside-click handler (Q2 pattern completeness):**

`src/panel/controllers/toolbar-controller.ts:267-289` has hardcoded outside-click handler.

Add to the `document.addEventListener('click', ...)` block:
```typescript
// Session modal — close on outside click (but not when clicking inside modal or on Save button)
if (
  !document.getElementById('session-modal')?.contains(target) &&
  !target.closest('#btn-save-session')
) {
  closeSessionModal();
}
```

**Popover manager registration:**
```typescript
import { registerPopover } from '../utils/popover-manager';
registerPopover('session', closeSessionModal);
```

**New file — `src/panel/session/session-ui.ts`:**

```typescript
import { DOM } from '@/panel/utils/dom';
import { registerPopover, closeAllPopovers } from '@/panel/utils/popover-manager';
import { serializeSession } from './session-serializer';
import { saveSession, listSessions, deleteSession, getSession } from './session-store';
import { exportSessionJson } from './session-export';

export function initSessionUi(): void;
export function isSessionModalOpen(): boolean;
export function closeSessionModal(): void;
export function openSessionModal(): void;
export function toggleSessionModal(): void;
export function enterReadOnlyMode(session: DataLayerSession): void;  // Phase 7D
export function exitReadOnlyMode(): void;  // Phase 7D
```

**Session list row rendering:**
```
┌──────────────────────────────────────────────────────────────┐
│ 📋 shop.example.com — 2025-07-28 14:32     [Load] [Export] [🗑]│
│    47 pushes · 2 errors · 1 consent violation · 3m 4s        │
│    Tags: staging, purchase-bug                               │
└──────────────────────────────────────────────────────────────┘
```

**Acceptance criteria:**
- [ ] Click `#btn-save-session` → serializes live state → saves to IndexedDB → shows toast "Session saved (47 pushes)"
- [ ] Click `#btn-save-session` again → opens session list modal showing saved sessions
- [ ] Session list modal: each row has Load, Export JSON, Delete buttons
- [ ] Click Load → session loads into read-only view (Phase 7D)
- [ ] Click Export JSON → downloads `.json` file
- [ ] Click Delete → confirmation prompt → deletes from IndexedDB → row removed
- [ ] Modal closes on: Escape, outside click, close button, `closeAllPopovers()`
- [ ] Save button disabled when `getDlTotalCount() === 0`

**Dependencies:** Phase 7A (serializer), 7B (store).

---

### Phase 7D: Read-Only Mode

**Scope:** When user loads a saved session, display it in read-only view (no live push capture, no editing).

**State flag — `src/panel/datalayer/state.ts`:**

Add to state module:
```typescript
let _isReadOnlyMode = false;

export function isReadOnlyMode(): boolean {
  return _isReadOnlyMode;
}

export function setReadOnlyMode(readonly: boolean): void {
  _isReadOnlyMode = readonly;
}
```

**Critical interaction with `receiveDataLayerPush`:**

In `src/panel/controllers/datalayer-controller.ts:470` (`window.receiveDataLayerPush`):
```typescript
window.receiveDataLayerPush = function (push: DataLayerPush): void {
  if (!isPanelReady) { ... }
  if (dlState.getDlIsPaused()) return;  // existing pause check
  // NEW: if in read-only mode, drop new pushes silently
  if (dlState.isReadOnlyMode()) {
    return;
  }
  ...
};
```

**New file — `src/panel/session/session-readonly.ts`:**

```typescript
import { setReadOnlyMode, clearDlPushes, /* etc */ } from '@/panel/datalayer/state';
import { getSession } from './session-store';

export function enterReadOnlyMode(session: DataLayerSession): void {
  setReadOnlyMode(true);
  // Clear live state, rebuild from session
  clearDlPushes();
  for (const entry of session.entries) {
    /* push entry to state */
  }
  // Show banner
  showReadOnlyBanner(session);
}

export function exitReadOnlyMode(): void {
  setReadOnlyMode(false);
  clearDlPushes();
  hideReadOnlyBanner();
}

export function isReadOnlyActive(): boolean;  // re-export from state
```

**Acceptance criteria:**
- [ ] Load a session → DataLayer tab shows the saved pushes, nav markers, sources
- [ ] Read-only banner visible with session title + Exit button
- [ ] New live pushes arriving during read-only mode do NOT appear
- [ ] Validation badges render correctly (validation results are part of the session)
- [ ] Consent badges render correctly (consent timeline is part of the session)
- [ ] Click Exit → clears loaded data, resumes live capture, removes banner
- [ ] Clicking Save Session while in read-only → disabled or prompts "Exit first?"

**Dependencies:** Phase 7C (UI triggers load).

---

### Phase 7E: Init Wiring

**In `src/panel/index.ts` init():**

Add call (after `initDatalayerController()`):
```typescript
initSessionUi();
```

---

## Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| IndexedDB not available in some Chrome versions | Low | High | Feature detection (`isOpenStoreSupported()`); disable Save button with tooltip |
| Session too large (>5MB) causes QuotaExceededError | Medium | Medium | Catch QuotaExceededError; show user message; future: auto-trim entries over 500 |
| Snapshot inconsistency (pruning during serialization) | Medium | High | Serializer reads ALL state in single synchronous function. Pruning only happens on `addDlPush()`, which doesn't run during serialization. |
| Read-only mode breaks if live push arrives mid-load | Low | High | Set `isReadOnlyMode` flag BEFORE clearing state; `receiveDataLayerPush` checks flag at entry |
| Escape/outside-click handlers miss session modal | **High** | Medium | Explicitly documented in Phase 7C with exact code locations. This is a known hardcoded-list pattern (Q2 verified). |
| PII redaction misses nested e-commerce paths | Medium | High | Recursive traversal of `ecommerce.*`; unit test with deeply nested fixture |
| Session data contains non-serializable values | Low | Medium | `structuredClone()` with try/catch → fallback to sanitize |
| `fake-indexeddb` doesn't match real IndexedDB behavior | Low | Low | Tests cover CRUD + quota error; real IndexedDB tested manually |
| Vitest frozen test fixtures break validation | Medium | Low | Use `JSON.parse(JSON.stringify(data))` workaround (learned from Phase 6 `session-import.ts`) |

---

## Handoff

Phase 7 completes the originally-promised Phase 1. After implementation:
- User can save a session from the DataLayer tab
- Session list modal shows saved sessions with metadata
- User can load a session into read-only view
- User can export a session as JSON (with PII redacted)
- User can delete sessions
- Escape + outside-click close the session modal
- All new code has unit tests (serializer, store, UI wiring)
- `npm run test` passes
- `npm run build` succeeds

---

## Implementation Order (Recommended)

1. **Phase 7A** (types + serializer + PII) — pure functions, fully testable, no dependencies
2. **Phase 7B** (IndexedDB store) — depends on 7A types only
3. **Phase 7C** (UI: button + modal + wiring) — depends on 7A, 7B
4. **Phase 7D** (read-only view) — depends on 7C
5. **Phase 7E** (init wiring) — 1-line change

Each phase can be committed independently. Phase 7A-7B have NO UI changes and
cannot break existing functionality. Phase 7C-7E touch existing files and
require careful integration testing.