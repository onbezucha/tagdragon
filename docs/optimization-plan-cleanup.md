# Optimization Plan — Conservative Cleanup (Approach C)

> **Goal:** Eliminate real code duplication and boilerplate without changing
> architecture or public APIs. Low risk, high readability gains.
>
> **Constraint:** No behavior changes. Every change must keep `npm run build`
> and `npm run test` green.

---

## Summary of Changes

| # | Change | Files touched | Lines saved (est.) | Risk |
|---|--------|---------------|--------------------|------|
| 1 | Extract `maskValue()` to shared helper | 2 | ~8 | 🟢 Very low |
| 2 | Extract `clearSectionStates()` helper | 2 | ~30 | 🟢 Very low |
| 3 | Unify page divider / nav marker rendering | 2 | ~45 | 🟡 Low |
| 4 | Unify validation rule rendering | 1 | ~80 | 🟡 Low |
| 5 | Extract validation badge creation | 1 | ~15 | 🟢 Very low |
| 6 | Extract repeated SVG chevrons to constants | 3 | ~15 | 🟢 Very low |
| **Total** | | **~193 lines** | |

---

## Change 1 — Extract `maskValue()` to shared helper

### Problem

Identical masking logic exists in two files:

- `src/panel/detail-tabs/headers.ts` lines 28–34 — `maskValue()`
- `src/panel/components/detail-pane.ts` lines 511–516 — `maskValueForReapply()`

Both mask a string to `••••` + last 4 chars (or last 2 for values < 8 chars).
The detail-pane copy even has a comment: *"Mirrors the logic in headers.ts
maskValue()."*

### Plan

1. **Create** `src/panel/utils/mask-value.ts`:
   ```ts
   /** Mask a value, leaving the last few characters visible (last 4, or last 2 for short). */
   export function maskValue(value: string): string {
     if (value.length < 8) return `••••${value.slice(-2)}`;
     return `••••${value.slice(-4)}`;
   }
   ```

2. **`headers.ts`**: Remove local `maskValue()`, import from `../utils/mask-value`.
   Update call sites (lines 38, 62).

3. **`detail-pane.ts`**: Remove `maskValueForReapply()`, import `maskValue`,
   update the reveal-toggle call site (line 479).

### Verification

```bash
npm run test    # header masking tests must pass
npm run build   # no new type errors
```

---

## Change 2 — Extract `clearSectionStates()` helper

### Problem

The exact same 6-line DOM cleanup (removing `.section-active` and
`.section-dimmed` from page dividers and request rows) is duplicated **3 times**:

- `src/panel/components/detail-pane.ts` → `selectRequest()` lines 128–140
  (cleared on every request selection)
- `src/panel/components/detail-pane.ts` → `closeDetailPane()` lines 540–543
- `src/panel/controllers/network-controller.ts` → `pruneIfNeeded()` lines 143–154

Each block queries `.page-divider.section-active`,
`.page-divider.section-dimmed`, `.req-row.section-active`,
`.req-row.section-dimmed` and removes the classes.

### Plan

1. **Create** `src/panel/utils/section-states.ts`:
   ```ts
   /**
    * Clear all section-active / section-dimmed highlight classes
    * from page dividers and request rows in the list pane.
    */
   export function clearSectionStates(scope: ParentNode = document): void {
     scope.querySelectorAll('.page-divider.section-active')
       .forEach((d) => d.classList.remove('section-active'));
     scope.querySelectorAll('.page-divider.section-dimmed')
       .forEach((d) => d.classList.remove('section-dimmed'));
     scope.querySelectorAll('.req-row.section-active')
       .forEach((r) => r.classList.remove('section-active'));
     scope.querySelectorAll('.req-row.section-dimmed')
       .forEach((r) => r.classList.remove('section-dimmed'));
   }
   ```

2. **`detail-pane.ts`**:
   - `selectRequest()` — replace lines 128–140 with `clearSectionStates()`.
   - `closeDetailPane()` — replace lines 540–543 with `clearSectionStates()`.

3. **`network-controller.ts`**:
   - `pruneIfNeeded()` — replace lines 143–154 with `clearSectionStates()`.

### Verification

```bash
npm run test
# Manual: open a page with multiple navigations, select requests in
# different sections — accent bar and dimming must still work.
```

---

## Change 3 — Unify page divider / nav marker rendering

### Problem

Two functions render **nearly identical** page-navigation dividers:

| `createPageDivider()` | `renderDlNavMarker()` |
|-----------------------|----------------------|
| `src/panel/components/request-list.ts` lines 228–278 | `src/panel/datalayer/components/push-list.ts` lines 206–254 |
| class `page-divider` | class `dl-page-divider` |
| `nav.url` | `marker.url` |
| `nav.timestamp` | `marker.timestamp` |
| appends into `#request-list` | appends into `#dl-push-list` |

Both:
1. Parse URL → hostname + path (same `try/catch` block)
2. Format timestamp via `toLocaleTimeString('en-GB', …)` (identical options)
3. Build the same SVG chevron (`m6 9 6 6 6-6`) and favicon globe
4. Set `divider.title = url`

