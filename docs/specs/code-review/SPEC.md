# Code Review: TagDragon — Full Codebase Audit

> **Datum**: 2025-01-XX
> **Scope**: Celá codebase (263 TS souborů, ~7 architektonických modulů)
> **Hloubka**: Detailed review napříč correctness, architecture, security, performance, maintainability, testing

---

## TL;DR — Executive Summary

**Celkové hodnocení: Vysoká kvalita (8.5/10).** TagDragon je nadprůměrně kvalitní codebase s promyšlenou architekturou. Zde jsou hlavní poznatky:

### ✅ Silné stránky
1. **Typová hygiena na špičkové úrovni** — Nula `any`, nula `@ts-ignore`, striktní TypeScript config
2. **XSS obrana konzistentní** — centralizovaný `escapeHtml()` pokrývající i backtick a `$`, aplikovaný na 100+ místech s `innerHTML`
3. **Robustní error handling** — každé `JSON.parse` je v try/catch, každé `chrome.runtime` volání má `.catch()`
4. **Memory-budget pattern** — `SizeTrackingMap` s auto-eviction, max-bounds na bufferech, debounced persist
5. **Promyšlená data flow** — MAIN→ISOLATED→background→devtools→panel pipeline s guardy proti double-inject
6. **Security origin checks** — cookie deletion validuje origin odesílatele vs. target URL
6. **Performance-conscious** — fast query string parser (bez URL object allocation), regex caching, DocumentFragment caching, lazy search index

### ⚠️ Oblasti ke zlepšení (detail níže)
1. **Monolitický `settings-drawer.ts`** (1187 řádků) — kandidát na rozdělení
2. **Global mutable state v `state.ts`** — `requestState`, `uiState`, etc. jsou modul-level singletons bez test isolation
3. **Missing feature-flag/kill-switch** — deklaruje `data.source === 'extension'` ale není jasné zda všechny paths to podporují
4. **Magic numbers rozptýlené v kódu** — `4000`, `5MB`, `200ms` nejsou sjednocené do konstant
5. **Některé české komentáře mísené s anglickými** — nekonzistentní jazyk kódu

---

## 1. SECURITY AUDIT

### 1.1 XSS Protection — ✅ VÝBORNÁ

**Hodnocení**: Konzistentní a promyšlená.

- **Centralizovaný escaper** (`src/shared/escape.ts`): `escapeHtml()` pokrývá `& < > " ' \` $` — kompletní coverage pro text i template-literal kontext. To je nad rámec běžné implementace (většina escapuje jen `& < > "`).
- **Aplikace**: 100+ `innerHTML` callsitů konzistentně používá `esc()` (alias pro `escapeHtml`) nebo `escapeHtml()` přímo.
- **Syntax highlight** (`syntax-highlight.ts`): Tokenizuje a escapuje PŘED span wrappingem. Search highlight se aplikuje až na escaped text — správné pořadí.
- **JSON tree renderer** (`json-tree.ts`): Stejný pattern — escape před highlight.
- **Trusted SVG**: `icon-registry.ts` obsahuje hardcoded SVG stringy (base64 data URIs z Simple Icons). Ty jsou interpolovány do `innerHTML` bez escapingu, což je **bezpečné** protože zdroj je compile-time konstanta, ne uživatelský vstup.

**Minor finding (Low)**: `applySearchHighlight()` (`syntax-highlight.ts:156`) rozděluje HTML na span tagy přes `split(SPAN_TAG_RE)`. Pokud by attacker vložil `<span` do dat (po escapingu by to bylo `&lt;span`), regex `/<\/?span\b[^>]*>/gi` ne-matchne, takže je to bezpečné. Dobře navrženo.

### 1.2 Origin Validation — ✅ SOLIDNÍ

Cookie deletion (`background/index.ts:216-264`) validuje:
1. Odesílatelův tab origin musí matchovat target URL origin
2. DevTools sender validuje přes `chrome.tabs.get(tabId)` a porovnává originy

**Jedno riziko (Medium)**: `message.tabId` z DevTools panelu je trusted, ale není ověřeno, že odpovídá reálnému `chrome.devtools.inspectedWindow.tabId`. Malicious/buggy panel by mohl poslat cizí `tabId`. V praxi je to ale nízké riziko, protože panel kód je Extension-controlled.

### 1.3 Unsafe Deserialization — ✅ DOSTATEČNÁ

Všechny `JSON.parse` jsou obalené try/catch:
- Provider decoders (44 callsitů) — všechny catch
- Session import — validuje schema version + required fields + Array check
- Config import — whitelistuje jen klíče odpovídající `DEFAULT_CONFIG` typům
- Network capture response body — try/catch s fallback na raw string

