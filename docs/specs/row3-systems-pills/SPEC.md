# Spec: Row 3 Systems Pills — Overflow & Collapse Redesign

## Problem Statement

TagDragon's **Row 3 (Systems Pills)** — the horizontal bar of provider pills
(`public/panel.html:165-171`) — has three compounding UX defects that make it
both visually confusing and functionally incomplete:

1. **Invisible collapse handle with no payoff.** The `#toolbar-collapse-handle`
   (`toolbar-controller.ts:269-275`) toggles `.collapsed` on `#toolbar-row-systems`,
   collapsing its height from 28px → 0. But `#unified-toolbar` has a **fix
   `height: 88px`** (`unified-toolbar.css:14`) that never shrinks. So collapsing
   Row 3 leaves a **28px empty gap** between the handle and the content area —
   the layout does not reflow, no space is reclaimed. The handle itself is a
   4px-tall bar with a 24×2px CSS grip (`systems-pills.css:127-147`), which reads
   as a border, not as a clickable control. Users cannot discover it.

2. **Hidden scrollbar + hard cap = dead zone.** The `.systems-pills-row` uses
   `overflow-x: auto` with `scrollbar-width: none` (Firefox) and
   `::-webkit-scrollbar { display: none }` (Chrome) — `systems-pills.css:28-41`.
   This hides the only affordance that scroll is possible. Worse,
   `systems-pills.ts:12` defines `MAX_PILLS = 12` and `renderSystemsPills()`
   applies `.slice(0, MAX_PILLS)` at line 37, so providers beyond rank 12 are
   silently dropped — the scrollbar never even engages for realistic provider
   counts. A site firing 20 pixels shows 12 pills; the other 8 are invisible
   with no "+N more" indicator and no way to reach them from Row 3.

3. **No overflow indicator.** Unlike `provider-breakdown.ts:46-47`, which already
   renders a `+${stats.length - 6}` chip when provider count exceeds 6, Row 3
   gives the user no signal that more providers exist beyond the visible set.

The maintainer has confirmed via the navbar-icons SPEC (`docs/specs/navbar-icons/SPEC.md:66-77`)
that Row 3's pills are the **sole remaining content** of Row 3 after the Filter
and Manage buttons were consolidated into Row 2's `#btn-filters`. The pills
should now be first-class citizens — but the current overflow behavior makes
them feel like an afterthought.

## Target Users / Stakeholders

| Stakeholder | Interest |
|---|---|
| **Daily TagDragon users** (marketing engineers, tag managers) | Quick visual scan of "which providers are firing here" + one-click toggle to hide a noisy provider |
| **Power users on tracking-heavy sites** (>12 providers) | Need to see/access ALL providers, not just the top 12 |
| **Users with narrow DevTools panels** | Row 3 must not break or become a dead zone when the docked panel is <400px wide |
| **Maintainer (Ondřej)** | Remove dead/confusing collapse logic; consistent overflow pattern with the rest of the UI |

## Success Metrics & KPIs

| Metric | Current | Target |
|---|---|---|
| Providers reachable from Row 3 | Top 12 only (`MAX_PILLS`) | **100%** — every detected provider is reachable from Row 3 |
| Overflow affordance present when overflowing | None (silent drop) | "+N" indicator always visible when overflowing |
| Dead UI elements | Collapse handle (no payoff, no discoverability) | **0** |
| Scroll interaction needed to see all pills | Yes (hidden scrollbar) | **0** — all interaction via visible "+N" affordance |
| Empty vertical space after any toggle | 28px gap after collapse | **0px** — toolbar never leaves dead space |

---

## Current State Audit (reality check)

### Row 3 DOM structure

`public/panel.html:162-171`:
```html
<div class="toolbar-row-systems" id="toolbar-row-systems">
  <div class="systems-pills-row" id="systems-pills-container">
    <!-- Dynamically rendered by systems-pills.ts -->
  </div>
</div>
<div class="toolbar-collapse-handle" id="toolbar-collapse-handle"
     data-tooltip="Toggle systems row"></div>
```

### Render pipeline

- `renderSystemsPills()` (`src/panel/components/systems-pills.ts:26`) — called
  from `status-bar.ts` whenever the request list updates. Reads
  `computeProviderStats()` (`src/panel/utils/provider-stats.ts:15`) which
  returns **all** providers sorted by count desc (no limit). The `.slice(0,
  MAX_PILLS)` at `systems-pills.ts:37` is the only place the cap is applied.
- `initSystemsPillsActions()` (`systems-pills.ts:83`) — attaches one delegated
  click handler on `#systems-pills-container` that calls
  `toggleProviderByName()` to hide/show a provider.
