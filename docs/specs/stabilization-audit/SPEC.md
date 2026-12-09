# Spec: Stabilization Deep Audit — TagDragon 1.7.0+ (post-1.8 stabilization work)

> **Datum auditu**: 2026-09-23
> **Rozsah**: Celá codebase (correctness, resty, testy, runtime, build/CI, providers)
> **Metoda**: Statický deep audit (Approach A) — každý nález verifikován čtením kódu
> v tomto session, žádný nález není převzat z historie bez re-verifikace.
> **Rozhodnutí uživatele**: Full re-audit (ne delta), všechna 6 zaměření,
> výstup = report + PLAN, **bez strukturních refaktorů** (striktně stabilizace + resty).

---

## Problem Statement

Projekt prošel řadou feature iterací (DataLayer service Phase 7, Stabilization 1.8.0
fixy, session modul). Poslední full codebase audit (`docs/specs/code-review/SPEC.md`)
je z doby před těmito změnami a je zastaralý. Uživatel chce projekt **zastabilizovat:
vše funguje, jak má, a nejsou tam žádné resty** — tj. žádný mrtvý kód, žádné debug
artefakty, žádná dokumentace lžoucí o realitě, žádné známé bugy.

---

## Executive Summary

**Celkový stav: velmi dobrý.** Kódová hygiena je nadprůměrná (0× TODO/FIXME,
0× `as any`/`@ts-ignore`, 0 production dependencies, kompletní CI pipeline).
Stabilizační fixy 1.8.0 jsou ověřeně v kódu (BUG-1 `_timelineIndexMap`,
BUG-6 frequency eviction, BUG-8 script-tracker lifecycle, BUG-9 regex heuristic).

Bylo nalezeno **1 potvrzený correctness bug, 2 hardening gapy, 5 restů**
a **4 test/CI gapy**. Nic z toho neohrožuje core pipeline — nejde o projekt
v havarijním stavu, ale o dolaďování posledních procent.

---

## Findings

### P0 — Correctness (bugy)

#### F1. Keyboard guard gap: systems-overflow popover chybí v `isAnyPopoverOpen()`
- **Anchor**: `src/panel/keyboard-shortcuts.ts:57-67` (funkce `isAnyPopoverOpen`)
- **Evidence**: Funkce guarduje 7 popoverů (`isProviderFilterOpen`, `isDlFilterPopoverOpen`,
  `isInfoPopoverOpen`, `isSettingsOpen`, `isConsentOpen`, `isEnvPopoverOpen`,
  `isSessionModalOpen`), ale **ne** `isSystemsOverflowOpen()` — přestože ta funkce existuje
  a je importovaná (`keyboard-shortcuts.ts:23`) a použitá v Escape chain (`:147`).
- **Dopad**: Když je otevřený "+N" systems overflow dropdown, single-key shortcuty
  (`/`, `e`, `t`, `1-5`) se provedou i přes otevřený popover. Vizualizér zmáčkne `t`,
  přepne se téma, ačkoliv má otevřenou nabídku systémů.
- **Outside-click je OK**: `src/panel/controllers/toolbar-controller.ts:284-289`
  systems overflow zavírá. Chybí jen keyboard cesta.
- **Fix**: Přidat `isSystemsOverflowOpen()` do složeného boolea v `isAnyPopoverOpen()`.

#### F2. Race condition v `showSaveToast` — překrývající se toasty si přepisují obnovu textu
- **Anchor**: `src/panel/session/session-ui.ts:260-274`
- **Evidence**: Každý toast si uloží `original = hint.textContent` a po 4000 ms ho obnoví
  jen pokud `hint.textContent === vlastní zpráva`. Sekvence A→B (B do 4 s po A):
  A zapsal zprávu A; B si uloží `original = zpráva A` (ne pravý originál!); B přepíše
  na zprávu B; po A-timeru se nic nestane (text ≠ A); po B-timeru se text nastaví na
  **zprávu A**, která tam má zůstat jen dočasně. Hint pak ukazuje "✅ Session exported",
  ačkoliv poslední akce byla "Session deleted" — dokud nepřijde další hint update.
