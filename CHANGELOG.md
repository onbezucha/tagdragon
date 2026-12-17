# Changelog

All notable changes to TagDragon will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Security
- DataLayer filter popover: event-name / key / source values taken from the inspected page
  are now HTML-escaped (they were interpolated raw into `innerHTML`; the strict extension CSP
  already blocked script execution, but markup could still be injected).
- Removed `web_accessible_resources` — pages could probe `chrome-extension://<id>/dist/data-layer-main.js`
  to detect that TagDragon is installed. The script is injected via `scripting.executeScript`,
  which does not need it.
- Copy cURL: the HTTP method is now shell-quoted.
- Background message listeners now validate the sender: privileged messages (Adobe redirect,
  cookie deletion, script injection, popup state) are accepted only from extension pages, and
  data-layer relay messages only from the content-script bridge.

### Fixed
- DataLayer panel "Re-inject" fallback sent `INJECT_DATALAYER` without a `tabId`, so the
  background silently ignored it.

### Security (tests)
- New tests render hostile page data (headers, cookies, response, query, decoded params) through the
  panel renderers and assert no markup or event handlers survive.
- New tests guard manifest permissions / CSP and the popover escaping.

## [1.9.0] - 2026-12-09

### Changed
- Panel redesign: a single 44px toolbar (tabs, search, view modes, Live/pause, Clear, ⋯ menu)
  replaces the three toolbar rows. Export, Cookie consent, Adobe environment, Delete cookies,
  Clear all data, theme, Settings and About live in the ⋯ menu (keyboard navigable).
- Providers moved to a collapsible left drawer with search, HTTP filters and per-provider
  rows (click a row to show/hide it, no extra switch); collapsed it stays as an icon rail with counts and tooltips. State is remembered.
- Status bar shows live Consent and Adobe environment pills.
- Compact request detail header; higher-contrast text tokens; readable provider names in the
  light theme; toolbar collapses to icons on narrow panels.

### Fixed
- Provider counts were doubled (each request was counted twice).
- Detail pane Copy URL / cURL / params buttons did nothing.
- E-commerce reconciliation panel in the DataLayer detail had no styling.
- Splitter ignored the drawer width and could squeeze the detail pane to a few pixels.
- Missing `log-out` Lucide icon (Exit read-only button in the saved-session banner) logged
  "icon name was not found"; a test now checks every `data-lucide` name is registered.
- Content-script bridge no longer throws `Extension context invalidated` in pages that
  were open when the extension was reloaded.
- Provider names in the request list ignored the light-theme contrast fix (inline colour
  overrode the stylesheet).
- Duplicate `id` and broken `aria-controls` on the detail tab panel; dialogs container no
  longer hidden from assistive tech.

### Docs
- README rewritten with product overview and screenshots (`assets/screenshots/`);
  keyboard-shortcut table corrected to match the app.
- Stale `Ctrl+L` / `Ctrl+F` shortcuts removed from the docs.

### Removed
- Legacy Row 3 "systems pills" (module, popover, styles), the unused copy dropdown styles and
  other dead CSS/DOM getters.

## [1.8.0] - 2026-09-23

Stabilization release — DataLayer tab bug fixes (BUG-1..9), the new Session
module (Phase 7), and deep-audit polish (docs/specs/stabilization-audit/).

### Added
- Session module (Phase 7): save the captured dataLayer as a session, browse
  saved sessions, load them in read-only mode, export JSON / Markdown report /
  e-commerce CSV / consent audit CSV, delete. E-commerce PII fields are
  redacted in saved sessions.
- Save Session button is disabled while there is nothing to save (enables
  automatically on first captured push).
- Coverage gate in `npm run test:coverage` + CI step; tests for
  `escapeHtml`, session CSV exporter, telemetry opt-in, provider priority
  collisions.

### Fixed
- DataLayer timeline: O(1) index lookups after prune/clear via a maintained
  timeline index map (BUG-1).
- Clear-filters restores the pre-filter state and shows a transient hint (BUG-3).
- Cached event-name counts evict least-frequent entries instead of random ones
  when the cache is full (BUG-6).
- Script tracker polling runs only while Stack View is visible (lazy
  start/stop lifecycle, BUG-8).
- Search-as-regex heuristic no longer treats a lone `/` as a regex (requires
  trailing slash and valid flags, BUG-9).
- Keyboard shortcuts (`/`, `e`, `t`, `1-5`) no longer fire while the systems
  overflow ("+N") popover is open.
- Overlapping session toasts no longer restore a stale message after the
  sequence ends.
- Adobe env config reset failures are logged instead of silently swallowed.
- Network tab CSV export includes the header row again.

### Removed
- Dead code: `toggleDlSortOrder`, `setCorrelationLookback` (unreachable,
  test-only), and the unfinished session-compare feature
  (`compareSessions` + `compare-view.ts`).
- `src/panel/utils/decoded-copy.ts` renamed to `event-category.ts`
  (misleading name left over from a removed copy function).

## [1.7.0] - 2026-07-25

### Changed
- Documentation overhaul — updated README.md, CONTRIBUTING.md, CHANGELOG.md, AGENTS.md, .gitignore, .prettierignore to reflect current project state (59 providers, 115 test files, GitHub Actions CI/CD, 32 CSS modules)
- Renamed JEAN.md → AGENTS.md to follow canonical Jean2 convention

## [1.6.1] - 2026-07-17

