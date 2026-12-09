# Optimization Plan — Dead Code & Export Cleanup

> **Status (2026-09-23):** Implemented as part of the 1.8.0 stabilization
> release. Note: `decoded-copy.ts` was repurposed (holds `getEventTypeCategory`)
> and has since been renamed to `event-category.ts` — see
> `docs/specs/stabilization-audit/`.

> **Goal:** Remove unreachable code and redundant `export` keywords that bloat
> the public API surface, plus consolidate the remaining duplicate
> implementations (HTML escape, collapse toggles, provider-count dual cache).
>
> **Constraint:** No behavior changes. Every change must keep `npm run build`
> and `npm run test` green.
>
> **Relationship to other plans:** This is a **complement** to
> `docs/optimization-plan-cleanup.md` (Approach C), which covers maskValue,
> clearSectionStates, nav-divider, validation rendering, and SVG chevrons.
> This document covers what that one does not.
>
> **Validation:** Dead-code claims (Change 1) were cross-checked against the
> full codebase via the `validate-spec` skill — all symbols confirmed to have
> **0 references** in `src/`, `tests/`, and HTML before deletion.

---

## Summary of Changes

| #  | Change                                   | Files touched | Lines saved (est.) | Risk        |
|----|------------------------------------------|---------------|--------------------|-------------|
| 1  | Remove 8 completely-dead symbols         | 4             | ~135               | 🟢 Very low |
| 2  | Remove `export` from 12 file-local fns   | 7             | 0 (clarity only)   | 🟢 Very low |
| 3  | Unify 4 HTML-escape implementations      | 4 + 1 new     | ~40                | 🟡 Low      |
| 4  | Unify collapse-toggle duplication        | 2 + 1 new     | ~25                | 🟡 Low      |
| 5  | Consolidate provider-count dual cache    | 2             | ~15                | 🟠 Medium   |
| **Total** |                                  | **~20**       | **~215**           |             |

---

## Change 1 — Remove completely-dead code (8 symbols)

> ✅ **Validated via validate-spec skill**: all 8 symbols have **0 references**
> anywhere in `src/`, `tests/`, or HTML. These are safe to delete.

### Problem

These exported symbols have **zero references** anywhere — not in `src/`, not
in `tests/`, not in HTML. They are unreachable from runtime.

| # | Symbol                            | File:line                                    | Notes                                                                   |
|---|-----------------------------------|----------------------------------------------|-------------------------------------------------------------------------|
| A | `copyDecodedValue`                | `src/panel/utils/decoded-copy.ts:7`          | **Exact duplicate** of `copyToClipboard` in `clipboard.ts`. Dead since. |
| B | `updateBadgeForActiveTab`         | `src/background/badge.ts`                    | Never called. `updateBadgeForTab` (popup-bridge.ts) is used instead.   |
| C | `initDetailContentDelegation`     | `src/panel/components/detail-pane.ts:439`    | Exported, **never imported**. Registers click delegation that never runs (see Decision below). |
| D | `openDlFilterPopover`             | `src/panel/components/dl-filter-popover.ts:53` | `toggleDlFilterPopover` calls it internally; nothing else imports it. |
| E | `renderDlPushListFull` (export)   | `src/panel/controllers/datalayer-controller.ts:266` | Called only internally (lines 368, 477, 752). `export` is redundant — keep the function, drop the `export`. |
| F | `toggleDlSortOrder`               | `src/panel/datalayer/state.ts:607`           | **Completely dead** — 0 refs in src AND tests. Delete entirely.       |
| G | `setCorrelationLookback`          | `src/panel/datalayer/state.ts:570`           | **Completely dead** — 0 refs in src AND tests. Delete entirely.       |
| H | `setCorrelationWindow`            | `src/panel/datalayer/state.ts:562`           | **Completely dead** — 0 refs in src AND tests. Delete entirely.       |

### Decision: `initDetailContentDelegation` — dead code OR missing init call?

This function registers event delegation on `#detail-content` for:
- Query tree collapse/expand (`.tree-toggle`)
- Header cookie toggle (`.header-row--cookie`)
- Header value reveal (`.header-reveal-btn`)
- Click-to-copy (`.param-value-copyable`)