- **Dopad**: Nízký vizuální dopad (session UI), ale jde o skutečnou logickou chybu.
- **Fix**: Modul-level `let toastTimer: number | null`; při novém toastu `clearTimeout`
  + vždy obnovit na aktuální pravý `original` (uložit jen jednou, ne per-toast), nebo
  obnovovat z datového zdroje místo textového snapshotu.

### P1 — Hardening (potenciální bugy, nízká pravděpodobnost)

#### F3. Silent `catch {}` na chrome.storage.delete v `clearEnvConfig`
- **Anchor**: `src/panel/components/adobe-env-switcher.ts:94`
- **Evidence**: `clearEnvConfig()` požírá všechny chyby. Selže-li `chrome.storage.local.set`,
  uživatel se dozví "reset" ale konfigurace zůstane — env badge ukazuje stav, který
  nesouhlasí s uloženým.
- **Kontext**: Ostatní prázdné catch bloky jsou intentional: 8× v eval-stringách
  CMP detekce (`src/shared/cmp-detection.ts` — best-effort parsování page dat, documented
  pattern), 1× v `twitter-pixel.ts:17` (fallback na `p['events']` je zamýšlený).
  Jen tento jeden je panel-side storage operace, kde selhání má uživatelský dopad.
- **Fix (rozhodnuto)**: `console.warn` v catch. Žádný UI surfacing (user decision
  2026-09-23 — storage selhává výjimečně, warn stačí pro diagnostiku).

#### F4. `isInteractiveFocused()` nebere v potaz role=listbox/option/menuitem
- **Anchor**: `src/panel/keyboard-shortcuts.ts:41-50`
- **Evidence**: Guard checkuje jen INPUT/TEXTAREA/BUTTON/A/SELECT/contenteditable na
  samotném `activeElement`. Menu itemy s `role="option"` nebo `menuitem` proklouznou.
  Nízká pravděpodobnost (aktuální UI používá role button/tab/switch, které pokryté jsou),
  ale je to systémová díra pro nové komponenty.
- **Fix (minimální)**: Rozšířit role check o `option`, `menuitem`, `listbox`. Volitelně —
  jen dokumentovat konvenci do AGENTS.md.

### P2 — Resty (uživatelů cíl "žádné resty")

#### F5. Dead-in-production symboly držené naživu vlastními testy
- `src/panel/datalayer/state.ts:597` — `toggleDlSortOrder()`: 0 produkčních volání,
  drží ho jen `tests/panel/datalayer/state.test.ts:651-662`.
- `src/panel/datalayer/state.ts:560` — `setCorrelationLookback()`: 0 produkčních volání
  (`push-detail.ts` používá jen `setCorrelationWindow`), drží ho jen
  `tests/panel/datalayer/state.test.ts:772-773`.
- **Fix**: Smazat obě funkce + odpovídající test bloky. (Pozn.: starý plán
  `docs/optimization-deadcode-exports.md` oba symboly měl za dead — měl pravdu,
  jen se pro ně cleanup nikdy neimplementoval.)

#### F6. `session-compare.ts` — produkčně mrtvý feature kandidát
- **Anchor**: `src/panel/session/session-compare.ts:46` (`compareSessions`)
- **Evidence**: Jediná definice, v `src/` nikdy neimportována (session-ui zná jen
  load/export/delete akce), test `tests/panel/session/session-compare.test.ts` ji drží naživu.
- **Příbuzný nález**: `src/panel/session/components/compare-view.ts` — **0 importů
  v src i tests** (plně osiřelý soubor).
- **Rozhodnuto (2026-09-23)**: **Smazat** — `session-compare.ts` + `compare-view.ts` +
  `session-compare.test.ts`. Feature neměla prioritu 3 měsíce (YAGNI), git ji vrátí,
  kdyby. Řeší Phase 2 stabilizačního PLANu.

