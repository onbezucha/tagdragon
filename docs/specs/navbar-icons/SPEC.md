# Spec: Navbar Icons & Toolbar Restructuring

## Problem Statement

TagDragon's unified toolbar has grown organically across 3 rows (88px total) and now suffers from **semantic inconsistency, scattered controls, and visual ambiguity**. The toolbar mixes global, per-tab, provider, and cookie actions without a clear information hierarchy. Key pain points:

1. **Duplicate trash icons** — `btn-clear` (per-tab, S2) and `btn-clear-all` (all data, S4) both use `trash-2`, differing only by position. Users cannot distinguish scope from icon alone.
2. **Filters scattered across 4 surfaces** — text search (Row 2), provider/HTTP filter popover (Row 3), DataLayer filter popover (Row 2 button), and "Reset filters" inside the Settings drawer footer.
3. **Two near-identical settings icons** — `btn-settings` (gear, S5) opens the Settings drawer; `btn-manage-systems` (settings-2, Row 3) opens the *same* provider filter popover as `btn-providers-row3` (filter icon, Row 3). Two icons, same destination.
4. **Adobe env switcher occupies visual center** of Row 1 permanently — it is always visible (idle state when no Adobe detected), but sits in the center position via `margin-left:auto`, which is not the most contextually relevant location.
5. **Cookies section (S4)** groups three related-but-infrequent actions (clear cookies, consent, clear all) between high-frequency sections, creating cognitive load.
6. **Info-popover documentation drift** — the "Toolbar icons" help section lists Network bar items that no longer exist as standalone buttons in the HTML.

The planned future additions (more Network view modes, DataLayer view modes) will worsen the crowding if the structure is not rationalized first.

## Target Users / Stakeholders

| Stakeholder | Interest |
|---|---|
| **Daily TagDragon users** (marketing engineers, tag managers) | Fast access to Pause/Clear/Filter/Export; predictable icon meanings |
| **Occasional / new users** | Discoverability of features (Consent, Env switcher, Stack view) without confusion |
| **Maintainer (Ondřej)** | Clean mental model of where each control belongs; extensibility for future view modes |

## Success Metrics & KPIs

