# Structure Refactor Plan — `docs/` Cleanup + `providers/` Unification

> **Status:** Proposed
> **Date:** 2025-07-21
> **Goal:** Two independent refactors that reduce cognitive load and dead weight.
> They are fully decoupled and can run in parallel.

## Motivation

Two structural inconsistencies were surfaced by the directory audit:

1. **`docs/` is a graveyard (~585 KB).** Of 26 entries, only 2 are live
   reference docs (`consent-modes.md`, `ecommerce-tracking.md`). The rest are
   stale specs, dead mockups, and `LLM-WIKI-SPEC.md` documenting a deleted system.
2. **`src/providers/` uses two conflicting grouping systems.** 4 vendors live in
   subdirs (`adobe/`, `google/`, `meta/`, `microsoft/`); ~50 providers are flat.
   Meanwhile `src/shared/categories/` is cleanly grouped by category. This split
   makes navigation guesswork: "is TikTok flat, under `marketing/`, or under a
   vendor dir?"

Both refactors are safe (no logic changes) but have different blast radii.

---

## Refactor A — `docs/` Cleanup

**Blast radius:** zero code impact. Pure file operations.
**Can run in parallel with Refactor B:** ✅ Yes, fully decoupled.

### A.1 Delete dead wiki spec
- `docs/LLM-WIKI-SPEC.md` (30 KB) — documents the wiki system deleted in the
  previous migration. No code references it (verified by grep).
- `WIKI-MIGRATION-PLAN.md` (root) — already deleted; confirm absent.

### A.2 Archive or delete stale UI specs + mockups
Candidates (all from a completed navbar/toolbar redesign; code lives in `src/panel/`):

| File | Size | Disposition |
|------|------|-------------|
| `ANALYSIS-LAYER-ARCHITECTURE.md` | 20 KB | Delete (analysis doc, pre-implementation) |
| `NAVBAR-2-ROW-SPEC.md` | 15 KB | Delete |
| `NAVBAR-REDESIGN-HYBRID.md` | 23 KB | Delete |
| `NAVBAR-UX-IMPLEMENTATION-SPEC.md` | 24 KB | Delete |
| `NAVBAR-V3-IMPLEMENTATION-PLAN.md` | 34 KB | Delete |
| `TOOLBAR-ACTIONS-REORDER-SPEC.md` | 24 KB | Delete |
| `TOOLBAR-REDESIGN-SPEC.md` | 46 KB | Delete |
| `STABILIZATION-1.8.0-PLAN.md` | 34 KB | Delete (version shipped) |
| `mockup-detail-navbar.html` | 74 KB | Delete |
| `mockup-detail-tabs-redesign.html` | 61 KB | Delete |
| `mockup-navbar-final.html` | 39 KB | Delete |
| `mockup-navbar-v2.html` | 42 KB | Delete |
| `mockup-navbar-v3.html` | 38 KB | Delete |
| `mockup-pills-comparison.html` | 82 KB | Delete |
| `docs/redesign/` (8 files) | — | Delete (phase docs for shipped redesign) |
| `docs/codereview/` (1 file) | — | Delete (one-off review log) |

**Rationale for delete over archive:** git history preserves everything. An
`archive/` dir invites accumulation and still clutters `ls docs/`. If any spec
needs revival, `git show <sha>:docs/<file>` recovers it instantly.

### A.3 Result
```
docs/
├── consent-modes.md         ← live reference
└── ecommerce-tracking.md    ← live reference
```
26 entries → 2. ~585 KB → ~13 KB.

### A.4 Verification
- `grep -ri "docs/" src/ tests/ AGENTS.md .agents/` — confirm no code/skill/agent
  references the deleted files. (AGENTS.md should only mention the 2 survivors.)
- `npm run build && npm run test` — sanity (no test reads these docs, but cheap to confirm).

---

## Refactor B — Unify `src/providers/` to category structure

**Blast radius:** ~50 source files moved, `src/providers/index.ts` import paths
rewritten, ~50 test import paths rewritten. **No logic changes.**
**Can run in parallel with Refactor A:** ✅ Yes.
**Internal parallelism:** partially — see B.4.