### 1.4 chrome.devtools.inspectedWindow.eval — ⚠️ POZOR

**Pattern**: Více callsitů (`consent-panel.ts`, `adobe-env-switcher.ts`, `network-capture.ts`, `devtools/index.ts`, `datalayer-controller.ts`) evaluje stringy v kontextu inspectované stránky. Tyto stringy jsou **hardcoded** v kódu (např. `'document.URL'`, CMP detekce skript), takže nejde o injection. Ale:
- **Consent data parsing** (`consent-panel.ts:338`): `JSON.parse(result as string)` — result z `eval()` může být arbitrární string z page. Try/catch je přítomen, ale `result as string` cast může skrýt non-string výsledky. **Low risk** vzhledem k okolnostem.

---

## 2. ARCHITECTURE & DESIGN

### 2.1 Modulární struktura — ✅ DOBRÁ

Architektura jasně odděluje:
- **Background** (service worker): badge, popup bridge, redirect utils, cookie management
- **Content** (MAIN + ISOLATED worlds): dataLayer interception s generation tracking
- **DevTools**: network capture, panel bridge, script tracker
- **Panel**: UI state, components, controllers, views, datalayer intelligence
- **Providers**: 40+ matchers s first-match-wins prioritou
- **Shared**: constants, categories, escape, HTTP utils

### 2.2 Provider System — ✅ ELEGANTNÍ

`PROVIDERS` array s first-match-wins je dobře zdokumentovaná v AGENTS.md. Skill `add-provider` existuje pro konzistentní přidávání. Kód konzistentně používá `getParams()` a `parsePostBodyJson()` helpers.

### 2.3 View Mode Strategy — ✅ ČISTÁ

`ViewMode` interface (`view-mode.ts`) se strategy methods (`activate/deactivate/onRequestAdded/onFilterChange/onClear`). Každý view (Stream, Pinned, Grouped, Stack) implementuje nezávisle. **Pozitivní**: memory obsahuje fix pro "zombie empty-state" bug — `restoreStreamVisibility()` consults real request count. Ukazuje na iterativní vylepšování.

### 2.4 State Management — ⚠️ SMÍŠENÉ

**Dobré**:
- Centralizovaný `state.ts` s jasným API (getters/setters)
- Separátní stavy pro request/ui/filter/stats/config/providers/navigation/batching
- Config persistence s debounce + flush na `beforeunload`

**Riziko (Medium)**: Module-level mutable state (`requestState`, `uiState`, `filterState`) jsou singletons bez možnosti test isolation. Testy, které mutují state, ovlivní další testy pokud nejsou pečlivě resetovány. Pattern `getFilteredIds()` vrací referenci na internal `Set` — caller může přímo mutovat. **Recommendation**: Vracet kopie nebo zmrazit (Object.freeze) pro read-only přístup.

### 2.5 Monolit `settings-drawer.ts` — ⚠️ Medium

**1187 řádků** v jednom souboru. Obsahuje:
- Render 4 sekcí (general, network, datalayer, advanced)
- Wire-up všech controls
- Config import/export
- Validation rules UI
- Popover lifecycle

**Recommendation**: Rozdělit na `settings/sections/*.ts`, `settings/import-export.ts`, `settings/validation-rules-ui.ts`. Snižuje kognitivní load a usnadňuje testování.

---

## 3. CORRECTNESS & BUGS

### 3.1 Potential Bug: `getFilteredIds()` returns live reference

`state.ts:185` — `getFilteredIds()` vrací `requestState.filteredIds` (Set) přímo. Callers jako `grouped-view.ts:129` používají `state.getFilteredIds()` a čtou `filteredIds.size`. Pokud caller omylem mutuje Set, ovlivní globální state. Většina callers pouze čte, ale `applyFilters()` (`filter.ts:189`) volá `filteredIds.clear()` — což je zamýšlené, ale API nedělá jasné, zda je reference mutable.

**Severity**: Low (všechny aktuální callers jsou korektní, ale API je křehké).

### 3.2 Potential Bug: `hasRequest(id)` type coercion

`state.ts:142` — `hasRequest(id: string | number | null)` konvertuje na `String(id)`. Pokud `id` je `0` (falsy ale validní), `String(0) === '0'` — funguje. Ale `hasRequest(null)` vrací `false` brzy, což je správné. **OK**, ale type signature je neobvyklá — `id` by mělo být vždy string po `generateId()`.

### 3.3 Race Condition: DataLayer injection

