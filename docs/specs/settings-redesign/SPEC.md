# Spec: Settings Drawer — UI/UX Redesign

## Problem Statement

Settings drawer (`#settings-popover`, toggle via gear icon `#btn-settings` in Row 1) is **functionally complete** but **visually and structurally inconsistent**. A user coming from the main toolbar — which uses clean Lucide icons, consistent spacing, and clear visual language — opens settings and finds a different design language:

1. **Mixed control alignment** — some controls are checkbox-on-left (`.popover-checkbox-label`), others are label-left/control-right (`.popover-row`). Within the same section, a checkbox may sit left-aligned while the adjacent `<select>` sits right-aligned, creating a zigzag eye path.
2. **Tabs lack icons** — the top-level `Network`/`DataLayer` split is text-only, while every other tab system in the app (main view tabs, view-mode switcher, detail tabs) uses Lucide icons (`cable`, `database`, etc.). Users can't recognize context at a glance.
3. **No explanations** — settings like "Correlation window", "Dim other sections", "Section accent bar" have no description. Marketers (the stated primary audience) cannot infer what they do.
4. **Categorical confusion** — "Appearance" section appears under the **Network** tab but is global (dark mode applies to everything). A user on the DataLayer tab has to switch tabs to change theme.
5. **Inconsistent section naming** — Network tab has "Display" + "Limits"; DataLayer tab has "DataLayer Display" + "DataLayer Tools" + "Limits". The redundant "DataLayer" prefix inside the DataLayer tab is noise.
6. **Visual weight** — the gear icon in Row 1 is small and sits among 4 other icons (Adobe, theme, info, live). It does not signal "this is where ALL your preferences live."
7. **Save confirmation** — `✓ Saved` flashes on every checkbox toggle, but there is no way to preview changes before they apply. For a redesign aimed at marketers, instant-apply is actually correct, but the constant flashing is noisy.

### Architectural Question (from user)
> *Does it make sense to have a universal settings where you configure both Network and DataLayer in one place?*

This spec evaluates whether the current 2-tab split is the right model, or whether settings should be reorganized differently.

---

## Target Users / Stakeholders

| User | Goal | Pain today |
|---|---|---|
| **Marketer / analyst** (primary) | Toggle dark mode, compact rows, adjust max captures. Never touches correlation window. | Too many options, no explanations, scared to change things. |
| **Implementer / tag manager** (secondary) | Tune correlation window, add validation rules, set DL limits. | Has to hunt through accordions; DL settings buried under a tab. |
| **Maintainer** (Ondřej) | Add new config keys without restructuring. | Current `renderXSection()` string-concat is verbose but works. |

---

## Current Structure (As-Is)

Sourced from `src/panel/components/settings-drawer.ts:433-450` (`renderTabContent`).

### Network tab
```
Appearance  (green accent)   → Dark mode
Display     (green accent)   → Sort order, Show empty params, Wrap values,
                               Auto-expand, Compact rows, Section accent bar,
                               Dim other sections (+ slider), Default detail tab
Limits      (cyan accent)    → Max requests, Auto-prune
```

### DataLayer tab
```
DataLayer Display (purple)   → Sort field, Sort order, Group by source
DataLayer Tools   (orange)   → Correlation window, Validation rules (expandable)
Limits            (cyan)     → Max DL pushes
```

**Footer:** Reset to defaults · Export · Import

---

## Issues Catalog (validated against code)

### A. Visual inconsistency (user-confirmed)
- **Anchor:** `settings-drawer.ts:214-281` (`renderDisplaySection`) — mix of `.popover-row` (label-left) and `.popover-checkbox-label` (checkbox-left) in the same section.
- **Impact:** Zigzag reading; users don't know where to look for the control.
- **Severity:** High for marketers.

### B. Missing icons on tabs
- **Anchor:** `panel.html:213-216` — `.popover-tab` buttons are text-only.
- **Compare:** `panel.html:25-34` — main tabs use `<i data-lucide="cable">` / `<i data-lucide="database">`.
- **Impact:** Context recognition failure; the popover feels disconnected from the app.