It is **exported but never imported/called**. Two interpretations:

1. **Dead code** — remove it entirely. The interactions it wires may be handled
   elsewhere (e.g. query-tree `renderTree()` wires its own toggle; cookies may
   have a different handler).
2. **Missing init call (bug)** — `index.ts` should call it but doesn't,
   meaning these interactions are currently broken in the panel.

**Action required before removal:** Manually verify in a running DevTools panel:
- [ ] Does clicking a cookie header row collapse/expand the cookie list?
- [ ] Does the `.header-reveal-btn` mask/unmask header values?
- [ ] Does clicking a `.param-value-copyable` value copy it?

- If **yes** → the function is dead (handlers exist elsewhere). **Delete it.**
- If **no** → it's a bug: add `initDetailContentDelegation()` to `init()` in
  `src/panel/index.ts` (after `initTabHandlers()`, line ~371) instead of deleting.

> ⚠️ **This must be resolved empirically.** Do not delete blind.

### Plan

**A. `copyDecodedValue`** — delete the function (lines 7–27) from
`decoded-copy.ts`. The file still exports `getEventTypeCategory`, which is live.
After removal, consider renaming `decoded-copy.ts` → `event-category.ts`
(content-mismatch; cosmetic, optional).

**B. `updateBadgeForActiveTab`** — delete from `badge.ts`. Verify no HTML or
manifest references it.

**C. `initDetailContentDelegation`** — per Decision above.

**D. `openDlFilterPopover`** — remove `export` keyword (keep the function; it's
called internally by `toggleDlFilterPopover`). Also check `popover-manager.ts`
registration path.

**E. `renderDlPushListFull`** — remove `export` keyword only. The function
body stays (called internally 3×).

**F/G/H. Correlation/sort setters** — delete the entire function bodies from
`src/panel/datalayer/state.ts`. These are truly dead — no tests, no UI, no
internal callers. The getters (`getCorrelationWindow`, `getCorrelationLookback`)
**stay** (they are used by `correlation.ts`).

### Verification

```bash
npm run test      # 2599 tests must still pass
npm run build     # no new type errors
npm run lint      # clean
```

Manual:
- Copy a decoded param value → clipboard works (proves `copyDecodedValue`
  removal is safe — `copyToClipboard` handles it).
- Toggle DL filter popover open/close → works.
- DataLayer push list re-renders after prune / non-time sort → works.
- DataLayer correlation still shows related requests (proves getters stayed).

---

## Change 2 — Remove redundant `export` from file-local functions (12 symbols)

### Problem

These functions are `export`ed but used **only within their own file**. The
`export` keyword widens the public API for no benefit and makes future
refactoring harder (callers could grow to depend on them).

| # | Symbol                  | File                                              | Used internally at |
|---|-------------------------|---------------------------------------------------|--------------------|
| 1 | `PROVIDER_BRAND_COLORS` | `src/shared/provider-brand-colors.ts:10`          | `getProviderColor` |
| 2 | `getColorFromHash`      | `src/shared/provider-brand-colors.ts:114`         | `getProviderColor` |
| 3 | `SOURCE_COLORS`         | `src/shared/datalayer-constants.ts`               | `getSourceColor`   |
| 4 | `parseJSONToTree`       | `src/panel/utils/json-tree.ts:69`                | `renderQueryTreeHTML` |
| 5 | `renderTree`            | `src/panel/utils/json-tree.ts:211`               | `renderQueryTreeHTML` |
| 6 | `ensureProviderGroup`   | `src/panel/components/provider-filter/pill-rendering.ts:43` | `ensureProviderPill` |
| 7 | `incrementProviderCount`| `src/panel/components/provider-filter/pill-rendering.ts:218` | `ensureProviderPill`, `ensureProviderGroup` |
| 8 | `updateProviderCounts`  | `src/panel/components/provider-filter/pill-rendering.ts:248` | (internal) |
| 9 | `showProviderContextMenu`| `src/panel/components/provider-filter/pill-rendering.ts:403` | `ensureProviderPill` |
| 10| `setActiveButton`       | `src/panel/views/view-mode-switcher.ts:30`        | `initViewModeSwitcher` |
| 11| `clearNavPushCounts`    | `src/panel/datalayer/state.ts:275`               | `clearDlPushes`     |
| 12| `decrementNavPushCount` | `src/panel/datalayer/state.ts:269`               | `pruneDlPushes`     |
| 13| `storageKeyForDomain`   | `src/panel/views/pinned-store.ts`                | (internal)          |