| Metric | Current | Target |
|---|---|---|
| Distinct icon glyphs in toolbar | ~14 (with 2 duplicates) | ≤ 12, **zero duplicates** |
| Surfaces where "filtering" lives | 4 (search input, provider popover, DL popover, settings reset) | ≤ 2 (1 text search + 1 unified filter popover) |
| Buttons opening the *same* popover | 2 (`btn-providers-row3` + `btn-manage-systems` → same) | 1 button = 1 destination |
| Destructive "clear" buttons | 3 (per-tab, all, cookies) | 1 (per-tab only) |
| Info-popover "Toolbar icons" accuracy | ~50% (4 of 8 Network-bar icons don't exist as standalone buttons) | 100% matches actual HTML |
| Cognitive groups (countable action clusters) | ~6 fuzzy groups | 3–4 clearly delineated groups |

---

## Current State Audit

### Row 1 — Global Tab Bar (28px)

| Section | ID / class | Icon(s) | Action | Frequency |
|---|---|---|---|---|
| S1 | `#tab-switcher` | `cable`, `database` | Switch Network ↔ DataLayer | High |
| S2 | `.gtb-actions` | `pause`, `trash-2`, `download` | Pause / Clear (per-tab) / Export | High / Medium / Medium |
| S3 | `#adobe-env-badge` | dot + `chevron-down` | Open Adobe env switcher popover | Low (only Adobe users) |
| S4 | `.gtb-cookies` | `eraser`, `cookie`, `trash-2` | Clear cookies / Consent / Clear-all | Low / Low / Low |
| — | `.toolbar-separator` | — | Visual divider S4 ↔ S5 | — |
| S5 | `.gtb-right` | `sun`/`moon`, `settings`, `circle-help` + capture dot | Theme / Settings / Info / Live status | Low / Medium / Low / Passive |

**Issues identified in Row 1:**
- S3 (`adobe-env-badge`) is **always visible** — when no Adobe is detected, `setEnvBadgeIdle()` (`adobe-env-switcher.ts:129-149`) renders an idle state (opacity 0.5, "Adobe" label, neutral dot, no chevron). The badge is an intentionally permanent slot. However, it sits in the visual center via `.gtb-section--center { margin-left: auto }` (`global-tab-bar.css:43-50`), which is not the most contextually relevant location — it separates high-frequency actions (S2) from the rest of the row.
- S4 mixes "clear cookies" (eraser) and "clear all" (trash-2) — two destructive actions with no visual differentiation.
- S2 `btn-clear` (per-tab) and S4 `btn-clear-all` both use `trash-2`.

### Row 2 — Context Toolbar (28px, mutually exclusive)

| View | Left | Right |
|---|---|---|
| **Network** | `#filter-input` (text search) + regex hint | `#view-mode-switcher` (Stream / Grouped / Pinned / Stack) |
| **DataLayer** | `#dl-filter-input` (text search) | `#dl-btn-filter` (filter popover trigger) |

**Issues:**
- Network has view-mode switcher on the right; DataLayer has a filter button. The two contexts are structurally asymmetric.
- `dl-view-mode-switcher` block was removed (dead code, no JS handler) but planned to return — this is the future crowding risk.

### Row 3 — Systems Pills (28px, collapsible)

| Element | Icon | Action |
|---|---|---|
| `.systems-pills-row` | (dynamic pills) | Quick toggle provider visibility |
| `#btn-providers-row3` | `filter` + hidden badge | Open provider filter popover |
| `#btn-manage-systems` | `settings-2` | Open **same** provider filter popover |
| `#toolbar-collapse-handle` | (CSS grip) | Collapse/expand Row 3 |

**Issues:**
- Two buttons (`btn-providers-row3` + `btn-manage-systems`) open the identical popover — confirmed in `toolbar-controller.ts:283-294`.
- Row 3 is always visible by default; only collapses on user action. It consumes 28px even when the user never filters by provider.

### Cross-cutting: Filter surface inventory

| Where | What | Trigger |
|---|---|---|
| Row 2 left | Text search (regex for Network, `event:/key:/val:` for DL) | Typing in input |
| Row 3 right | Provider show/hide + HTTP status/method pills | `btn-providers-row3` or `btn-manage-systems` |
| Row 2 right (DL only) | DataLayer filter popover (categories) | `dl-btn-filter` |
| Settings drawer footer | "Reset filters" button | Inside settings |
| Systems pills themselves | Per-pill toggle (quick filter) | Click pill |

**Five distinct entry points to "filtering"** is the core inconsistency.

### Documentation drift

`info-popover.ts:307-344` lists toolbar icons in three groups (Global / Network / DataLayer bar). The Network bar group lists 8 icons. Of these, 3 (`search`, `download`, `pause`) match real standalone buttons, but **4 (`arrow-up-down` Sort, `wrap-text` Wrap, `maximize-2` Auto-expand, `align-justify` Compact) exist only inside the Settings drawer** — they are not standalone toolbar buttons. The `filter` Providers icon partially maps to `btn-providers-row3`. The help panel misrepresents the toolbar by showing Settings-drawer toggles as if they were top-level toolbar icons.

---

## UX Semantic Audit — Do the icons make sense?

> This section evaluates whether each toolbar icon earns its place from a pure
> UX standpoint: **semantic clarity, redundancy, discoverability, and whether
> the Settings drawer is a reliable home for configuration.**

### Audit principle

A well-designed toolbar obeys three rules:
1. **One glyph = one meaning.** The same icon must never mean two different things, and two icons must never trigger the same thing.
2. **Frequency dictates placement.** High-frequency actions sit on the surface; low-frequency actions hide one click away.
3. **Scope is visually distinguishable.** Destructive actions of different scope (per-tab vs global) must differ in icon, not just position.

TagDragon's toolbar currently **violates all three rules**. Here is the evidence.

### Rule 1 violations — "One glyph = one meaning"

| Glyph | Location A | Location B | Verdict |
|---|---|---|---|
| `trash-2` | `#btn-clear` (S2) — clears **active tab** data | `#btn-clear-all` (S4) — clears **all** data (Network + DataLayer) | 🔴 Same glyph, different scope. User cannot tell which is which from the icon. |
| `settings`-family | `#btn-settings` (gear, S5) → opens **Settings** drawer | `#btn-manage-systems` (settings-2, Row 3) → opens **Filters** popover | 🔴 Two settings-like icons, two different destinations. The "manage" gear is mislabeled — it opens filters, not settings. |
| `filter` | `#dl-btn-filter` (Row 2, DataLayer) → DL category filters | `#btn-providers-row3` (Row 3) → provider show/hide + HTTP pills | 🟡 Same glyph, genuinely different filter *domains*. Acceptable only if unified into one popover. |

**Hidden redundancy discovered during audit** (not visible in the audit above): the **"Delete cookies" action exists in two places** that both call the same function:
- `#btn-clear-cookies` (Row 1, S4) → `clearAllCookies()` (`toolbar-controller.ts:244`)
- `#consent-clear-cookies` (inside the Consent popover) → `clearAllCookies()` (`consent-panel.ts:261`)

This is a **semantic duplicate**: the toolbar icon is a shortcut to a button that already lives inside the Consent panel. The Consent popover even shows a hint ("Deletes all cookies on this site") right below its delete button — the toolbar icon duplicates this with no added context.

### Rule 2 violations — "Frequency dictates placement"

The toolbar mixes **high-frequency** actions (Pause, Clear, Search, Export) with **rare** actions (Clear cookies, Consent, Clear-all) in the same 28px row. Ranked by realistic session frequency:

| Action | Realistic frequency | Current placement | Verdict |
|---|---|---|---|
| Pause/Resume | Many times / session | S2 (surface) | ✅ Correct |
| Clear active tab | Several times / session | S2 (surface) | ✅ Correct |
| Export | Occasionally | S2 (surface) | ✅ Correct |
| Search | Constantly | Row 2 | ✅ Correct |
| Provider filter / view modes | Several times / session | Row 2 / Row 3 | ✅ Correct |
| **Clear cookies** | **Rare** (debugging consent) | **S4 (surface)** | 🔴 Over-exposed. Belongs inside the Consent popover where it already exists. |
| **Consent** | **Rare** (once per debugging session) | **S4 (surface)** | 🟡 Defensible on surface (it's a flagship feature), but currently an orphaned single-purpose icon. |
| **Clear-all** | **Rare** (reset between test scenarios) | **S4 (surface)** | 🔴 Over-exposed and confused with per-tab clear. |
| **Theme toggle** | **Once** (set preference, forget) | **S5 (surface)** | 🟡 Tolerable, but wastes premium space. |
| **Adobe env** | **Rare** (only Adobe sites) | **S3 (dead center)** | 🟡 Key feature per maintainer, but occupies visual center even when irrelevant. |

**Conclusion:** S4 (cookies/consent/clear-all) is a cluster of three rare, destructive actions occupying surface real-estate between two high-frequency zones. This breaks the frequency hierarchy.

### Rule 3 violations — "Scope is visually distinguishable"

Two destructive "clear" actions with **overlapping semantics** sit 60px apart in Row 1:

| Button | Scope | Icon | User mental model |
|---|---|---|---|
| `#btn-clear` (S2) | Active tab only (Network *or* DataLayer) | `trash-2` | "Clear what I see" |
| `#btn-clear-all` (S4) | Everything (both tabs + pinned) | `trash-2` | "Clear everything" |

A user hovering the wrong one gets no visual warning. There is also a **third "reset" tier** hiding in Settings:
- `#btn-popover-reset-filters` (Settings footer) — resets *filter state*
- `#btn-popover-reset-all` (Settings footer) — resets *all config to defaults*

So the "destroy / reset" family spans **4 buttons across 2 surfaces** (`btn-clear`, `btn-clear-all`, reset-filters, reset-all) with **3 different scopes** but overlapping iconography (`trash-2`, `trash-2`, plain button, plain button). This is the single biggest UX smell in the toolbar.

### Is the Settings drawer a reliable home?

**Partially.** The Settings drawer (`#settings-popover`, controlled by `settings-drawer.ts`) is well-structured (Network / DataLayer tabs, accordion sections, non-default indicators). But it is being **misused as a filter-resets dumping ground**:

| What lives in Settings | Belongs there? |
|---|---|
| Display options (sort order, wrap, compact, auto-expand) | ✅ Yes — configuration |
| Capture options (pause on navigate, max items, memory bar) | ✅ Yes — configuration |
| Validation rules | ✅ Yes — configuration |
| **`#btn-popover-reset-filters`** ("Reset filters") | 🔴 **No** — this resets *runtime filter state*, not configuration. It is a filter action masquerading as a setting. |
| **`#btn-popover-reset-all`** ("Reset to defaults") | 🟡 Borderline — resets config to factory defaults, which *is* a settings concern, but it sits next to reset-filters and reads as a sibling. |

**Root cause of the "unreliable settings" feeling:** the user opens Settings expecting *preferences* and finds two reset buttons of different nature (filter state vs config defaults) alongside import/export config. The mental model is muddled because **filtering is not configuration** — but it is stored next to it.

### Summary: What is genuinely redundant vs defensible

| Item | Redundancy verdict | Recommended home |
|---|---|---|
| `#btn-clear-cookies` (Row 1) | 🔴 **Fully redundant** with `#consent-clear-cookies` | **Delete** from Row 1; keep in Consent popover only |
| `#btn-manage-systems` (Row 3) | 🔴 **Fully redundant** with `#btn-providers-row3` | **Delete**; single Filters button in Row 2 |
| `#btn-clear-all` (Row 1) | 🔴 **Confused** with `#btn-clear`, rare frequency | **Delete** — per-tab clear is sufficient for 2-tab model |
| `#btn-popover-reset-filters` (Settings) | 🔴 **Misplaced** — filter action in config surface | **Move** to unified Filters popover footer |
| `#btn-clear` (Row 1) | 🟢 **Valid** — per-tab clear is high-frequency | Keep as sole destructive action on surface |
| `#btn-consent` (Row 1) | 🟢 **Valid** — flagship entry point to Consent popover | **Keep** as single cookie-related icon in S4 |
| Theme toggle (Row 1) | 🟢 **Not redundant**, but low frequency | Keep (cheap to leave) or defer to overflow later |
| Adobe env badge (Row 1 center) | 🟢 **Not redundant** (unique feature) | Move to right side with notification dot |
| `#dl-btn-filter` (Row 2) | 🟡 **Valid** but should merge with Network filter into one unified Filters popover | Merge into unified `▦ Filters` |

**Net:** Of ~14 toolbar glyphs, **3 are fully redundant** (clear-cookies, manage-systems, clear-all), **2 are misplaced** (reset-filters, dl-filter), and **2 are scope-confused** (the two trash-2). That is **7 of 14 icons with a semantic problem** — half the toolbar fails the "does this make sense?" test.

---

## Decisions (confirmed with maintainer)

| Decision | Choice | Rationale |
|---|---|---|
| Overall direction | **Approach B** — Unified Filter Bar, 3 rows preserved | Lowest risk, preserves always-visible provider pills |
| Clear/reset family | **Remove `#btn-clear-all`** — keep only per-tab `#btn-clear` | With 2 tabs, clear-all is marginal; per-tab is sufficient |
| Consent/cookies | **Consent-only** — remove `#btn-clear-cookies`, **keep `#btn-consent`** | Clear-cookies is redundant with Consent popover; consent icon stays as the single entry point to the Consent popover. S4 shrinks from 3 icons to 1. |
| Filters popover | **Context-aware** — different content per active tab | Simpler UI, no confusing cross-tab sections |
| Adobe env badge | **Move to right side + notification dot** | Frees center, draws attention when Adobe active |
| Phasing | **Single PR** — all changes together | Consistent result, no intermediate half-states |
| DL view modes | **Non-blocking** — design must accommodate, don't implement | Separate future phase |

---

## Approaches Explored

### Approach A: "Contextual Density" — Merge rows, group by verb

**Description:** Collapse the 3-row toolbar into 2 rows by merging Row 3 (systems pills) into Row 2 (context toolbar). Organize all actions by *verb* (capture, filter, view, manage) rather than by *scope* (global vs per-tab). The Adobe env switcher moves into the provider/filter popover area, appearing only when Adobe is detected.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 3/5 | 5/5 | 2/5 | 5/5 |

### Approach B: "Unified Filter Bar" — Keep 3 rows, consolidate filters only ⭐ CHOSEN

**Description:** Preserve the current 3-row layout and Row 3 systems pills (they stay visible as quick provider toggles). The change is *horizontal consolidation*: merge all filter entry points into a single "Filters" button + popover per context. Eliminate the DL-specific filter button, the redundant `btn-manage-systems`, and the Settings-drawer "Reset filters."

**Key moves:**
- `btn-providers-row3` and `btn-manage-systems` **both removed** from Row 3. A single `▦ Filters` button lives in Row 2 (right side), consistent across Network and DataLayer.
- The unified Filters popover is **context-aware**: Network shows provider pills + HTTP status/method; DataLayer shows source/event/key/ecommerce filters.
- Settings drawer "Reset filters" footer button → moves to the unified Filters popover.
- `#btn-clear-all` removed; per-tab `#btn-clear` is the only destructive clear.
- `#btn-clear-cookies` removed; Consent popover retains its delete-cookies button.
- `#btn-consent` (cookie icon) **stays** in S4 as the single entry point to the Consent popover.
- Adobe badge moves from center to right side (`.gtb-right`), with a notification dot when Adobe detected.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 4/5 | 4/5 | 4/5 | 4/5 |

### Approach C: "Progressive Disclosure" — Priority bar + overflow

**Description:** Redesign Row 1 around a **priority tier system**: only the top 4–5 most-used actions stay as visible icons; everything else goes into an overflow ("⋯ More") menu that opens a command-palette-style panel.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 4/5 | 3/5 | 3/5 | 3/5 |

---

## Provider Brand Icons Rollout (merged into this spec)

The implementation plan (`PLAN-2025-01-09.md`) also includes a second workstream: replacing colored dots with brand logos in three UI locations (Row 3 Systems Pills, Provider Breakdown, Stack View). This workstream is **complementary, not conflicting** with the navbar consolidation — they touch different parts of the same files.

### Current inconsistency

TagDragon has a complete icon system (`icon-registry.ts`, `getCachedIcon()`) used in 4 UI locations (filter popover, active filter bar, detail pane, info popover). But three locations still show **generic colored dots** instead of brand logos:

| UI location | Current visual | Has brand icon? |
|---|---|---|
| Row 3 — Systems Pills (`.systems-pill-dot`) | Colored dot (8px) | ❌ |
| Provider breakdown (`.pb-dot`) | Colored dot | ❌ |
| Stack view (`.stack-dot`) | Colored dot (8px) | ❌ |

### Synergy with navbar consolidation

After navbar consolidation removes the Filter + Manage action buttons from Row 3, the provider pills become the **sole visual content** of Row 3. Upgrading them from colored dots to brand icons maximizes the visual impact of the cleanup — the freed space and attention now showcases recognizable vendor logos (GA4, Meta, Adobe, etc.) instead of abstract color swatches.

### Decisions for brand icons (confirmed with maintainer)

| Decision | Choice | Rationale |
|---|---|---|
| Where to replace dots | **Row 3 Systems Pills + Provider Breakdown + Stack View** | Request list excluded (high-frequency render risk) |
| Fallback for providers without brand logo | **Group fallback** (category SVG from `GROUP_ICONS`) | All 9 groups have SVG — fallback never returns empty |
| Active/inactive (hidden) state | **Grayscale + dim** (matches filter popover `.ppill.inactive`) | Consistent with existing pattern |
| Icon size | **10px** (`--icon-xs` — new token) | Compact enough for dense UI; group SVGs stay crisp |

### Implementation notes

- **Icon system is pre-verified:** `icon-registry.ts` has 59 provider logos, `GROUP_ICONS` has 9 group SVGs, `getCachedIcon()` has a `Map` cache. No new icons needed.
- **`node.provider` field exists** in stack-view.ts (L344) — no data model change needed for stack view.
- **Duplicate CSS cleanup:** `.stack-dot` exists in both `views/stack.css` and `request-list.css` — the latter is a leftover and will be deleted.
- **`--provider-color` / `--provider-glow` cleanup:** After removing dots from Row 3 pills, these inline CSS vars become unused in `.systems-pill` — they will be removed from the render function (provider color remains visible via the brand icon).

Full implementation details: Phases 6-9 in `PLAN-2025-01-09.md`.

---

## Open Questions

All previously open questions have been answered in the "Decisions" table above. **No remaining questions.**

---

## Resolved Decisions (post-spec confirmation)

1. **Consent icon placement (confirmed):** The decision "consent-only" means: remove `#btn-clear-cookies` (redundant with Consent popover), **keep `#btn-consent`** (cookie icon) as the single entry point to the Consent popover. S4 shrinks from 3 icons to 1. This is final — `#btn-consent` must remain in Row 1.

2. **Provider brand icons (confirmed):** The second workstream (dots → brand icons in Row 3, breakdown, stack view) is merged into this spec's implementation plan. Decision rationale: the two workstreams share files (`systems-pills.css`, `systems-pills.ts`) and the navbar cleanup frames the brand icons better. Single PR.

---

## Next Steps

This SPEC is finalized. The implementation plan (merging navbar consolidation + provider brand icons) lives in `docs/specs/navbar-icons/PLAN-2025-01-09.md`.