`background/index.ts:162-213` — `INJECT_DATALAYER` message handler. Kód pečlivě:
1. Čeká na clearing obou guard flags (paralelně)
2. AWAIT isolated bridge injection
3. AWAIT MAIN world injection

Komentáře explicitně zmiňují race conditions. **Dobře řešeno.** Jediné riziko: pokud `chrome.scripting.executeScript` failne tiše (`.catch(() => {})`), guard flag je smazán ale script nenaskočí. Další panel open by selhal. **Low risk** vzhledem k retry logice v `data-layer-main.ts`.

### 3.4 `filter.ts` regex cache — LRU bez access tracking

`filter.ts:78-81` — Regex cache je LIFO (evictuje oldest key přes `keys().next().value`). Pokud user přepíná mezi 2 regexy a cache je plná (50), budou se dokola evictovat. **Low impact** — 50 regexů je hodně, ale LRU (s access time tracking) by bylo lepší.

### 3.5 `data-layer-main.ts` — setInterval retry bez cleanup na SPA

`data-layer-main.ts:456` — Retry interval běží max 20× (10s) nebo dokud nejsou všechny sources detekovány. `beforeunload` cleanuje jen `cancelPendingMutation()`, ne retry interval. **Low risk** — interval se sám cleanne po MAX_RETRIES, ale na dlouhotrvajících SPA pages běží zbytečně dlouho pokud sources neexistují (stačí STALE_THRESHOLD=3).

---

## 4. PERFORMANCE

### 4.1 Memory Management — ✅ VÝBORNÁ

- **SizeTrackingMap** (`panel-bridge.ts`): 5MB budget pro heavy data s auto-eviction oldest-first. Size estimation je přesná (string lengths).
- **MAX_BUFFER**: Buffery pro requests/navigations/script-loads jsou capované.
- **Pruning**: `network-controller.ts:65` — `pruneIfNeeded()` respektuje `maxRequests` config.
- **Session persist**: Debounced (1500ms) s max-wait (5000ms) a fallback na last-100 při quota exceed.

### 4.2 DOM Performance — ✅ DOBRÁ

- **DocumentFragment caching** (`icon-builder.ts`): Ikony se parsují jednou, pak cloneNode.
- **Row template**: `<template>` element cloneNode místo innerHTML per row.
- **Batched removal**: `pruneIfNeeded()` používá DocumentFragment pro batch remove (zamezuje layout thrashing).
- **Delegation**: JSON tree toggle je event delegation na container.

### 4.3 Potential Performance Issue: `updateRowVisibility()`

`request-list.ts:244` — Iteruje všechny `$list.children` a nastavuje classList. Pro sessions s tisíci requestů to může být O(n) na každou filter change. **Medium** — vidím `updateVisibleRowCache()` na konci, což je další O(n). Pro typické usage (stovky requestů) OK, ale pro heavy users (1000+) by pomohl virtualization.

### 4.4 `buildSearchIndex()` allocation

`filter.ts:17` — Join přes 6+ polí do jednoho stringu. Pro requesty s mnoha parametry to alokuje velký string. **Mitigováno** lazy `_searchIndex` cachováním na objektu. **OK.**

---

## 5. MAINTAINABILITY

### 5.1 Code Style — ✅ KONZISTENTNÍ

- Prettier config: single quotes, semicolons, 2-space, trailing commas es5, width 100
- `// ─── SECTION TITLE ─────` dividers konzistentně použity
- Early returns, guard clauses everywhere
- JSDoc na exportovaných funkcích

### 5.2 Naming — ✅ JASNÁ

- `getX`/`setX` pro state accessors
- `renderX` pro UI builders
- `handleX` pro event handlers
- Prefix `_` pro internal/private (např. `_eventName`, `_searchIndex`, `_hasUserId`)

### 5.3 Duplikace — ⚠️ NÍZKÁ

Pár drobností:
- `postBodyToString()` v `url-parser.ts` a `parsePostBody()` v `parse-helpers.ts` překrývají logiku (HAR format handling). Mohlo by sjednotit.
- Provider icon SVGs v `icon-registry.ts` jsou dlouhé base64 bloby — inevitable, ale file je 273 řádků base64.

### 5.4 Language Consistency — ⚠️ Low

Většina kódu je English, ale pár českých komentářů (`view-mode.ts:15` "Strategy interface — každý view mód implementuje tyto metody."). AGENTS.md specifikuje English pro kód. **Recommendation**: Převést na English.

### 5.5 Testing — ✅ DOBRÁ COVERAGE