- Collapse handle wiring lives separately in
  `toolbar-controller.ts:268-275`.

### CSS anchors

| Selector | File:line | Role |
|---|---|---|
| `#unified-toolbar { height: 88px }` | `styles/panel/unified-toolbar.css:14` | Fix height — does NOT shrink on collapse |
| `.toolbar-row-systems` | `styles/panel/systems-pills.css:8-26` | 28px tall, `overflow: hidden`, has `.collapsed { height: 0 }` |
| `.systems-pills-row` | `styles/panel/systems-pills.css:28-41` | `overflow-x: auto`, hidden scrollbars |
| `.toolbar-collapse-handle` | `styles/panel/systems-pills.css:127-159` | 4px bar + 24×2px grip + rotated grip on `.collapsed` |

### Precedent: "+N more" already exists

`provider-breakdown.ts:46-47` — when provider count > 6, renders
`+${stats.length - 6}` chip. This is the established TagDragon pattern for
"there are more providers than we show inline." Row 3 should adopt the same
convention rather than silently dropping providers.

### Precedent: overflow measurement

`truncation.ts:13` shows the codebase already measures element overflow via
`scrollWidth > clientWidth + 2`. The same technique can be used to detect
pill overflow in Row 3.

### Cross-references to preserve

These call sites must remain valid after any refactor:
- `status-bar.ts:8` — `import { renderSystemsPills } from './systems-pills'`
- `panel/index.ts:67` — `import { initSystemsPillsActions, renderSystemsPills }`
- `dom.ts:308-312` — `get btnProviders()` (unrelated to Row 3 now, but the
  comment block references the Row 3 history)

---

## Decisions (confirmed with maintainer)

| Decision | Choice | Rationale |
|---|---|---|
| Overflow strategy | **Redesign pills with visible "+N" affordance** (no scrollbar, no silent drop) | Maintainer wants every provider reachable; hidden scrollbar is a dead affordance |
| Scrollbar | **Remove scroll entirely** — no horizontal scrolling in Row 3 | Maintainer rejected both "hidden" and "visible" scrollbar; wants fit-in-place + overflow to "+N" |
| Collapse handle | **Remove** (pending approach confirmation) | Current handle has no payoff (toolbar stays 88px); adds visual noise without reflowing layout |
| Artifact type | **SPEC.md** (this document) — explore before planning | Maintainer wants options surfaced before committing to a single design |

---

## Approaches Explored

### Approach A: "+N More" Dropdown Pill ⭐ preliminary recommendation

**Description:** Render as many pills as fit the available width, then append a
final `+N` pill that opens a dropdown popover listing the hidden providers with
the same toggle behavior. Eliminates `MAX_PILLS` cap entirely — every provider
is reachable either inline or via the dropdown. The collapse handle and its
controller logic are removed; `#unified-toolbar` keeps its fix 88px height
because Row 3 is always meaningful.

**How overflow detection works (reusing existing patterns):**
1. `renderSystemsPills()` renders ALL providers into the container (no slice).
2. After insertion, measure `container.scrollWidth` vs `container.clientWidth`
   (pattern from `truncation.ts:13`).
3. While overflowing, move the last visible pill into a hidden "overflow set"
   and replace it with a `+N` pill. Re-measure until fits.
4. Clicking `+N` opens a small popover (reuse provider-filter popover pattern)
   listing overflow providers with icon + name + count + toggle.

**Business:** Matches existing `provider-breakdown.ts:46-47` "+N more"
convention — consistent UX language. Every provider reachable. No hidden
scrollbar discovery problem. Removes confusing collapse handle.

**Technical:** Requires measurement logic (post-render DOM walk), a new small
popover component, and removal of the collapse controller branch. Re-measure on
panel resize (DevTools dock/undock, splitter drag). Medium complexity.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 3/5 | 5/5 | 3/5 | 5/5 |

**Risks:**
- Resize re-measurement must debounce to avoid layout thrash.
- Dropdown popover must close on outside-click (reuse
  `popover-manager.ts` `closeAllPopovers()`).
- The measurement walk is O(N) per render — fine for realistic provider counts
  (<50), but worth a guard.

### Approach B: Progressive Compaction (icons-only fallback)

**Description:** When pills don't fit, Row 3 first drops the provider NAME
(keeping icon + count badge). If they still don't fit at icon-only size, the
excess collapses into a `+N` dropdown. Two-tier compaction before reaching the
dropdown.

**Business:** Maximizes inline information density. Familiar pattern from
browser tab bars and IDE tabs.