The only differences: the CSS class prefix (`page-divider` vs
`dl-page-divider`) and the `dataset` attribute names (`navId` vs `navId`,
`pageUrl` vs `navMarker`).

### Plan

1. **Create** `src/panel/utils/nav-divider.ts` — a shared renderer:

   ```ts
   interface NavDividerOptions {
     url: string;
     timestamp: string;
     /** CSS class prefix — 'page-divider' or 'dl-page-divider' */
     classPrefix: string;
     /** Dataset key for the nav ID */
     navIdAttr: string;        // 'navId'
     /** Extra dataset attributes to set */
     dataset?: Record<string, string>;
   }

   /**
    * Build a navigation divider element (page separator).
    * Shared between the Network list and the DataLayer push list.
    */
   export function createNavDivider(opts: NavDividerOptions): HTMLElement {
     // ... unified URL parsing, timestamp formatting, SVG injection
   }

   /** Format a timestamp as HH:MM:SS (en-GB locale). */
   export function formatNavTime(ts: string): string {
     return new Date(ts).toLocaleTimeString('en-GB', {
       hour: '2-digit', minute: '2-digit', second: '2-digit',
     });
   }
   ```

2. **`request-list.ts`**: Replace `createPageDivider()` body (lines 229–277)
   with a call to `createNavDivider({ classPrefix: 'page-divider', … })`.

3. **`push-list.ts`**: Replace `renderDlNavMarker()` body (lines 207–253)
   with a call to `createNavDivider({ classPrefix: 'dl-page-divider', … })`.

### Verification

```bash
npm run test
# Manual: navigate between pages, check both Network list and DataLayer list
# show dividers with correct hostname, path, and time.
```

---

## Change 4 — Unify validation rule rendering (settings-drawer)

### Problem

`renderPopoverValidationRules()` (lines 757–812) and
`renderPopoverCustomRules()` (lines 814–890) in
`src/panel/components/settings-drawer.ts` are **~80% identical**.

Both:
1. Get the rules list container, clear its `innerHTML`
2. Filter rules (preset = `!startsWith('custom-')`, custom = `startsWith('custom-')`)
3. Compute a priority index offset
4. For each rule: build a row with priority span, ON/OFF toggle, name span,
   move-up button, move-down button (custom rules also add a delete button)
5. Attach the same `toggle` click handler (identical 6-line body)

### Plan

1. **Add a parametrized renderer** in `settings-drawer.ts`:

   ```ts
   interface RuleRowOptions {
     containerId: string;          // 'cfg-val-rules-list' or 'cfg-val-custom-rules'
     isCustom: boolean;            // adds delete button if true
     indexOffset: number;          // base priority for custom rules
   }

   function renderRuleList(opts: RuleRowOptions): void {
     const $list = document.getElementById(opts.containerId);
     if (!$list) return;

     const allRules = dlState.getValidationRules();
     const rules = opts.isCustom
       ? allRules.filter((r) => r.id.startsWith('custom-'))
       : allRules.filter((r) => !r.id.startsWith('custom-'));

     $list.innerHTML = '';

     rules.forEach((rule, index) => {
       const priorityIndex = opts.indexOffset + index;
       const row = buildRuleRow(rule, priorityIndex, opts.isCustom);
       $list.appendChild(row);
     });

     if (rules.length === 0 && !opts.isCustom) {
       $list.innerHTML = '<div class="popover-empty-state">No preset rules</div>';
     }
   }

   function buildRuleRow(rule, priorityIndex, isCustom): HTMLElement {
     // Shared: priority span, toggle button (with identical handler),
     // name span, move-up/move-down buttons
     // Custom-only: delete button with its handler
   }
   ```

2. **Replace** `renderPopoverValidationRules()` with
   `renderRuleList({ containerId: 'cfg-val-rules-list', isCustom: false, indexOffset: 0 })`

3. **Replace** `renderPopoverCustomRules()` with
   `renderRuleList({ containerId: 'cfg-val-custom-rules', isCustom: true, indexOffset: presetCount })`

### Pitfall — keep the toggle handler logic identical

The current toggle handlers in both functions are **identical** (lines 778–785
and 840–847). Consolidating them is safe. The delete button handler
(lines 867–874) must stay scoped to custom rules only.

### Verification

```bash
npm run test
# Manual: open Settings → DataLayer → Validation rules, toggle rules ON/OFF,
# add a custom rule, reorder with move-up/move-down, delete a custom rule.
```

---

## Change 5 — Extract validation badge creation (push-list)

### Problem

In `src/panel/datalayer/components/push-list.ts`, the validation error
indicator (red dot + count badge) is built **twice** with identical markup:

- `createDlPushRow()` lines 156–168
- `updateDlRowValidation()` lines 689–699

Both create a `.dl-validation-dot.has-errors` span with a tooltip and append
a `.dl-validation-badge` child with the error count.

### Plan