### C. No descriptions / tooltips
- **Anchor:** none of the `render*Section()` functions emit a description element. Only inline SVG icons sit beside labels.
- **Impact:** Marketers abandon settings; "Correlation window" is opaque.

### D. Appearance (theme) is global but lives under Network tab
- **Anchor:** `settings-drawer.ts:440` — `renderAppearanceSection()` only renders in the `network` case.
- **Impact:** DataLayer users can't find theme toggle without switching tabs. Also semantically wrong — dark mode is not a "Network" setting.

### E. Redundant "DataLayer" prefix in DL tab
- **Anchor:** `settings-drawer.ts:357-358` — section title is literally "DataLayer Display" inside the DataLayer tab.
- **Impact:** Visual noise, mild confusion.

### F. Footer reset uses `confirm()` browser dialog
- **Anchor:** `settings-drawer.ts:576-584` — `confirm('Reset all settings to defaults?...')`.
- **Impact:** Jarring native dialog breaks the polished popover aesthetic. Other destructive actions (clear cookies) use inline confirmation.

### G. Save confirmation flashes on every change
- **Anchor:** `settings-drawer.ts:17-25` — `showSaveConfirm()` runs on every `wireCheckbox`/`wireSelect` change.
- **Impact:** For instant-apply settings this is noisy; the `✓ Saved` badge is constantly animating.

---

## Approaches Explored

### Approach A: "Progressive Disclosure" — Unified single-panel with smart grouping

**Description:** Collapse the 2-tab split. One scrollable settings panel organized by *intent* not by *view*:
1. **General** (theme, default detail tab)
2. **Network** (sort order, max requests, auto-prune, display toggles)
3. **DataLayer** (DL sort, group by source, correlation window, validation, max pushes)
4. **Advanced** (section accent bar, dim others, dim intensity — the power-user cosmetics)

Search box (already exists) becomes the primary navigation. Accordion sections remember collapsed state. Every row gets a one-line description under the label.

**Business:**
- ✅ Marketers see a short "General" section first; power features are lower.
- ✅ Single mental model — no "wrong tab" problem.
- ❌ Longer panel; relies on search + collapsible sections to stay navigable.

**Technical:**
- Complexity: Medium. Restructure `renderTabContent()` to drop the switch, merge all sections, remove tab logic from `openSettings()`. Remove `DrawerTab` type.
- Risk: Low — all config keys and wiring stay; only grouping changes.
- Timeline: ~1 day.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 4/5 | 4/5 | 4/5 | 5/5 |

---

### Approach B: "Context-Aware Tabs" — Keep 2 tabs but fix everything else

**Description:** Preserve Network/DL tabs but (1) add Lucide icons to tabs, (2) pull "Appearance" into a third **General** tab, (3) unify all controls to label-left/control-right, (4) add descriptions to every row, (5) rename "DataLayer Display" → "Display".

**Business:**
- ✅ Familiar tab metaphor; minimal learning curve.
- ✅ Fixes all visual inconsistencies.
- ❌ Three tabs for a settings popover starts to feel crowded.
- ❌ "General" tab with one toggle (theme) is thin.

**Technical:**
- Complexity: Low-Medium. Add `DrawerTab = 'general' | 'network' | 'datalayer'`, move appearance render, restructure row templates, add `<p class="popover-row-desc">` elements, add icons to `panel.html` tabs.
- Risk: Low.
- Timeline: ~0.5–1 day.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 5/5 | 3/5 | 5/5 | 4/5 |

---

### Approach C: "Inline Contextual Settings" — Kill the universal settings popover

