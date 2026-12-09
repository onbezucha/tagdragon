# Spec: Network Tab Redesign — Toolbar UX/UI

> **Status**: Exploration v2 — fresh přístupy **D/E/F** čekají na user volbu nad mockupem v2
> **Aktivní mockup**: `mockup-v2.html` (full-tab, varianty D/E/F + srovnání všech najednou)
> **Archiv**: `mockup.html` (v1 — varianty 0/A/B/C; user označil za „nezajímavé", dal přednost fresh návrhům)
> **Created**: 2026-09-26 · **Revised**: 2026-09-26 (v2)

## Historie rozhodnutí

| Datum | Událost |
|---|---|
| 2026-09-26 | Dotazník: bolest #1 = vizuální šum navbaru; rozsah = celý Network tab; fresh přístupy navíc k A/B/C |
| 2026-09-26 | v1 mockup (0/A/B/C, jen horní blok) — user: „ani jeden mi nepřijde ideální" (paralela s DL A/B/C zamítnutím) |
| 2026-09-26 | **Diagnóza**: A/B/C řešily „kam s 10 ikonami" (komprese/kebab/clustery), ne „kam která funkce patří". v2 = fresh přístupy D/E/F postavené na už SCHVÁLENÝCH základnách: DL „Split Chrome" skeleton (`datalayer-navbar-redesign/`, v3.2 PLAN APPROVED) + Network vizuální revamp v4.1 (`network-tab-visual-revamp/`, Approach C APPROVED, PLAN READY) |

## Problem Statement

Navbar (Row 1) má 10 icon-only prvků vpravo bez hierarchie (`public/panel.html:39-89`, `#gtb-right`): Live · Pause/Clear/Export · Adobe env + Consent · Theme/Settings/Info. Všechny stejná vizuální váha, oko nemá vstupní bod. K tomu:

- `#btn-providers-row3` + `#btn-manage-systems` dělají totéž (`toolbar-controller.ts:300-312`) — merge kandidát
- Dead handler `#btn-clear-all` (`toolbar-controller.ts:132-142`, prvek v HTML neexistuje) — cleanup
- Quick chips (Errors/On-site/POST) neexistují; Reload page jen v empty state
- Při ~380px se `#gtb-right` clipne (`overflow:hidden`), žádná degradace

## Approaches v2 (fresh — D/E/F)

### D · „Split Chrome parity" — DOPORUČENO
Network přebírá **schválený DL skeleton 1:1**: Globální bar (taby + merged Live/Pause pill + Clear) → View header (filtr + quick chips + density switcher + view modes + Export) → Provider pás (Filter+Manage → jediný Filter) → Status bar (fakta vlevo, **site-kontext PROD/🍪 vpravo**, jediné ⚙; Theme+About do Settings draweru).

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 5/5 | 4/5 | 5/5 | 5/5 |

Nejspolehlivější: nic se nevymýšlí — vše už schváleno (DL v3.2 + revamp v4.1). 100% parity obou tabů, nula schovávání.

### E · „Command Bar"
Komprese-first: provider pilulky sbaleny do 1 chipu „Providers 6/12" (otevírá stávající popover), 2 chrome řádky. Proti: ztráta per-provider one-click toggle (GA4 off/on bez popoveru) — reálná ztráta pro multi-tag audity.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 4/5 | 3/5 | 4/5 | 3/5 |

### F · „Site-First"
Site-kontext (Adobe env + Consent) na HORNÍ řadu (AEP Debugger pattern), status bar čistě statistický. Proti: rozchází se s DL skeletonem (dva dialekty v jedné appce), horní řada při 380px plná.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 4/5 | 4/5 | 3/5 | 3/5 |

## Co je společné všem variantám (už schváleno jinde)

- **Merged Live/Pause pill** — klikací, stav textově viditelný (DL v3.2 pattern)
- **Density switcher Compact/Cozy/Rich** v Row 2 (revamp v4.1 Approach C, PLAN READY)
- **Quick chips** Errors/On-site/POST (obě iterace je navrhly; kandidáti ke schválení)
- **Filter+Manage merge** v provider pásu
- **Theme → Settings drawer; jediné ⚙** (DL v3.2 dieta)
- **Full-tab kontext**: list + detail pane v mockupu = vizuál revamp v4.1 (event rail, verdict detail)

## Anchors (pro PLAN — re-verifikovat v aktuálním working tree)

| Anchor | Role |
|---|---|
| `public/panel.html:21-171` (`#global-tab-bar`, `#network-context`, `#toolbar-row-systems`) | Markup chrome |
| `public/panel.html:775-788` (`#status-bar`) | Status bar — přibude site-kontext vpravo |
| `src/panel/controllers/toolbar-controller.ts:80-103` (`syncPauseUI`, `syncCaptureStatus`) | Refactor na merged pill toggle |
| `src/panel/controllers/toolbar-controller.ts:268-298` | Outside-click handler — hardcoded per-popover; nové popovery (žádné v D/E/F) |
| `src/panel/keyboard-shortcuts.ts:121-149` | Esc handler — hardcodovaný sekvenční seznam popoverů |
| `src/panel/controllers/filter-callbacks.ts` (`doApplyFilters`) | Quick chips pipeline (rozšíření) |
| `src/panel/components/systems-pills.ts` | Provider pás render; merge Filter+Manage |
| `src/panel/components/settings-drawer.ts` | Theme jako settings sekce (migrace z toolbaru) |
| `src/panel/utils/event-category.ts:getEventTypeCategory` | Rail barvy (revamp v4.1 závislost) |
| `src/panel/index.ts:switchView()` | Toggle kontextů |

## Funkční inventář (must-keep, zero functional loss)

Vše z v1 inventory zůstává (tab switcher+badges, Live, Pause, Clear, Export, Adobe env, Consent, Theme, Settings, About, Filter input+hint, view modes+pinned badge, provider pills+overflow, DL filter+save session, Reload page). Zkratky 1:1: Space/Backspace/\/E/Ctrl+,.

## Open Questions

0. **APPROACH VOLBA (gate)**: D, E, nebo F? (nebo hybrid — např. D s přetaženým provider passem do command chipu)
1. **Site-kontext umístění**: status bar vpravo (D — konzistence s DL), nebo horní řada (F — viditelnost)?
2. **Quick chips sada**: Errors / On-site / POST — správná?
3. **View modes v E**: kam s nimi (dropdown u filtru, nebo vedle density)?
4. **Theme → Settings drawer**: akceptuješ zrušení theme toggle z toolbaru?
5. **Dead handler `#btn-clear-all`**: smazat v rámci tohoto PLANu? (cleanup, 0 risk)

## Spec Checklist (Q1-Q6)

- **Q1 anchors**: ✅ viz tabulka výše (soubory + symboly + řádky).
- **Q2 pattern completeness**: ✅ obě popover hook místa jmenovány (outside-click `toolbar-controller.ts:268-298`, Esc `keyboard-shortcuts.ts:121-149`); render cesty provider pásu (systems-pills.ts).
- **Q3 reality check**: ✅ verifikováno čtením — Filter+Manage duplicitní (obě volají toggleProviderFilter), `#btn-clear-all` dead, Esc handler hardcodovaný seznam, outside-click hardcoded if-řetěz.
- **Q4 implementability**: ✅ každá varianta má umístění všech funkcí + pro/proti + degradační pravidla v mockupu; detailní AC vzniknou v PLANu po volbě.
- **Q5 pre-conditions**: do PLANu (baseline test/build, stav DL v3.2 implementace — base.css sdílené tokeny).
- **Q6 approach confirmation**: ⏳ **gate otevřen** — user volí D/E/F nad mockupem v2; žádný PLAN před volbou.

## Handoff

1. Otevři `docs/specs/network-tab-redesign/mockup-v2.html` v Chrome
2. „Srovnat vše" = všechny 3 varianty pod sebou (každá s kartami „Kam co směřuje" + „Proč/proti"); taby D/E/F = izolovaný pohled
3. Otestuj: Live pill (pause), chips (filtrují řádky), density switcher, šířka 380/500 (degradace), light mode
4. Odpověz na Open Questions → sepíše se `PLAN-YYYY-MM-DD.md`