### Fixed
- Removed unused `tabs` permission (Chrome Web Store violation: Purple Potassium)

## [1.6.0] - 2026-04-08

### Added
- ESLint + Prettier — code style enforcement with TypeScript rules; `npm run lint`, `npm run format`, `npm run format:check`
- Pre-commit hooks — Husky + lint-staged automatically lints and formats staged `.ts` files before each commit
- Bundle analysis — `npm run analyze` builds with rollup-plugin-visualizer and opens `dist/stats.html`
- `CONTRIBUTING.md` — setup guide, available scripts, step-by-step provider contribution instructions, PR guidelines
- `SECURITY.md` — vulnerability reporting policy and extension security scope
- CI pipeline improvements — lint and format checks added before build step

### Fixed
- DataLayer sort order — batched pushes (e.g. on DevTools open) now render in correct order for `desc` sort; previously the batch was prepended as oldest-first, making newest appear at the bottom
- DataLayer sort — `keycount` and `source` sort fields now trigger a full list re-render on new pushes instead of appending in arrival order
- DataLayer group by source — "Group by source" setting is now persisted across DevTools sessions via `AppConfig`; previously the setting reset to `false` on every open
- `clearDlPushes()` no longer resets `dlGroupBySource` — sort/view preferences are independent of captured data
- Removed unused `getValidationErrors` and `setValidationErrors` imports from `panel/index.ts` (TypeScript warnings)

### Changed
- `panel/index.ts` — `initKeyboardHandlers` extracted to `src/panel/keyboard-shortcuts.ts`; `initSplitter` extracted to `src/panel/splitter.ts`
- Replaced all `any` type assertions with precise types: `_categorized` field added to `ParsedRequest`, `Window._getHeavyData` declared via `declare global`, Chrome API callbacks typed with `unknown` + type guards
- `dlGroupBySource` added to `AppConfig` (default `false`)

## [1.5.6] - 2026-07-17

### Added
- DataLayer validation engine — rule-based push validation with preset rules (required keys, key types, forbidden keys) and custom rule support
- DataLayer watch paths — pin specific dot-notation paths in the Live Inspector for focused monitoring (up to 10 paths)
- DataLayer group by source — organize push list by source (GTM, Tealium, Adobe, Segment, digitalData)
- DataLayer sort — configurable sort by time, key count, or source (persisted across sessions)
- DataLayer auto-prune — automatically prunes oldest pushes when limit (1000) is reached
- DataLayer configurable correlation window — adjustable forward window and lookback for correlation matching
- DataLayer filter popover — filter pushes by event name, key existence, e-commerce events, and source
- Provider icon caching — `src/panel/utils/provider-icon.ts` with `buildGroupIcon()` and `getCachedIcon()` for fast SVG icon rendering
- `src/types/har.ts` — HAR post data interface type
- `src/types/index.ts` — barrel re-export of all type modules

### Changed
- Reorganized DataLayer panel files into `components/` (push-list, push-detail, live-inspector) and `utils/` (diff-renderer, ecommerce-formatter, correlation, reverse-correlation, validator)
- Renamed `src/panel/tabs/` → `src/panel/detail-tabs/` (network request detail tabs)
- Optimized cumulative state computation — shared mutable state with `structuredClone` snapshots instead of per-push shallow copies
- Added `dlSortField` and `dlSortOrder` to persisted `AppConfig`

## [1.5.5] - 2026-07-09

### Added
- Medallia DXA provider — Session Replay / UX analytics
- Microsoft Clarity Tag provider — Library load detection (separate from Clarity event tracking)
- Tooltip system (`src/panel/utils/tooltip.ts`) — Shared tooltip system with event delegation
- Provider type definitions (`src/types/provider.ts`) — Provider and ProviderRegistry type definitions

### Changed
- Provider count adjusted to 59 (consolidated from earlier additions)
- Microsoft Clarity Tag is now ungrouped (falls into UNGROUPED fallback)
- Added domain index and `matchProvider()` function to `src/providers/index.ts` for faster URL matching

## [1.5.3] - 2026-04-05

### Fixed
- Fixed version display in popup footer (`public/popup.html`) — footer now correctly shows `v1.5.3` instead of stale version string

### Changed
- Removed unused `@providers/*` path alias from TypeScript configuration (`tsconfig.json`) — only the `@/*` → `src/*` alias remains; no imports in the codebase used the removed alias

## [1.5.2] - 2026-04-05

### Changed
- Internal improvements and bug fixes

## [1.5.0] - 2026-04-04

### Added
- DataLayer Inspector — intercept and inspect data layer pushes from GTM, Tealium, Adobe, Segment, and W3C digitalData
- DataLayer diff view, cumulative state, and network correlation
- E-commerce event detection (purchase, checkout, impression, promo, refund)
- Consent Panel — inspect and override cookie/consent state
- Clear Cookies button — delete all cookies for the inspected page
- Adobe Environment Switcher — switch DEV/ACC/PROD via network-level redirects
- Extension Popup — live stats, provider breakdown, pause/clear controls
- Badge counter on extension icon

### Changed
- Improved request visualization

## [1.4.1] - 2026-03-23

### Fixed
- Bug fixes and stability improvements

## [1.3.4] - 2026-03-20

### Fixed
- Bug fixes and stability improvements

## [1.3.3] - 2026-03-20

### Fixed
- Bug fixes and stability improvements