**Description:** Remove the central settings popover entirely. Move each setting to where it's contextually relevant:
- **Display toggles** (compact rows, wrap values, sort) → a "View" popover opened from the Row 2 context toolbar (next to the filter button).
- **Limits** (max requests, auto-prune) → the `#memory-bar` at the bottom — clicking it opens a small "Limits" popover.
- **DL-specific** (correlation, validation) → DataLayer detail toolbar.
- **Theme** → already has a dedicated `#btn-theme-toggle` in Row 1 (keep).
- **General** (default tab) → Info popover or removed (default is fine).

**Business:**
- ✅ Zero hunting — every setting is where you'd expect it.
- ✅ Solves the "universal settings doesn't make sense" question definitively.
- ❌ Biggest change; touches many components. Marketers may never discover some settings.
- ❌ Import/Export config loses its natural home (needs a new location).

**Technical:**
- Complexity: High. New popovers in Row 2, memory bar, DL toolbar. Migrate ~20 config keys. Significant CSS work.
- Risk: Medium — risk of fragmenting discoverability; need to ensure settings are findable.
- Timeline: ~2–3 days.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 2/5 | 5/5 | 2/5 | 3/5 |

---

## Recommendation

**Approach A (Progressive Disclosure)** with selective borrow from B.

**Rationale:**
1. The user asked whether universal settings makes sense. **Yes — but only if organized by intent, not by view.** Approach A directly answers this: one place, logical grouping, search-driven.
2. Approach A scores highest on Strategic Fit (5/5) because it addresses the marketer audience (short "General" at top, power features below) while keeping everything findable.
3. Approach C is intellectually cleanest but high-risk for a marketer audience that benefits from a single "settings" mental model. Recommend **deferring** C's ideas (contextual memory-bar popover) as a future enhancement, not the primary redesign.
4. From Approach B, borrow: **Lucide icons on tabs** (even if we collapse to one panel, a small section-icon next to each accordion header aids scanning) and **row descriptions**.

### Specific design decisions for Approach A implementation
- **Kill the Network/DL tab bar.** Replace with 4 intent-based accordion sections (General, Network, DataLayer, Advanced).
- **Unify control alignment:** all rows use label-left + description-below + control-right. Checkbox rows get the checkbox on the right (consistent with selects/ranges), not the left.
- **Add row descriptions:** every setting gets a one-line `<p class="popover-row-desc">` explaining what it does, in `var(--text-2)`.
- **Add section icons:** each accordion header gets a Lucide icon (General = `settings`, Network = `cable`, DataLayer = `database`, Advanced = `sliders-horizontal`).
- **Soften save confirmation:** instead of flashing `✓ Saved` on every toggle, show it only on explicit "destructive" changes (reset, import). For instant-apply toggles, rely on immediate visual feedback (the UI changes).
- **Replace `confirm()` with inline confirmation** for reset.
- **Keep footer** (Reset/Export/Import) — it's a good home for config management.

### Answer to the user's architectural question
> *Does it make sense to have universal settings?*

**Yes.** A single settings entry point matches the marketer mental model ("the gear icon = all my preferences"). The problem is not that settings are unified — it's that they're **split by view (Network/DL) instead of by intent (General/Network/DL/Advanced)**, and they lack descriptions. Approach A fixes the organization without fragmenting discoverability.

---

## Open Questions

1. **Descriptions copy:** Who writes the one-line descriptions for each setting? (I can draft them in the implementation plan, but they should be reviewed for accuracy.)
2. **"Advanced" section boundary:** Which settings qualify as "advanced"? Current proposal: `sectionAccentBar`, `sectionDimOthers`, `sectionDimOpacity`, `autoExpand`, `autoPrune`. Confirm or adjust.
3. **Reset confirmation UI:** Inline two-step (click "Reset" → button turns into "Confirm reset?" for 3s) vs. a small modal inside the popover. Preference?
4. **Should the save-confirmation flash be removed entirely**, or kept for import/reset only? (Recommendation: remove for toggles, keep for import.)
5. **Search behavior:** Currently search hides non-matching *sections*. Should it also auto-expand matching sections so the hit is visible? (Recommendation: yes.)