### Plan

For each: remove the `export` keyword only. Do not change the function body.

**Special handling for re-exports:** Some symbols are re-exported through a
barrel file (`provider-filter/index.ts` re-exports from `pill-rendering.ts`).
Check the barrel's export list and remove the re-export there too if it becomes
the sole consumer (dead re-export).

### Pitfall — barrel file re-exports

`src/panel/components/provider-filter/index.ts` re-exports
`ensureProviderGroup`, `updateProviderCounts`, `showProviderContextMenu` from
`pill-rendering.ts`. If you remove `export` from `pill-rendering.ts` but leave
the barrel re-export, the build breaks. **Either:**
- (a) remove the barrel re-export too (preferred — they're internal), or
- (b) keep `export` on those specific symbols.

Use `grep` to confirm no external file imports the symbol via the barrel path
before removing the re-export.

### Verification

```bash
npm run build     # TypeScript catches missing exports immediately
npm run test
```

---

## Change 3 — Unify 4 HTML-escape implementations

### Problem

There are **four** different implementations of HTML escaping, each with a
slightly different character set:

| File                                      | Function      | Escapes                         |
|-------------------------------------------|---------------|---------------------------------|
| `src/panel/utils/format.ts:22`           | `esc()`       | `& < > " ' \` $` (most complete) |
| `src/panel/utils/json-tree.ts:27`        | `escapeHtml()`| `& < > " '`                      |
| `src/panel/utils/syntax-highlight.ts:22` | `escapeHtml()`| `& < > " ' \` $`                 |
| `src/panel/components/systems-pills.ts:64`| `escapeAttr()` | `& < > " '`                     |

The inconsistency is a latent XSS risk: `json-tree.ts` and `systems-pills.ts`
do **not** escape backtick or `$`, so template-literal injection is possible
if user-controlled data reaches them.

### Plan

1. **Create** `src/shared/escape.ts`:

   ```ts
   const HTML_ESCAPE_MAP: Record<string, string> = {
     '&': '&amp;',
     '<': '&lt;',
     '>': '&gt;',
     '"': '&quot;',
     "'": '&#39;',
     '`': '&#96;',
     '$': '&#36;',
   };

   /**
    * Escape a string for safe interpolation into HTML text or attribute values.
    * Covers all characters relevant to XSS in both text and template-literal
    * contexts: & < > " ' ` $
    */
   export function escapeHtml(str: unknown): string {
     return String(str ?? '').replace(/[&<>"'`$]/g, (m) => HTML_ESCAPE_MAP[m] ?? m);
   }
   ```

2. **`format.ts`**: remove local `ESCAPE_MAP` + `esc()`, re-export:
   ```ts
   export { escapeHtml as esc } from '@/shared/escape';
   ```
   (Keeps the `esc` name for backward-compat with ~15 callers.)

3. **`json-tree.ts`**: remove local `HTML_ESCAPE_MAP` + `escapeHtml()`,
   import from `@/shared/escape`. **Behavior change:** backtick and `$` now
   escaped (previously were not). Safe because tree node keys/values are data.

4. **`syntax-highlight.ts`**: remove local `HTML_ESCAPE_MAP` + `escapeHtml()`,
   import from `@/shared/escape`.

5. **`systems-pills.ts`**: remove local `escapeAttr()`, import `escapeHtml`
   from `@/shared/escape`, replace calls. Rename for clarity or alias.

### Pitfall — test fixtures may assert exact output

`format.test.ts` likely asserts `esc()` output. Since `esc()` is now a re-export
of `escapeHtml` with the **same** character set, tests should pass unchanged.
But `json-tree` and `systems-pills` tests may assert unescaped `` ` `` / `$` —
update those assertions.

### Verification

```bash
npm run test      # format.test.ts, json-tree tests, systems-pills tests
npm run build
# Manual: inject a value containing `<script>` and backticks into a decoded
# param — must render as text, not execute.
```

---

## Change 4 — Unify collapse-toggle duplication

### Problem

Two near-identical functions toggle page-section collapse:

| `toggleCollapse()` (network)                         | `toggleDlCollapse()` (datalayer)                     |
|------------------------------------------------------|------------------------------------------------------|
| `src/panel/controllers/network-controller.ts:552`    | `src/panel/controllers/datalayer-controller.ts:587`  |
| targets `.req-row[data-page-nav-id]`                 | targets `.dl-push-row[data-dl-nav-id]`               |
| calls `updateVisibleRowCache()`                       | does not                                             |

Both: read `dataset.navId`, toggle `collapsed` class on divider, then
add/remove `page-collapsed` on all matching rows.

> ✅ **CSS validated**: `.page-collapsed` rules exist in
> `styles/input.css:324` and `styles/panel/datalayer/push-list.css:120`.
> `.collapsed` on dividers exists in `page-divider.css:60` and
> `datalayer/nav-marker.css:61`. Both functions are live and target real CSS.

### Plan

1. **Create** `src/shared/section-collapse.ts`:

   ```ts
   /**
    * Toggle the collapsed state of a page-navigation section.
    * @param divider  The divider element whose section to collapse/expand.
    * @param rowSelector  CSS selector for rows belonging to this section,
    *   e.g. `.req-row[data-page-nav-id]` or `.dl-push-row[data-dl-nav-id]`.
    * @param scope  The list element to query within.
    */
   export function toggleSectionCollapse(
     divider: HTMLElement,
     rowSelector: (navId: string) => string,
     scope: ParentNode
   ): void {
     divider.classList.toggle('collapsed');
     const isCollapsed = divider.classList.contains('collapsed');
     const navId = divider.dataset.navId;
     if (!navId) return;
     const rows = scope.querySelectorAll(rowSelector(navId));
     for (const row of rows) {
       row.classList.toggle('page-collapsed', isCollapsed);
     }
   }
   ```

2. **`network-controller.ts`**: replace `toggleCollapse()` body with:
   ```ts
   toggleSectionCollapse(divider, (id) => `.req-row[data-page-nav-id="${id}"]`, $list);
   updateVisibleRowCache(); // network-specific
   ```

3. **`datalayer-controller.ts`**: replace `toggleDlCollapse()` body with:
   ```ts
   toggleSectionCollapse(divider, (id) => `.dl-push-row[data-dl-nav-id="${id}"]`, $list);
   ```

### Verification

```bash
npm run test
# Manual: click a page divider in Network list → section collapses.
# Click a nav marker divider in DataLayer list → section collapses.
```

---

## Change 5 — Consolidate provider-count dual cache (⚠️ Medium risk)

### Problem

Provider request counts are tracked in **two independent data structures**:

| Location                                            | Type                        |
|-----------------------------------------------------|-----------------------------|
| `src/panel/components/provider-filter/pill-rendering.ts:35` | `Map<string, number> _providerCounts` |
| `src/panel/controllers/network-controller.ts:45`   | `Record<string, number> _providerCounts` |

They must be kept in sync manually:
- `network-controller` maintains its own copy and calls `setProviderCounts()`
  to push into `pill-rendering`'s cache after prune.
- On clear, both must be reset (`resetProviderCounts()` + manual `for…delete`).

This is fragile — a future change updating one but not the other causes
silent count drift in the provider filter popover.

### Plan

1. **Make `pill-rendering.ts` the single source of truth.** Its
   `_providerCounts` Map already supports `incrementProviderCount`,
   `setProviderCounts`, `resetProviderCounts`.

2. **`network-controller.ts`**: remove its local `_providerCounts` Record.
   Replace all reads/writes with calls into `pill-rendering`'s API:
   - `receiveRequest` → `incrementProviderCount(data.provider)` (already
     called via `ensureProviderPill`, so the local copy may be fully redundant)
   - `restorePersistedRequests` → loop `incrementProviderCount` or batch-set
   - `pruneIfNeeded` → after splice, iterate removed and call a new
     `decrementProviderCount(provider)` (add to `pill-rendering.ts`)

3. **Add** `decrementProviderCount(provider: string)` to `pill-rendering.ts`:
   ```ts
   export function decrementProviderCount(provider: string): void {
     const c = (_providerCounts.get(provider) ?? 0) - 1;
     if (c <= 0) _providerCounts.delete(provider);
     else _providerCounts.set(provider, c);
     // recompute group total
   }
   ```

4. **Remove** `setProviderCounts(counts)` call from `pruneIfNeeded` (no longer
   needed — counts are maintained incrementally).

### Pitfall — restore path batch-sets counts

`restorePersistedRequests` builds counts by looping persisted requests. With a
single cache, either:
- (a) call `incrementProviderCount` per request (N DOM writes — slow for 500+), or
- (b) add a `bulkSetProviderCounts(record)` that sets the Map without touching
  DOM, then call `updateProviderCounts()` once after the loop.

**(b) is correct** — the current `setProviderCounts` already does this. Keep it
as the batch-set entry point, just remove the duplicate cache in
`network-controller`.

### Verification

```bash
npm run test
# Manual:
#  1. Load a page with multiple providers → popover counts correct.
#  2. Trigger prune (set maxRequests low) → counts decrement correctly.
#  3. Reload panel (restore persisted) → counts match.
#  4. Clear all → counts reset to 0.
```

---

## Execution Order

Changes are mostly independent. Recommended sequence:

1. **Change 1** (dead code) — resolve `initDetailContentDelegation` question
   first (manual check), then delete. ~25 min.
2. **Change 2** (export removal) — mechanical, ~15 min.
3. **Change 3** (HTML escape) — ~25 min, creates `shared/escape.ts`.
4. **Change 4** (collapse toggle) — ~20 min, creates `shared/section-collapse.ts`.
5. **Change 5** (provider-count cache) — ~40 min, highest risk, do last.

**Total estimated effort: ~2 hours.**

---

## Post-Cleanup Checklist

After all changes:

- [ ] `npm run lint` — no new warnings
- [ ] `npm run build` — compiles cleanly
- [ ] `npm run test` — all 2599 tests pass
- [ ] `npm run format:check` — Prettier clean
- [ ] Manual smoke test:
  - [ ] Copy decoded value → clipboard works
  - [ ] DL filter popover opens/closes
  - [ ] DataLayer list re-renders after prune
  - [ ] DataLayer correlation still works (getters survived)
  - [ ] Cookie header toggle + value reveal work (validates Change 1C decision)
  - [ ] HTML-escape: inject `<script>` + backtick into a param → renders as text
  - [ ] Section collapse works in both Network and DataLayer lists
  - [ ] Provider popover counts: live, after prune, after restore, after clear

---

## Out of Scope (deliberately excluded)

- **`dom.ts` triple-declaration pattern** (~460 lines of boilerplate) —
  eliminating it requires changing the lazy-cache access pattern across all
  consumers. Covered as out-of-scope in Approach C too.
- **`state.ts` get/set accessors** — intentional encapsulation.
- **`decoded-copy.ts` rename → `event-category.ts`** — cosmetic; do alongside
  Change 1A if desired, but not required.
- **Duplicate section-highlight logic** (`selectRequest` vs
  `applyDlSectionHighlight` vs `highlightLatestDlSection`) — the Network and
  DataLayer variants target different DOM scopes (`.req-row` vs
  `.dl-push-row`). Partially covered by Approach C's `clearSectionStates`.
  Full unification is risky because the two highlight paths read config
  differently. Defer.
- **Memory-bar fill duplication** (`status-bar.ts:44–65`) — two identical blocks
  for `$memFill` and `$memFillTop`. Low value, high churn risk. Defer.
