# Spec: Test Suite Quality & Coverage Hardening

## Status
**Direction confirmed** — 4-phase implementation plan locked. Threshold baseline pending first
coverage run. This SPEC is a living document; once Phase 1 establishes the baseline, the exact
threshold numbers will be frozen here.

---

## Problem Statement

TagDragon's test suite (~110 files, ~700 test cases) is strong on provider decode logic and
pure utilities, but has three structural weaknesses that undermine CI confidence:

1. **No coverage gate.** `vitest.config.ts` has no `coverage` section. `npm run test:coverage`
   runs with v8 defaults and no thresholds. CI (`.github/workflows/ci.yml`) runs `npm test`
   but not the coverage variant. Coverage regressions pass silently.
2. **False-confidence tests.** `tests/panel/components/request-list-dom.test.ts` contains at
   least 4 tests (#7, #17, #19, #39) whose assertions are tautological — they pass regardless
   of implementation correctness.
3. **Untested orchestration layer.** All 4 files in `src/panel/controllers/` (network lifecycle,
   toolbar wiring, datalayer pipeline, filter callbacks) have **zero** direct tests. These are
   the highest-risk modules: they wire state, DOM, and Chrome APIs together.

Secondary gaps: `src/shared/escape.ts` (XSS-critical, 0 tests) and
`src/shared/cmp-detection.ts` (consent detection logic embedded in eval strings, 0 tests).

---

## Target Users / Stakeholders

- **Ondřej (maintainer)** — wants CI to catch regressions before they ship. Primary beneficiary.
- **Future contributors** — clear test patterns to follow when adding providers/features.
- **End users** — indirectly protected from XSS and consent-detection regressions.

---

## Success Metrics & KPIs

| Metric | Current | Target |
|---|---|---|
| CI coverage gate | None | Enforced threshold on every PR |
| False-confidence tests | ≥4 identified | 0 (all refactored to real assertions) |
| `controllers/` direct test coverage | 0 files | 4 files |
| `escape.ts` test coverage | 0 tests | Edge-case suite (XSS vectors, Unicode, null) |
| `cmp-detection.ts` test coverage | 0 tests | Eval-based detection tests (≥3 CMPs) |
| CI pipeline | lint+tsc+test+build | + `test:coverage` with threshold |

---

## Approaches Explored

### Approach A: Coverage-First (Recommended ✅)
Add coverage infrastructure + CI gate first, then fix gaps incrementally. Threshold is
baseline-aware (set to current % minus buffer) so it never blocks the initial PR — only
*prevents future regression*. Then layer on test-gap fixes.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 5/5 | 4/5 | 5/5 | 5/5 |

### Approach B: Tests-First
Write all missing tests first, add coverage gate last. Higher eventual coverage but no early
protection — regressions during the test-writing period go uncaught.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 4/5 | 4/5 | 4/5 | 4/5 |

### Approach C: Big-Bang Refactor
Refactor controllers for testability (extract pure selectors), then unit-test cleanly.
Transformative but high-risk — large blast radius, delays all other work.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 2/5 | 5/5 | 2/5 | 3/5 |

---

## Recommendation

**Approach A, executed as 4 sequential phases.** This matches the confirmed decisions:
baseline-aware threshold, CI workflow enhancement (modify existing `ci.yml`), integration-style
controller tests, and a shared mock factory to de-duplicate the existing `vi.hoisted()` pattern.

---

## Implementation Plan (4 Phases)

> **Execution order is strict**: Phase 1 → 2 → 3 → 4. Each phase is independently mergeable.

### Phase 1 — Coverage Infrastructure + CI Gate

**Goal**: Enforce a coverage threshold on every PR, preventing future regression.

**Files affected:**

| File | Change | New/Modified |
|---|---|---|
| `vitest.config.ts` | Add `test.coverage` section (provider, reporters, thresholds) | Modified |
| `package.json` | Add `@vitest/coverage-v8` to `devDependencies`; update `test:coverage` script | Modified |
| `.github/workflows/ci.yml` | Add `npm run test:coverage` step after `npm test` | Modified |

**Anchor points:**
- `vitest.config.ts:10-14` — the existing `test:` block; add sibling `coverage:` key
- `package.json:23` — existing `"test:coverage": "vitest run --coverage"` (stays, but threshold makes it fail on regression)
- `package.json:44-68` — `devDependencies` block; add `"@vitest/coverage-v8": "^4.1.5"` (version pinned in `package-lock.json:6070`)
- `.github/workflows/ci.yml:24` — after `- run: npm test`, add `- run: npm run test:coverage`

**Procedure:**
1. Add `@vitest/coverage-v8` to `devDependencies` (it is already resolved in `package-lock.json` as a transitive of `vitest@4.1.5`, but not declared explicitly — `npm run test:coverage` currently relies on the transitive resolution, which is fragile).
2. Add coverage config to `vitest.config.ts`:
   ```ts
   coverage: {
     provider: 'v8',
     reporter: ['text', 'text-summary', 'lcov'],
     include: ['src/**/*.ts'],
     exclude: ['src/types/**', 'src/**/index.ts', 'src/popup/**'],
     thresholds: {
       // SEEDED in step 4 — placeholder values below
       lines: 0, functions: 0, statements: 0, branches: 0,
     },
   },
   ```
3. Add CI step `- run: npm run test:coverage` after the existing `- run: npm test` line.
4. **Run `npm run test:coverage` locally**, read the `text-summary` table, and set each
   threshold to `floor(current_pct) - 2` (2-point buffer below baseline). Record the seeded
   values in the "Threshold Baseline" section below. This ensures the initial PR passes.
5. Verify: `npm run test:coverage` exits 0. Then intentionally delete a test file's body,
   confirm CI would fail (threshold breach), then revert.

**Acceptance criteria:**
- [ ] `npm run test:coverage` produces a summary table with lines/functions/statements/branches %
- [ ] CI runs `test:coverage` and fails if any metric drops below threshold
- [ ] Threshold values are documented in this SPEC (Threshold Baseline section)
- [ ] Initial PR with these changes passes CI

**Threshold Baseline** *(to be filled after step 4)*:
```
lines:       __% (baseline __% − 2)
functions:   __% (baseline __% − 2)
statements:  __% (baseline __% − 2)
branches:    __% (baseline __% − 2)
```

**Dependencies**: None. This is the foundation.

---

### Phase 2 — Tautology Cleanup

**Goal**: Remove false-confidence tests that pass regardless of correctness.

**Files affected:**

| File | Change | New/Modified |
|---|---|---|
| `tests/panel/components/request-list-dom.test.ts` | Fix or remove 4 tautological tests | Modified |

**Anchor points (specific tests to fix):**
- `request-list-dom.test.ts:348-355` — Test #7 "zobrazí provider dot se správnou barvou": asserts only `expect(dotEl).not.toBeNull()`. **Fix**: assert `dotEl.style.background` or `dotEl.dataset` carries the color, OR if jsdom cannot resolve it, assert the style attribute string contains the hex via `dotEl.getAttribute('style')`.
- `request-list-dom.test.ts:459-466` — Test #17 "přidá animationend listener": identical assertion to #16 (`classList.contains('new')`). **Fix**: spy on `row.addEventListener` and assert it was called with `'animationend'`, then dispatch the event and assert `.new` is removed.
- `request-list-dom.test.ts:480-488` — Test #19 "přidá visible row do cache": asserts `classList.contains('new')`, unrelated to cache. **Fix**: The cache (`_visibleRows` at `src/panel/components/request-list.ts:5`) is a **private module-level `Set<HTMLElement>` with NO getter export. It is observable only indirectly through the navigation functions (`navigateList`, `navigateToEdge` at `request-list.ts:289,327`) which iterate it, or via the exported mutators (`addToVisibleCache` at `request-list.ts:10`, `removeFromVisibleCache` at `request-list.ts:17`, `clearVisibleCache` at `request-list.ts:24`). **Two options** (pick one): (a) After `createRequestRow(data, true)`, call `navigateList(1, cb)` and assert the `cb` fires with that same row instance (proves it was added to the cache); after `createRequestRow(data, false)` call `navigateList` and assert `cb` does NOT fire with that row. (b) Alternatively, spy on `addToVisibleCache` (exported at `request-list.ts:10`) and assert it was called for visible rows only. **Do NOT attempt to import a `getVisibleCache()` symbol — it does not exist.**
- `request-list-dom.test.ts:703-712` — Test #39 "escapuje HTML": asserts `not.toBeNull()` twice. **Fix**: pass a URL with HTML metacharacters (`https://x.com/<script>`), then assert the rendered hostname/path element's `innerHTML` does **not** contain a literal `<script>` tag (or assert `esc` mock was called).

**Procedure:**
1. For each of the 4 tests, prefer **adding a real assertion** over deletion.
2. Where jsdom limits make assertion impossible (e.g., computed CSS), add a `// jsdom limitation: ...` comment and assert the closest observable proxy (mock call, attribute, dataset).
3. Run the full `request-list-dom.test.ts` suite — all 57 tests must still pass.
4. Unify test name language: this file uses Czech names while all other files use English. **Decision: convert to English** for consistency with the rest of the suite and the AGENTS.md "Code/identifiers stay in English" guidance.

**Acceptance criteria:**
- [ ] All 4 identified tests have assertions that would fail if the implementation broke
- [ ] Test names in `request-list-dom.test.ts` are in English
- [ ] Full suite still passes (`npm test`)
- [ ] No new tautological patterns introduced

**Dependencies**: Phase 1 complete (so any test-name churn is protected by the gate).

---

### Phase 3 — Security & Consent Test Gaps

**Goal**: Cover the two highest-risk untested shared modules.

#### 3a. `src/shared/escape.ts` — XSS escape

**Files affected:**

| File | Change | New/Modified |
|---|---|---|
| `tests/shared/escape.test.ts` | New comprehensive edge-case suite | New |

**Anchor points:**
- `src/shared/escape.ts:23-25` — `escapeHtml(str: unknown): string` — the single function under test
- `src/shared/escape.ts:8-16` — `HTML_ESCAPE_MAP` (7 chars: `& < > " ' \` $`)

**Test cases required:**
- Each of the 7 mapped characters individually → correct entity
- All characters in one string → all entities present, none surviving raw
- XSS payloads: `<script>alert(1)</script>`, `<img onerror=...>`, `javascript:`, template-literal
  injection `` `${evil}` ``, attribute-breakout `"><svg onload=...>`
- `null` → `''` (the `?? ''` null coalescing)
- `undefined` → `''`
- Numbers (`42` → `'42'`), booleans (`true` → `'true'`)
- Unicode (Cyrillic, emoji, CJK) → preserved unchanged
- Empty string → empty string
- Already-escaped input (`&amp;`) → double-escaped (`&amp;amp;`) — verify no idempotency assumption
- Very long input (10k chars) → no crash, no truncation

#### 3b. `src/shared/cmp-detection.ts` — Consent detection scripts

**Challenge**: This file exports **eval-string constants** (`GET_CONSENT_DATA_SCRIPT`,
`ACCEPT_ALL_SCRIPT`, `REJECT_ALL_SCRIPT`) — JS source code run via
`chrome.devtools.inspectedWindow.eval()` in the page context. They are not callable functions.

**Test strategy**: Evaluate the script string inside a sandboxed jsdom with mocked `window`
globals (OneTrust, UC_UI, Cookiebot, etc.), then assert the returned JSON.

**Files affected:**

| File | Change | New/Modified |
|---|---|---|
| `tests/shared/cmp-detection.test.ts` | New eval-based detection suite | New |
| `tests/shared/helpers/cmp-mock-window.ts` | Factory that builds a mock `window` for each CMP | New |

**Anchor points:**
- `src/shared/cmp-detection.ts:5-291` — `GET_CONSENT_DATA_SCRIPT` (the IIFE string)
- `src/shared/cmp-detection.ts:293-314` — `ACCEPT_ALL_SCRIPT`
- `src/shared/cmp-detection.ts:316-337` — `REJECT_ALL_SCRIPT`

**Helper design** (`cmp-mock-window.ts`):
```ts
export function mockOneTrustWindow(activeGroups = ',C0001,C0002,C0003,C0004,'): Window {
  // returns a window-like object with OneTrust, OnetrustActiveGroups, document.cookie, etc.
}
export function mockUserCentricsWindow(granted: Record<string, boolean>): Window { ... }
export function mockCookiebotWindow(consent: { necessary: boolean; marketing: boolean; ... }): Window { ... }
```

**Test procedure per CMP:**
```ts
it('detects OneTrust and reads active groups', () => {
  const win = mockOneTrustWindow(',C0001,C0002,'); // necessary + performance granted
  const result = evalInWindow(GET_CONSENT_DATA_SCRIPT, win);
  expect(result.cmp.name).toBe('OneTrust');
  expect(result.categories.find(c => c.type === 'necessary').granted).toBe(true);
  expect(result.categories.find(c => c.type === 'marketing').granted).toBe(false);
});
```

Where `evalInWindow` wraps the script in a `new Function()` with the mock window injected as
context. **Pitfall**: the script uses `window` directly — the helper must set the mock as the
global `window` for the function scope (via `with(win){ ... }` wrapper or `Function('window',
script)`).

**Test cases required:**
- OneTrust: 3 detection paths (OnetrustActiveGroups, GetDomainData API, OptanonConsent cookie fallback)
- UserCentrics: localStorage path + UC_UI API path
- Cookiebot: CookieConsent cookie parsing
- CookieYes: cookieyes-consent cookie
- Generic TCF: `__tcfapi` present → `cmp.type === 'tcf'`
- No CMP detected → `cmp === null`, empty categories
- Google Consent Mode: `google_tag_data.ics.entries` reading (granted/denied per storage type)
- ACCEPT_ALL / REJECT_ALL: each CMP variant calls the right method and returns the right tag

**Acceptance criteria:**
- [ ] `escape.test.ts` covers all 7 chars + XSS payloads + null/undefined + Unicode
- [ ] `cmp-detection.test.ts` covers ≥3 CMPs with both detected + categories-parsed assertions
- [ ] Helper file `cmp-mock-window.ts` is reusable and documented
- [ ] Both suites pass in CI

**Dependencies**: Phase 1 (coverage gate now protects these new tests).

---

### Phase 4 — Controller Integration Tests + Shared Mock Factory

**Goal**: Direct test coverage for the 4 orchestration modules + de-duplicate mock setup.

#### 4a. Shared mock factory (prerequisite)

**Problem**: `request-list-dom.test.ts` (lines 12-65) and `full-panel-workflow.test.ts`
(lines 18-217) each maintain ~200 lines of near-identical `vi.hoisted()` mock collectors for
`@/panel/state`. Controller tests would copy this a third/fourth time.

**Files affected:**

| File | Change | New/Modified |
|---|---|---|
| `tests/panel/helpers/mock-state.ts` | Shared `createMockState()` factory + `resetMockState()` | New |

**Design:**
```ts
export function createMockState(overrides?: Partial<PanelStateMocks>): PanelStateMocks {
  return {
    addRequest: vi.fn(),
    getAllRequests: vi.fn(() => []),
    getRequest: vi.fn(() => undefined),
    getRequestMap: vi.fn(() => new Map()),
    getConfig: vi.fn(() => DEFAULT_CONFIG),
    // ... all exported state functions
    ...overrides,
  };
}

export function installMockState(mocks: PanelStateMocks): void {
  vi.mock('@/panel/state', () => mocks);
}

export const DEFAULT_CONFIG: AppConfig = { /* shared, matches panel-fixture pattern */ };
```

This factory replaces the inline `vi.hoisted()` blocks. Existing tests can be migrated
incrementally (not required for this phase, but the factory must be compatible).

#### 4b. Controller tests

**Integration approach** (confirmed): use `setupFullPanelFixture()` from
`tests/panel/helpers/panel-fixture.ts:333` to load real `public/panel.html`, mock Chrome APIs,
and wire components together — then exercise the controller's exported/window-attached handlers.

**Files affected:**

| File | Change | New/Modified |
|---|---|---|
| `tests/panel/controllers/network-controller.test.ts` | Test request lifecycle | New |
| `tests/panel/controllers/filter-callbacks.test.ts` | Test filter wiring | New |
| `tests/panel/controllers/toolbar-controller.test.ts` | Test toolbar event wiring | New |
| `tests/panel/controllers/datalayer-controller.test.ts` | Test push pipeline | New |

**Anchor points + key behaviors per controller:**

**`network-controller.ts` (647 lines) — highest priority:**
- `network-controller.ts:497-528` — `receiveRequest()`: pause guard, indexing, prune trigger, filter check, RAF batching
- `network-controller.ts:132-250` — `pruneIfNeeded()`: respects `maxRequests` + `pruneRatio`, removes from state + DOM, decrements provider/nav counts, updates stats
- `network-controller.ts:320-366` — `clearNetworkData()`: clears state, DOM, badges, persisted storage, visible cache
- `network-controller.ts:374-460` — `restorePersistedRequests()`: rebuilds dividers from `_pageNavId` grouping, respects sort order
- `network-controller.ts:532-572` — `receivePageNavigation()`: inserts divider, captures consent snapshot
- `network-controller.ts:481-493` — `getExportHostname()`: URL parsing + sanitization fallback

**Test strategy**: call `window.receiveRequest(mockRequest())`, assert DOM row appears in
`#request-list`; fill past `maxRequests`, assert prune notification + row removal; call
`clearNetworkData()`, assert empty state restored.

**`filter-callbacks.ts` (23 lines) — trivial wiring:**
- `filter-callbacks.ts:11-18` — `doApplyFilters()`: calls `applyFilters` + `refreshHttpFilterPillStates` + `getViewModeManager()?.notifyFilterChange()`
- `filter-callbacks.ts:20-22` — `doUpdateActiveFilters()`

**Test strategy**: mock the 4 dependencies, call `doApplyFilters()`, assert all 4 invoked in
order, assert `notifyFilterChange` only called when manager exists (null-safe).

**`toolbar-controller.ts` (335 lines):**
- `toolbar-controller.ts:78-89` — `syncPauseUI()`: toggles `body.paused`, state, icon visibility
- `toolbar-controller.ts:95-101` — `syncCaptureStatus()`: status indicator class + tooltip
- `toolbar-controller.ts:129-311` — `initToolbarHandlers()`: click handlers for clear/pause/export/cookies/settings, search debounce, outside-click popover closing
- `toolbar-controller.ts:27-30` — `getActiveView()`: DOM-read heuristic (datalayer-context display)

**Test strategy**: `setupFullPanelFixture()`, call `initToolbarHandlers()`, simulate
`btn-pause.click()`, assert `body.paused` toggled + `state.setIsPaused` called; simulate
`btn-clear.click()` in network vs datalayer view, assert correct clear function called.

**`datalayer-controller.ts` (880 lines):**
- `datalayer-controller.ts:431-509` — `window.receiveDataLayerPush()`: early buffer, pause guard, enrichment, correlation count, nav stamping, RAF batching
- `datalayer-controller.ts:322-427` — `flushPendingDlPushes()`: batched DOM render, sort-order handling, divider counts
- `datalayer-controller.ts:101-127` — `dlClearAll()`
- `datalayer-controller.ts:131-166` — `dlApplyFilter()`
- `datalayer-controller.ts:692-746` — `window.insertDlNavMarker()`: marker insertion + highlight

**Test strategy**: call `window.receiveDataLayerPush(mockPush())`, assert row in `#dl-push-list`;
test nav marker stamping; test sort-order insertion position (asc vs desc); test flush batching
with `requestAnimationFrame`.

**Acceptance criteria:**
- [ ] `mock-state.ts` factory created and used by all 4 controller test files
- [ ] `network-controller.test.ts` covers receiveRequest + prune + clear (≥8 test cases)
- [ ] `filter-callbacks.test.ts` covers both exported functions (≥4 test cases)
- [ ] `toolbar-controller.test.ts` covers syncPauseUI + ≥3 toolbar handlers (≥8 test cases)
- [ ] `datalayer-controller.test.ts` covers receiveDataLayerPush + flush + clear (≥8 test cases)
- [ ] All controller tests use `setupFullPanelFixture()` or compatible integration setup
- [ ] Coverage for `src/panel/controllers/` rises from ~0% to ≥40% lines

**Dependencies**: Phases 1-3 complete. Mock factory (4a) must land before 4b.

---

## Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Coverage baseline is lower than expected (controllers untested) | High | Medium | Threshold is baseline−2, so initial PR passes regardless. Raise threshold incrementally in later PRs. |
| `cmp-detection.ts` eval-in-jsdom has scope issues (`window` binding) | Medium | High | Prototype the `evalInWindow` helper early; if blocked, fall back to testing `consent-panel.ts` integration instead (which consumes the scripts). |
| Controller integration tests are flaky (timing, RAF) | Medium | Medium | Use `vi.useFakeTimers()` + `vi.spyOn(requestAnimationFrame)`; follow patterns from `correlation.test.ts`. |
| Mock factory migration breaks existing tests | Low | Medium | Factory is additive only. Existing `vi.hoisted()` blocks are not refactored in this phase — migration is optional/future. |
| jsdom cannot resolve CSS values (color assertions) | High | Low | Already encountered in test #7. Assert via `getAttribute('style')` or mock-call spies instead of computed style. |

---

## Handoff to Implementation

- **Agent**: code-implementer (one phase per handoff, sequential)
- **Plan path**: `docs/specs/test-quality/SPEC.md` (this file)
- **Pre-conditions**: Node 20+, `npm ci` passes, all current tests green
- **Post-conditions**: CI enforces coverage threshold; 0 tautological tests; controllers + escape + cmp-detection have direct tests
- **Verification**:
  - `npm run test:coverage` exits 0 locally
  - Intentionally break an implementation → relevant test fails
  - CI pipeline passes end-to-end on PR

---

## Open Questions

1. **Threshold ratchet cadence** — after the initial baseline−2 threshold, how often to raise it? Recommendation: bump by 2% per sprint until reaching 80% lines. *(Deferred — not blocking.)*
2. **E2E/browser tests** — out of scope for this plan (Puppeteer + chrome.devtools mocking is a separate, larger effort). Noted for future.
3. **Snapshot tests** — intentionally excluded; decoded provider output is better tested with explicit assertions (existing pattern).