**Technical:** Same measurement logic as Approach A, plus a second measurement
pass at compact width. Requires CSS states for both compact and full pill
variants. Higher complexity — two layout passes and a state transition.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 2/5 | 4/5 | 2/5 | 4/5 |

**Risks:**
- Icon-only pills lose the provider name — users must recognize brands. Mitigated
  by the existing brand-icon system (`icon-registry.ts` with 59 logos) but
  unknown providers fall back to group icons, which are less recognizable.
- Two-tier state adds visual instability (pills "shrink" on resize).

### Approach C: Provider-Grouped Expandable Clusters

**Description:** Replace the flat pill list with grouped clusters by category
(Analytics, Advertising, Consent, Tag Manager, etc.) using the existing
`PROVIDER_GROUPS` from `shared/categories`. Each cluster shows a header pill
with a count; expanding it reveals the individual provider pills inline (wraps
to a second visual row within Row 3, temporarily increasing its height) or in a
popover.

**Business:** Best for sites with 20+ providers — groups reduce cognitive load.
Leverages existing categorization infrastructure.

**Technical:** Requires `#unified-toolbar` height to become dynamic (88px →
~116px when a group expands), which reopens the "toolbar height" question the
collapse handle failed to solve. Significant rework of Row 3 layout.
High complexity.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 2/5 | 4/5 | 2/5 | 3/5 |

**Risks:**
- Dynamic toolbar height reintroduces the layout-shift problem.
- Most sites have <10 providers — grouping adds overhead for the common case.
- Overlaps with the provider-filter popover's existing group sections
  (`popover.ts`), risking duplication.

---

## Recommendation

**Approach A: "+N More" Dropdown Pill** is the preliminary recommendation.

**Why:**
1. **Consistency** — reuses the `+N more` convention already shipped in
   `provider-breakdown.ts:46-47`. Users learn one pattern.
2. **Solves all three defects** — removes collapse handle, eliminates hidden
   scrollbar, makes 100% of providers reachable.
3. **Lowest risk** — no dynamic toolbar height, no two-tier compaction state.
   The fix is additive (a new `+N` pill + popover) and subtractive (remove
   collapse handle + `MAX_PILLS` cap).
4. **Reuses existing infra** — `popover-manager.ts` for outside-click,
   `truncation.ts` pattern for measurement, provider-filter popover for the
   dropdown chrome.

**Trade-off accepted:** At very narrow widths, the inline area may show only
2-3 pills + the `+N` pill. This is acceptable — the dropdown always contains the
full list, and narrow DevTools panels are an edge case.

**Assumption needing validation:** Whether to keep `#unified-toolbar` at fix
88px (Row 3 always visible) or make it `height: auto` so the empty Row 3 case
(0 providers, pre-capture state) collapses cleanly. Currently
`renderSystemsPills()` early-returns at `requests.length === 0` leaving Row 3
visually empty but still 28px tall — the `+N` approach does not change this, but
it is worth deciding whether an empty Row 3 should auto-hide.

---

## Open Questions

1. **Empty-state behavior:** When 0 requests are captured, Row 3 is 28px of
   empty space. Should it auto-hide (toolbar shrinks to 60px until first
   request), or stay as reserved space (current behavior)? This affects
   `#unified-toolbar` height model.

2. **"+N" pill position:** Should the `+N` pill always be rendered last (after
   all fitting pills), or should it replace the LAST fitting pill's slot to
   guarantee visibility even at extreme widths?

3. **Dropdown vs. link to Filters popover:** The existing
   `#btn-filters` provider filter popover already lists all providers with
   toggle controls. Should the `+N` dropdown be a **new** mini-popover, or
   should clicking `+N` simply **open the existing Filters popover scrolled to
   the provider list**? The latter avoids duplicating UI but routes Row 3
   users through a heavier popover.

4. **Resize trigger source:** DevTools panels resize via (a) splitter drag,
   (b) dock/undock, (c) window resize. Which events should trigger pill
   re-measurement? A `ResizeObserver` on `#systems-pills-container` is the
   robust option but the codebase has no existing `ResizeObserver` usage
   (verified — only `truncation.ts` does one-shot measurement).

5. **Collapse handle removal scope:** Removing `#toolbar-collapse-handle`
   touches `panel.html:170-171`, `toolbar-controller.ts:268-275`, and
   `systems-pills.css:126-159`. Confirm full removal vs. keeping the HTML slot
   empty for future use.

---

## Next Steps

Once the maintainer confirms:
- The approach (A recommended)
- The answers to Open Questions 1-5

…this SPEC will be finalized and an implementation plan written to
`docs/specs/row3-systems-pills/PLAN-YYYY-MM-DD.md`.