Test adresáře zrcadlí `src/` strukturu. Vidím testy pro:
- Components (DOM tests), controllers, views, datalayer utils, providers, session
- Helpers: `panel-fixture.ts`, `mock-state.ts`

**Gap**: Nevidím testy pro `background/` (service worker) a `content/` (data-layer-main, sanitize). `sanitize.ts` má testovatelnou exportovanou funkci — dobré. Ale `data-layer-main.ts` je IIFE, těžko testovatelné.

---

## 6. TESTING ASSESSMENT

### 6.1 Strengths
- Mirror structure (tests/src)
- Fixture helpers (`panel-fixture.ts`)
- Vitest globals, jsdom environment

### 6.2 Gaps
- **Background service worker**: `background/index.ts` má message handler logiku, která by měla být testovatelná (cookie deletion origin validation, redirect rule management).
- **Content scripts**: `data-layer-main.ts` je netestovatelné IIFE. Intercept logika (GTM, Tealium, Adobe, Segment) je složitá a hodí se extrahovat do testovatelných funkcí.
- **State isolation**: Module-level state znesnadňuje unit testování (viz 2.4).

---

## 7. MINOR FINDINGS

| # | Severity | File | Issue |
|---|---|---|---|
| M1 | Low | `filter.ts:65` | Variable shadowing: `lastSlash` je deklarováno znovu uvnitř `if (isRegex)` bloku, ačkoli už existuje na line 55. Funguje, ale je matoucí. |
| M2 | Low | `state.ts:312` | `getFilterMethod()` vrací `filterState.method as '' \| 'GET' \| 'POST'` — cast bez runtime validace. Pokud se do state dostane nesprávná hodnota, typová ochrana neplatí. |
| M3 | Low | `grouped-view.ts:367` | `createRequestRow(req, false)` — boolean `isVisible` je overloaded (řeší cache + CSS vizibilitu). Komentář to vysvětluje, ale je to technický dluh (memory zmiňuje stejný pattern). |
| M4 | Low | `network-capture.ts:224` | `new Date(Math.floor(id / 1000))` — timestamp je odvozen z `generateId()` (pravděpodobně `Date.now()` based). Pokud `generateId` změní implementaci, timestamp bude nesprávný. |
| M5 | Info | Various | Pár `catch {}` prázdných bloků bez komentáře (např. `twitter-pixel.ts:17`). Konzistentnější by bylo `catch { /* ignore */ }` jako jinde. |
| M6 | Low | `popup-bridge.ts`, `badge.ts` | Nebyly detailně reviewovány (focus byl na panel/devtools/content). Doporučuji samostatný pass. |

---

## 8. RECOMMENDATIONS (Prioritized)

### P1 — High Impact, Low Effort
1. **Rozdělit `settings-drawer.ts`** na 3-4 menší soubory (sections, import-export, validation-ui)
2. **Přidat testy pro `background/index.ts`** message handler (cookie origin validation, redirect rules)
3. **Extrahovat intercept logiku z `data-layer-main.ts`** do testovatelných funkcí (GTM/Tealium/Adobe/Segment wrappers)

### P2 — Medium Impact
4. **Virtualization pro request list** při >500 řádcích (odhaduji O(n) na filter change)
5. **LRU s access tracking** pro regex cache (`filter.ts`)
6. **Sjednotit magic numbers** do `shared/constants.ts` (MAX_RESPONSE_BODY_LENGTH, intervals, etc.)

### P3 — Polish
7. **Převést české komentáře na English** (konzistence s AGENTS.md)
8. **Freeze read-only state getters** nebo vracet kopie (`getFilteredIds()`)
9. **Konzistentní empty catch blocks** (`catch { /* ignore */ }`)
10. **Dopsat JSDoc** pro exported functions, které ho nemají

---

## 9. POSITIVES WORTH HIGHLIGHTING

Tato codebase ukazuje známky **zralého, iterativně vylepšovaného** projektu:
- **BUG-N komentáře** (`BUG-7`, `BUG-8`, `BUG-9`, `BUG-10`) s daty a odkazy na testy — sledovatelnost fixů
- **Memory-aware design** — každý buffer má cap, každý velký objekt má eviction
- **Security-first** — origin checks, consistent escaping, no eval of user input
- **Performance-conscious** — fast parsers, caching, lazy computation, batched DOM ops
- **Dokumentace** — AGENTS.md je výborný, skill systém pro onboarding

Tohle není typický "quick extension hack" — je to profesionálně udržovaný nástroj.

---

*Review provedeno idea-architect agentem. Pro implementaci fixů doporučuji vytvořit PLAN-YYYY-MM-DD.md a předat code-implementer agentovi.*