### B.0 Why category grouping (not flat, not vendor)
- `src/shared/categories/` already uses category dirs (`analytics/`,
  `marketing/`, `tagmanager/`, ...). Aligning `src/providers/` to the same
  structure removes the "two systems" cognitive split.
- `index.ts` import block is **already grouped by category** with comments
  (`// Google`, `// Adobe`, `// Analytics`, ...). The dir structure should match.
- Flat was rejected: loses semantic grouping, conflicts with `shared/categories/`.
- Vendor dirs (keeping `adobe/`, `google/` as vendor groups) was rejected: would
  require a second grouping axis and still leave categories orphaned.

### B.1 Target structure
Mirror the categories that exist in `src/shared/categories/`:

```
src/providers/
├── index.ts                 ← barrel + PROVIDERS + matchProvider (unchanged logic)
├── url-parser.ts            ← stays at root (shared infra, not a provider)
├── parse-helpers.ts         ← stays at root (shared infra)
├── google/
│   ├── ga4.ts
│   ├── google-ads.ts
│   └── gtm.ts
├── adobe/
│   ├── aep-websdk.ts
│   ├── analytics.ts
│   ├── ecid.ts
│   ├── launch-china.ts
│   └── target.ts
├── meta/
│   └── pixel.ts
├── microsoft/
│   ├── bing-ads.ts
│   ├── clarity.ts
│   ├── clarity-event-types.ts   ← shared helper, stays in microsoft/
│   └── clarity-tag.ts
├── analytics/
│   ├── amplitude.ts
│   ├── at-internet.ts
│   ├── comscore.ts
│   ├── crazy-egg.ts
│   ├── fullstory.ts
│   ├── glassbox.ts
│   ├── hotjar.ts
│   ├── matomo.ts
│   ├── medallia.ts
│   ├── mixpanel.ts
│   ├── parsely.ts
│   ├── piwik-pro.ts
│   └── rudderstack.ts
├── marketing/
│   ├── adform.ts
│   ├── amazon-ads.ts
│   ├── brevo.ts
│   ├── criteo.ts
│   ├── doubleclick.ts
│   ├── hubspot.ts
│   ├── invoca.ts
│   ├── linkedin.ts
│   ├── outbrain.ts
│   ├── pinterest.ts
│   ├── reddit-pixel.ts
│   ├── rtb-house.ts
│   ├── seznam-sklik.ts
│   ├── snapchat-pixel.ts
│   ├── sojern.ts
│   ├── spotify-pixel.ts
│   ├── teads.ts
│   ├── thetradedesk.ts
│   ├── tiktok.ts
│   └── twitter-pixel.ts
├── tagmanager/
│   ├── ensighten.ts
│   ├── piwik-pro-tm.ts
│   ├── segment.ts
│   └── tealium.ts
├── cdp/
│   ├── mparticle.ts
│   └── tealium-eventstream.ts
├── abtesting/
│   ├── dynamic-yield.ts
│   ├── omniconvert.ts
│   ├── optimizely.ts
│   └── split-io.ts
├── visitorid/
│   ├── demandbase.ts
│   └── sixsense.ts
└── engagement/
    ├── braze.ts
    └── lytics.ts
```

### B.2 Naming decision — keep `providers/` names as-is
**Do NOT rename files to match `categories/` siblings** (e.g. do NOT rename
`reddit-pixel.ts` → `reddit.ts`). Rationale:
- The `PROVIDERS` array, tests, and `@knownGap` comments all reference current
  names. Renaming multiplies the diff with no behavioral gain.
- `categories/` files export `*_CATEGORIES` constants and are a separate concern;
  name divergence there is tolerable.
- Keeping names stable means Refactor B is a pure **move + import-rewrite**, not
  a rename. Lower risk, smaller diff, easier review.

### B.3 Import rewrite rules
After moving files into category subdirs, rewrite relative imports:

| File location | Old import | New import |
|---------------|-----------|------------|
| `analytics/amplitude.ts` | `from './url-parser'` | `from '../url-parser'` |
| `marketing/tiktok.ts` | `from './parse-helpers'` | `from '../parse-helpers'` |
| `google/ga4.ts` | `from '@/providers/url-parser'` (alias) | unchanged (alias still works) |
| `adobe/aep-websdk.ts` | `from '@/providers/parse-helpers'` (alias) | unchanged |
| `microsoft/clarity.ts` | `from './clarity-event-types'` | unchanged (same dir) |
| `src/providers/index.ts` | `from './amplitude'` | `from './analytics/amplitude'` |