1. **Extract** a local helper in `push-list.ts`:

   ```ts
   function buildValidationDot(valErrors: ValidationError[]): HTMLElement {
     const dot = document.createElement('span');
     dot.className = 'dl-validation-dot has-errors';
     const lines = valErrors.map((e) => `• ${e.ruleName}: ${e.checkMessage}`);
     dot.title = `${valErrors.length} validation error(s):\n${lines.join('\n')}`;
     const badge = document.createElement('span');
     badge.className = 'dl-validation-badge';
     badge.textContent = String(valErrors.length);
     dot.appendChild(badge);
     return dot;
   }
   ```

2. **`createDlPushRow()`** lines 158–168 →:
   ```ts
   const dot = buildValidationDot(valErrors);
   row.querySelector('.dl-push-primary')?.insertBefore(dot, row.querySelector('.dl-push-index'));
   ```

3. **`updateDlRowValidation()`** lines 690–699 →:
   ```ts
   if (errors.length > 0 && !existing) {
     const dot = buildValidationDot(errors);
     row.querySelector('.dl-push-primary')?.insertBefore(dot, row.querySelector('.dl-push-index'));
   }
   ```

### Verification

```bash
npm run test
```

---

## Change 6 — Extract repeated SVG chevrons to constants

### Problem

The same chevron SVG (`<path d="m6 9 6 6 6-6"/>`) is inlined in:

- `src/panel/components/request-list.ts` line 256 (`createPageDivider`)
- `src/panel/datalayer/components/push-list.ts` line 234 (`renderDlNavMarker`)
- `src/panel/components/settings-drawer.ts` line 191 (`sectionWrap`)
- `src/panel/views/stack-view.ts` line 316 (`buildNodeRow`)
- `src/panel/views/grouped-view.ts` lines 291–301 (`buildGroupEl` — built via DOM API)

Similarly, the favicon globe SVG appears in both divider functions.

### Plan

1. **Add** to `src/panel/utils/nav-divider.ts` (created in Change 3) or a new
   `src/panel/utils/svg-fragments.ts`:

   ```ts
   /** Down-pointing chevron (12×12). */
   export const CHEVRON_DOWN_SVG =
     '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>';

   /** Globe favicon placeholder (16×16). */
   export const GLOBE_SVG =
     '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>';
   ```

2. **`settings-drawer.ts`**: `sectionWrap()` already inlines the same chevron
   at line 192. Replace with the constant.

3. **`stack-view.ts`** line 316: replace inline chevron string with the constant.

4. **`request-list.ts`** and **`push-list.ts`**: replaced automatically by
   Change 3 (the unified divider renderer uses the constants).

> **Note:** `grouped-view.ts` builds its chevron via the DOM API
> (`createElementNS`) rather than `innerHTML`, so it cannot use a string
> constant without refactoring to `innerHTML`. Leave it as-is — it's a single
> occurrence and changing the pattern would exceed the "low-risk" scope.

### Verification

```bash
npm run build
npm run test
# Visual: check chevrons in page dividers, settings accordions, stack nodes.
```

---

## Execution Order

Changes are independent and can be done in any order, but the recommended
sequence minimizes context-switching:

1. **Change 1** (maskValue) — 5 min, warm-up
2. **Change 6** (SVG constants) — 10 min, creates files Change 3 depends on
3. **Change 3** (nav divider) — 20 min, builds on Change 6
4. **Change 2** (section states) — 10 min
5. **Change 5** (validation badge) — 10 min
6. **Change 4** (validation rule rendering) — 30 min, most complex

**Total estimated effort: ~90 minutes.**

---

## Post-Cleanup Checklist

After all changes:

- [ ] `npm run lint` — no new warnings
- [ ] `npm run build` — compiles cleanly
- [ ] `npm run test` — all tests pass
- [ ] `npm run format:check` — Prettier clean
- [ ] Manual smoke test:
  - [ ] Header reveal toggle masks/unmasks correctly
  - [ ] Section highlight (accent bar + dimming) works on request selection
  - [ ] Page dividers render in both Network and DataLayer lists
  - [ ] Settings → Validation rules: toggle, add, reorder, delete all work
  - [ ] Chevron icons render in dividers, settings, and stack view

---

## Out of Scope (deliberately excluded)

These were considered but excluded to keep risk low:

- **`state.ts` get/set boilerplate** — the 30 accessor pairs are intentional
  encapsulation; removing them would expose `filterState` directly and weaken
  type safety. Leave for a future state-management refactor.
- **`dom.ts` triple-declaration pattern** — eliminating it requires changing
  the lazy-cache access pattern across all consumers. Higher risk than
  Approach C allows.
- **`grouped-view.ts` DOM-API chevron** — single occurrence, different pattern
  (createElementNS vs innerHTML). Not worth the pattern change.
- **Inline styles → CSS classes** — moving inline styles (e.g. pinned-view
  empty state) to a stylesheet requires CSS file changes and visual QA.
  Defer to a separate CSS-cleanup pass.