#### F7. Debug artefakty v session-ui
- `src/panel/session/session-ui.ts:273` — `console.log` fallback v `showSaveToast`
  (jediný log/debug/info v celém src/).
- `src/panel/session/session-ui.ts:254-258` — `updateSaveButtonState()` = stub
  s `void 0` a "Future:" komentářem.
- **Fix (rozhodnuto)**: console.log → `console.warn`; stub **implementovat**
  (disable, když 0 pushes — user decision 2026-09-23, jsou to ~3 řádky a UI dostane
  slíbené chování).

#### F8. Misleading název souboru `decoded-copy.ts`
- **Anchor**: `src/panel/utils/decoded-copy.ts` (obsahuje výhradně `getEventTypeCategory`),
  importér: `src/panel/detail-tabs/decoded.ts:6`.
- **Evidence**: Název odkazuje na zaniklou copy funkci (starý plán ji měl za dead —
  soubor byl repurposed). Matoucí pro onboarding i grepy.
- **Fix**: Rename na `event-category.ts` + update importu. Nízká priorita,
  ale patří do "žádné resty".

#### F9. Dokumentační drift + release hygiene
- `docs/optimization-deadcode-exports.md` — claimy o `decoded-copy.ts:copyDecodedValue`
  a `initDetailContentDelegation` jsou zastaralé (soubor repurposed; funkce zmizela —
  ověřeno: 0 refs). Staré plány ve `docs/` nejsou verzované jako "hotovo".
- `AGENTS.md` — architekturní diagram nezná `src/panel/session/` (12 souborů,
  vznikl po poslední revizi docs).
- Verze: `package.json` + `manifest.json` + `CHANGELOG` = 1.7.0, ale kód obsahuje
  1.8.0 stabilizační fixy (BUG-1..9). `docs/STABILIZATION-1.8.0-PLAN.md` už neexistuje,
  historie fixů je jen v workspace memory.
- **Fix (rozhodnuto)**: Bump na 1.8.0 včetně CHANGELOG entry (user decision 2026-09-23),
  AGENTS.md doplnit session/ modul, do starého plánu přidat status hlavičku.

### P3 — Test/CI gapy

#### F10. Chybí coverage gate (test-quality SPEC Phase 1 neimplementováno)
- **Anchor**: `vitest.config.ts` (žádná `coverage` sekce — ověřeno dnes),
  `.github/workflows/ci.yml:24` (CI runuje `npm test`, ne `test:coverage`).
- **Evidence**: `docs/specs/test-quality/SPEC.md` — směr potvrzen, thresholdy čekají
  na baseline. Nic z plánu není v kódu.
- **Fix**: Spustit `npm run test:coverage`, změřit baseline, nastavit thresholds
  konzervativně pod realitu, přidat coverage step do CI. NEimplementovat celý
  test-quality plán — jen gate.

#### F11. Test gap: XSS-kritický `src/shared/escape.ts` má 0 testů
- **Evidence**: Centralizovaný escaper chrání 100+ innerHTML callsitů; jediný regresní
  bug = XSS napříč celým panelem. Starý audit to flagoval, nevyřešeno.
- **Fix**: Unit testy (basic entities, backtick, `$`, ne-string vstup, idempotence).

#### F12. Test gap: session modul pokrytí 5/10 modulů
- Chybí: `session-export.ts`, `session-readonly.ts`, `report-builder.ts`,
  `csv-exporter.ts`, `telemetry.ts`. Jde o moduly s vlastní logikou (CSV escaping,
  markdown serializace, opt-in stavový automat) — ne triviální glue.
- **Fix**: Testy prioritně na csv-exporter (escaping injection) a telemetry (opt-in FSM).

#### F13. Provider collision matice má jen 2 pokryté kolize
- **Anchor**: `tests/providers/match-provider.test.ts:43-58` (tealium eventstream,
  scorecardresearch www/bare).