**Rule of thumb:** `@/providers/...` aliases need no change. Only `./` and `../`
relative imports inside moved files change (one level deeper → add `../`).

Files that move into a subdir and use relative `./url-parser`:
all currently-flat providers except those already in a subdir.
Files already in `google/`, `adobe/`, `meta/`, `microsoft/` keep their existing
relative imports (they already use `../url-parser` or the alias).

### B.4 Execution order & internal parallelism

The refactor has a strict dependency: **moves must finish before imports can be
rewritten** (otherwise TypeScript resolves against stale paths). But once moves
are done, two independent rewrite surfaces exist:

```
Phase B-move   ──┬──► Phase B-src    (rewrite src/providers/index.ts + relative imports in moved files)
                 └──► Phase B-test   (rewrite ~50 test import paths)
```

`B-src` and `B-test` touch disjoint files and can run in parallel **after** the
moves complete. Concretely:

- **Worker 1 (B-src):** rewrite `src/providers/index.ts` import paths; fix
  `./url-parser` → `../url-parser` in each moved flat file.
- **Worker 2 (B-test):** move `tests/providers/*.test.ts` into matching
  subdirs and rewrite their `../../src/providers/<name>` paths.

Both then converge on `npm run test` to verify.

### B.5 Risk: the `@knownGap` comments
The wiki migration just added `// @knownGap:` comments to 27 provider files.
Moving files preserves these comments (they're inline). No action needed beyond
not losing them during the move. **Verification:** after refactor, re-grep
`@knownGap` and confirm count is still 27.

### B.6 Verification
- [ ] `npm run build` passes (catches broken imports)
- [ ] `npm run test` passes (catches broken test imports) — expect 336/336
- [ ] `npm run lint` passes
- [ ] `grep -rc "@knownGap" src/providers/` still sums to 27
- [ ] `src/providers/` top level contains only: `index.ts`, `url-parser.ts`,
      `parse-helpers.ts`, and category dirs (no orphan `.ts` files)
- [ ] `tests/providers/` mirrors the new structure

---

## Parallelization matrix

| Worker | Refactor A (docs) | Refactor B (providers) |
|--------|-------------------|------------------------|
| Can start immediately? | ✅ | ✅ |
| Blocks the other? | ❌ | ❌ |
| Blocks build/test? | ❌ | B-move blocks B-src/B-test |
| Conflicts on shared files? | none | none (src vs tests are disjoint after move) |

**Recommended split for two parallel agents:**
- **Agent A** owns Refactor A end-to-end (delete docs, verify grep, done).
- **Agent B** owns Refactor B end-to-end, but internally sequences:
  1. move source files (single-threaded, must be atomic),
  2. fork: rewrite `index.ts`+relative imports ‖ move+rewrite tests,
  3. join: `npm run build && npm run test`.

If only one agent, do Refactor A first (5 min, zero risk), then Refactor B.

---

## Effort estimate

| Phase | Effort | Risk |
|-------|--------|------|
| A (docs cleanup) | ~10 min | None — deletions only, git-recoverable |
| B-move (file moves) | ~20 min | Low — mechanical, but must be complete before imports |
| B-src (import rewrite) | ~20 min | Low — `index.ts` + ~50 one-line edits |
| B-test (test moves + rewrite) | ~25 min | Low — mirrors B-src |
| B-verify (build+test+lint) | ~5 min | — |
| **Total (sequential)** | **~80 min** | |
| **Total (A ‖ B)** | **~70 min** | B's internal fork saves ~15 min |

---

## What this plan does NOT do

- **No logic changes** to any provider, matcher, or category mapping.
- **No file renames** — only moves into subdirs. `reddit-pixel.ts` stays
  `reddit-pixel.ts` even though `categories/marketing/reddit.ts` exists.
- **No changes** to `src/shared/categories/` structure (it's already correct).
- **No changes** to `assets/` or `public/icons/` layout (cosmetic, deferred).
- **No `archive/` dir** — git history is the archive.