- **Evidence**: 59 providerů, priorita = pozice v poli; známé kolizní páry z AGENTS.md
  (piwikProTm→piwikPro, aepWebSDK→adobeAA chain, googleAds→doubleclick) nemají
  regression fixtury. Přeuspořádání PROVIDERS pole dnes nekřičí v CI.
- **Fix**: Přidat collision fixture pro každý documented pair z AGENTS.md (3-4 testy).

---

## Oblasti ověřené jako zdravé (bez zásahu)

| Oblast | Evidence |
|---|---|
| Provider priority fixa 1.8.0 (filter heuristic) | BUG-9 v `src/panel/utils/filter.ts:61-62` |
| BUG-1 timeline index mapa | `src/panel/datalayer/state.ts:53,92,194-195,226,297` |
| BUG-6 frequency eviction | `src/panel/datalayer/state.ts:108` |
| BUG-8 script-tracker lazy lifecycle | `src/panel/views/stack-view.ts:74,88` + `src/devtools/index.ts:132-133` |
| setInterval hygiena | retry loop bounded (MAX_RETRIES) + cleared; tracker stop na deactivate |
| XSS v session modulu | Jediný innerHTML je `= ''` (clear); importovaná data přes textContent |
| Outside-click close pro všechny popovery | toolbar-controller.ts:268-298 kompletní (info, provider, dl-filter, systems-overflow, session modal) |
| Config flush před unloadem | `src/panel/state.ts:594-601` |
| Listener hygiena obecně | 165 addEventListener, ale per-render listenery jsou node-scoped (umírají s DOM); document-level jen init-time nebo balanced activate/deactivate (stack-view.ts:68/84) |
| CI pipeline | lint → format:check → tsc --noEmit → test → build → dist artifact check (ci.yml) |
| tsconfig strictness | strict + noUnusedLocals/Parameters + noFallthroughCases (tsconfig.json) |
| Manifest MV3 | minimální permissions (žádné tabs — odstraněno v 1.6.1), CSP nastaveno |

## Explicitně mimo scope (uživatelské rozhodnutí)

- **Rozdělení monolitů** (`settings-drawer.ts` 1187 ř., `datalayer-controller.ts` 917 ř.) —
  user rozhodl: žádné strukturní refaktory. Zůstává future backlog
  (flagováno už v `docs/specs/code-review/SPEC.md`).
- **Runtime memory harness** (Approach B) — nezvoleno; lze doplnit později,
  pokud by bylo potřeba empiricky potvrdit leaky. Statická analýza žádný
  nepotvrzený leak nenašla.

---

## Approaches Explored (proces auditu)

### Approach A: Statický deep audit — **ZVOLEN**
Jednorázový systematický průchod, AUDIT report + fázovaný PLAN. Zvoleno uživatelem
(doporučeno) — nejnižší riziko, kompletní přehled před první změnou.

### Approach B: Audit + Puppeteer runtime harness
Nezvolen — 2-3× delší, nová tooling dependency (kolize s cílem "žádné resty").

### Approach C: Tierované vlny audit→fix
Nezvolen — stejná hloubka jako A, jen víc handoffů; fáze v PLANu pokrývají
tentýž benefit bez procesní režie.

---

## Resolved Decisions (dříve Open Questions — uzavřeno 2026-09-23)

| # | Otázka | Rozhodnutí |
|---|---|---|
| 1 | F6 Compare feature: dokončit nebo smazat? | **SMAZAT** (YAGNI, 3 měsíce bez priority, git vrátí kdyby) |
| 2 | F7 stub `updateSaveButtonState`: implementovat nebo smazat? | **IMPLEMENTOVAT** (disable při 0 pushes, ~3 řádky) |
| 3 | F9 verze: bump na 1.8.0? | **BUMP + CHANGELOG** (package.json, manifest.json, CHANGELOG [1.8.0]) |
| 4 | F3 silent catch: warn only nebo UI surfacing? | **WARN ONLY** (`console.warn`, žádný UI surfacing) |

Všechna rozhodnutí jsou zapracovaná v `PLAN-2026-09-23.md` — implementer se
na ně uživatele neptá.
