# Spec: Network Tab — Vizuální revamp (Full-tab, Full-UX)

> **Status**: Exploration — approach **nevybrán** (čeká na usera přes živý mockup)
> **Scope**: Celý Network tab kromě horního toolbaru (Row 1–3) — request list, detail pane, empty state, status bar, celková vizuální identita. Toolbar má vlastní spec: `docs/specs/network-tab-redesign/SPEC.md` (také čeká na approach gate).
> **Depth**: Full-UX — povoleny nové UX koncepty (sloupcový layout, timeline, semantické vrstvy), ne jen CSS kosmetika.
> **Mockup**: `mockup.html` (v2 — vizuálně sjednoceno s DL navbar v3.2, viz sekce „Shared Design Language")

## Problem Statement

User citace: **„Přijde mi takový nevýrazný, nezajímavý, nic neobsahuje, i když jako pro basic věci stačí."**

To jsou tři odlišné diagnózy, které musí redesign řešit současně:

1. **Nevýrazný (visual identity)** — řádky jsou 2řádkové karty s uniformní šedou typografií. Jediné barevné signály jsou status code pill (2xx zelená / 4xx oranžová / 5xx červená) a provider brand barva. Při scanování 50+ requestů nejsou eventy vizuálně rozlišené — page_view vypadá jako purchase vypadá jako click. Detail pane taby (Decoded/Query/POST/…) jsou textové bez kontextu (neví se, kolik parametrů který tab obsahuje).
2. **Nezajímavý (žádný wow / diferenciace)** — současný list nevyužívá to, co TagDragon umí jinam: `getEventTypeCategory()` (`src/panel/utils/event-category.ts:9`) už klasifikuje eventy na page/interact/identity, ale **používá se jen v decoded tabu detail pane**, ne v listu. Decoded params (hlavní hodnota nástroje) se v listu vůbec neukazují. Nástroj pro marketéry vypadá jako generický proxy log.
3. **Nic neobsahuje (nízka informační hustota)** — řádek ukazuje event + čas + provider + method + status + endpoint path, ale **ne duration a size**, které `ParsedRequest` obsahuje (`src/types/request.ts:20-21`) a pro které už existují CSS třídy (`.req-duration`, `.req-size` v `styles/input.css:477-480`, `.slow-row` na `:344`) — **JS je nikdy negeneruje** (verifikováno grepem: 0 výskytů v `src/`). Detail pane summary ukazuje data, ale tab badgy/counts chybí.

### Pozitivní zásoby (nesmazat, navázat na ně)

- Dragon Eye brand palette (amber/gold na teplém darku, `styles/input.css:116-199`) — silný základ, approaches musí zůstat v brandu (lesson: „safe paleta = AI výplod; kotvit v reálném brandu").
- Provider brand barvy + glow dot (`getProviderColor/getProviderGlow`, `src/shared/provider-brand-colors.ts`).
- Page navigation dividers (`src/panel/utils/nav-divider.ts`) — session timeline už implicitně existuje.
- Event-type kategorizace (page/interact/identity) — hotová util čekající na vizuální využití.
- 4 view mode (Stream/Grouped/Pinned/Stack) — list architektura je hotová, revamp se týká **řádků**, ne mode logiky.

## Target Users / Stakeholders

- **Primární**: tag QA specialista / marTech konzultant — denně skenuje desítky eventů, hledá anomálie (chybějící parametry, špatné env, neočekávané eventy). Potřebuje **rychlé vizuální rozpoznání typu eventu** bez čtení textu.
- **Sekundární**: vývojář / marketér-občasník — ocení čitelnost a „wow" při first impression (Chrome Web Store, demo kolegům).
- **Decision maker**: vlastník projektu (user).

## Success Metrics & KPIs

- **Rozpoznání typu eventu**: page_view vs purchase vs click rozlišitelné na < 1 s bez čtení textu (barva/tvar, měřitelné na mockupu user testem „ukecej, co vidíš").
- **Informační hustota**: v Rich tieru vidí uživatel ≥ 8 informací per řádek (dnes 6); v Compact tieru ≥ 20 řádků ve výchozí výšce panelu (dnes ~12 při 2řádkových kartách).
- **Diferenciace**: mockup ukazuje ≥ 3 prvky, které žádný generický proxy nemá (event-type semantika, decoded param preview, provider brand system).
- **Visual consistency**: Network i DataLayer tab používají tutéž pilulkovou/chip gramatiku (měřitelně: stejné výšky, poloměry, .on stavy — viz sekce níže).
- **Zero functional loss**: všechny existující interakce fungují 1:1 — klik=select, pin btn, keyboard nav (↑↓/Enter/Backspace), page dividers, goto-highlight flash, filtry. Zkratky beze změny.
- **Perf**: render času 100 řádků bez regrese (> 2× horší = fail); `npm run test` 2896 zelených; DOM testy na `.req-row` hook classes procházejí beze změny selektorů.

## Shared Design Language (sjednocení s DL navbar v3.2) — MANDATORY

> Kontext: `docs/specs/datalayer-navbar-redesign/` (v3.2 „Quiet Pass", PLAN APPROVED) definovalo
> vizuální gramatiku pro DL tab. Network revamp ji **dědí 1:1** — uživatel nesmí vidět dva
> různé „dialekty" v jedné extension. Vizuální SoT: `mockup-v3.2.html` (DL) + `mockup.html` v2 (Network).

### Pilulková/chip gramatika (z mockup-v3.2.html, řádky 62-110)

| Prvek | DL v3.2 definice | Network revamp použití |
|---|---|---|
| **Chip/pilulka výška** | 22px (live-pill 23px, spill 21px) | Density switcher container = 22px |
| **Border-radius** | 11px (full pill) | Density switcher container |
| **.on / active stav** | `background: accent-muted; color: accent; font-weight 600` | Density switcher `.active` (identické) |
| **Idle stav** | transparent bg, 1px `--border`, text-1 | Density switcher idle |
| **Počty** | `.cnt` mono 9.5-9px text-2 (v .on = inherit) | Tab badgy v detail pane (`.dbadge`) — accent-muted bg |
| **Icon tile** | — (DL nemá) | Type icon: **plně zaoblený r9** (pilulková rodina, NE čtvercový) |
| **Value chip** | `.ecochip`: r9, bg-2, 1px border, mono, value font-weight 600 | Amount chip na purchase řádcích (identická stavba) |
| **Tečka s významem** | `.cdot` 6px | Type rail (řádkový) — sdílená semantika „barva = kategorie" |
| **Tooltipy místo labelů** | Row 3 bez textu, `title` tooltip | Density switcher: tooltipy, žádný trvalý hint text |

### Quiet Pass pravidla (v3.2 filozofie — platí i pro Network)

1. **Jedna jednotka na signál** — event type kódujeme rail + barvou ikony (Cozy/Rich), v Compactu **jen rail** (ikona skryta — redundantní encoding odstraněn, ne dvojitý).
2. **Žádné duplicity** — co je vidět v řádku, neopakuje se ve status baru (Network status bar zůstává dle v3.2 poznámky beze změny: size/avg segmenty netknut).
3. **Progressive disclosure** — max 1 řádek preview v Rich; plná data žijí v detail pane.
4. **Degradace ≤620/≤500/≤400px** — density switcher zůstává (je prioritní), deguruje label→ikona jako view modes.

### Co se NEsdílí (záměrně)

- **Sémantika barev**: DL chips používají červenou=issues, modrou=consent... Network rail modrou=page, fialovou=interact. Sdílí se **tvar a metrika**, ne konkrétní význam barvy (různé domény, žádná kolize na stejné obrazovce — nelze je vidět současně).
- **Network status bar segmenty** (size/avg) zůstávají — DL dieta se jich netýká (explicitní poznámka v PLAN v3.2, ř. 16-17).

## Competitive Pattern Analysis (všech 6 referencí dle user volby)

| Nástroj | Vzor k převzetí | Vzor k odmítnutí |
|---|---|---|
| **Chrome DevTools Network** | Sloupcová striktnost, sticky column header, status/method jako barevné kódy v pevných sloupcích, monotónní = rychlý scan | Čistě URL-centric logika — TagDragon eventy nemají smysluplnou URL, ale event name + params |
| **Proxyman** | Barevné odlišení method v samostatném pilíři, komfortní řádky s metadaty, Smart Filters presety (předmět toolbar specu) | macOS-only vizuální toolkit |
| **Charles** | Informační hustota, strom struktura pro seskupení (máme jako Grouped/Stack view) | Zastaralá typografie, nulový brand — přesně to, co user nechce |
| **HTTP Toolkit** | Moderní karty s výraznými labels, kontextové panely, odvážnější typografická hierarchie | Velké karty žerou vertikálu při 200+ requestech |
| **AEP Debugger** | Per-solution brand kontext (≈ naše provider barvy), environment badge viditelnost | Nepřehledný homogenní list bez hierarchie |
| **Requestly** | Moderní SaaS look — chips, soft shadows, rounded kontejnery, přívětivost pro ne-devs | Vertikální rail navigace (žírá šířku DevTools panelu) |

**Syntéza**: TagDragon může kombinovat DevTools hustotu (sloupce, sortable) + HTTP Toolkit výraznost (typografie, brand) + vlastní semantiku eventů (nikdo z konkurence to má — jedinečná výhoda nástroje, který vidí do dataLayeru i requestů).

## Approaches Explored

### Approach A: „Data Console" (DevTools orthodoxy)

- **Description**: List se mění na single-line **sloupcovou tabulku**: sticky column header (Time | Icon | Event | Provider | Method | Status | Duration | Size), řádky 24px, CSS Grid template columns, sortable sloupce (klik na header, asc/desc šipka). Event name mono, provider jen barevný dot + zkratka. Detail pane beze změny. Vizuální identita: „profesionální nástroj pro profiaky" — striktní, monotónní, maximální hustota.
- **Business**: silná kredibilita u dev/QA publika, sken rychlost nejvyšší ze všech approaches; ale **nesplňuje „nezajímavý"** — vypadá jako DevTools klon, nula diferenciace, brand amber by zbyl jen na akcentech. Pro marketérskou cílovku méně přívětivé.
- **Technical**: refactor `rowTemplate` (`src/panel/components/request-list.ts:72-91`) z flex-column na grid-row; nový column-header element nad `#request-list`; sort stav do `src/panel/state.ts` + persistence přes existující config pattern; **rozbije** pinned/grouped view reuse (oba volají `createRequestRow` — `pinned-view.ts:87`, `grouped-view.ts:367` — musely by renderovat grid řádky bez header kontextu). Duration/size data už existují v `ParsedRequest`.
- **Risks**: největší zásah do DOM struktury → nejvíc DOM testů k přepisu (`tests/panel/components/request-list-dom.test.ts`); sorting + live stream interakce (nové řádky při sortu = jump) vyžaduje novou logiku; grouped/pinned reuse křehké.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 3/5 | 3/5 | 3/5 | 3/5 |

### Approach B: „Event Cards 2.0" (diferencovaná bohatost)

- **Description**: Zachovat 2řádkový card formát, ale maximalizovat sémantii: (1) **event-type color coding** — levý rail řádku + ikonka barvené dle `getEventTypeCategory()` (page=modrá, interact=fialová, identity=zelená, purchase/ecommerce=amber brand) — doplnit `getEventTypeCategory` o ecom kategorii; (2) **decoded param preview** — 3. řádek s 1–2 klíčovými parametry (`en=page_view · _c=id.123`) v mono typu, muted; (3) **mini-timeline sloupec** — 24px pruh vlevo vizualizující pozici v session (vazba na page dividers); (4) purchase eventy dostanou `$` amount badge z ecommerce parametrů. Detail pane: tab badgy s počty položek.
- **Business**: přesně cílí na „nezajímavý" — TagDragon vypadá jako žádný jiný nástroj; demo/wow efekt pro Chrome Web Store silný; ale při 200+ requestech klesá hustota (3řádkové karty), scan pomalejší, „nevýrazné" řeší, „nic neobsahuje" řeší, ale profesionálové s 1000 requesty budou frustrovaní.
- **Technical**: čistě rozšíření `createRequestRow` (`request-list.ts:101-223`) + CSS v `styles/input.css:269-492`; žádné breaking změny DOM struktury (nové child spans v template); param preview z `data.decoded` (už parsované); mini-timeline = levý border gradient dle `row.dataset.pageNavId` pořadí; ecom badge = lehký grep na `ecommerce` parametry v decoded. View mode reuse funguje (pinned/grouped dostanou vzhled zdarma).
- **Risks**: defaultní hustota klesá (nutný compact fallback → částečně vlastně Approach C); ecom parametr extrakce je heuristic (co když formát není standardní); mini-timeline může být vizuální šum při krátkých session.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 4/5 | 4/5 | 3/5 | 4/5 |

### Approach C: „Adaptive Density" (hybrid — doporučeno)

- **Description**: **Formát řádku se stane first-class volbou**, ne skrytým settings togglem:
  - **3 densitní tiery** přepínatelné segmented control v Row 2 (vedle view modes): **Compact** (single-line, ≈ Approach A řádek bez headerů — pro 200+ requestů), **Cozy** (dnešní 2řádková karta, default), **Rich** (Approach B karty s param preview — pro demo/QA analýzu). Stav persistován v config (pattern: `collapsedGroups` v `src/panel/state.ts`).
  - **Sémantická vrstva společná všem tierům**: event-type barva levého railu (page/interact/identity/ecom) + status/method pilíře konzistentní napříč tiery → i compact zůstává „TagDragon", ne DevTools klon.
  - **Detail pane upgrade**: tab badgy s počty (Decoded 14 · Query 8 · POST 3), summary row s provider brand barem vlevo, prázdný stav s návodem na klávesové zkratky.
  - **Empty state + status bar doladění**: status bar doplní duration/size agregační badge (data už status bar počítá — `updateStatusBar` v `src/panel/components/status-bar.ts`), prázdný stav dostane jemnější brand tvary.
- **Business**: jediný approach, který řeší **všechny tři diagnózy** bez kompromisu: compact = hustota, rich = wow, sémantická vrstva = výraznost. Reflektuje reálné pracovní režimy (rychlý scan vs. detailní analýza). Riziko: „tři režimy = třikrát víc udržby" — mitigováno sdíleným rendererem.
- **Technical**: `compact-rows` body class **už existuje** (`styles/input.css:866-879`, `applyCompactRowsClass` v `src/panel/controllers/toolbar-controller.ts`, settings toggle) — Compact tier = existující compact + doplnit duration/size span; Cozy = status quo; Rich = přírůstky z Approach B. Segmented control = rozšíření `#view-mode-switcher` pattern (`public/panel.html:110-128`, `src/panel/views/view-mode-switcher.ts`). **Renderer zůstává jeden** (`createRequestRow` s tier parametrem) → pinned/grouped reuse zachován. DOM testy: compact tier testy už existují (compact-rows CSS), Rich přidá nové assertions.
- **Risks**: tři tiery = trojnásobná vizuální QA (mitigace: živý mockup se všemi tiery před implementací); user může cítit „proč další nový toggle" — pozice vedle view modes musí být intuitivní; persist do config přidá migration edge (staré `compactRows` boolean → tier enum).

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 4/5 | 5/5 | 4/5 | 5/5 |

## Recommendation

**Approach C (Adaptive Density)** — postavený na infrastruktuře, která už v repo existuje (compact-rows, event-category, config persistence, view-mode-switcher pattern), takže feasibility je vysoká přesto, že dopad je největší. Approach A je příliš daleko od „wow" požadavku; Approach B samostatně řeší jen 2 ze 3 diagnóz.

**Doporučený postup rozhodování**: živý interaktivní mockup (pattern z `docs/specs/datalayer-navbar-redesign/mockup-v3.2.html` — konvergovalo se na něm iteracemi) se všemi 3 tiery + detail pane variantou. **Approach volba se děje nad mockupem** (lesson: „rozhoduje živý mockup"), pak následuje PLAN.

## Cross-spec Dependencies

- **`docs/specs/datalayer-navbar-redesign/`** (v3.2, PLAN APPROVED): **sdílená pilulková gramatika + Quiet Pass pravidla — MANDATORY** (viz sekce výše). Implementačně: pokud DL navbar jde do produkce první, Network revamp přebírá jeho CSS patterny; pokud současně, extrahovat společné tokeny (`.pill`, `.chip`, `.on` stavy) do `styles/panel/base.css` ať neexistují 2 kopie.
- **`docs/specs/network-tab-redesign/SPEC.md`** (toolbar, gate otevřen): Approach C tam obsahuje Row 2 quick chips; segmented density control v Row 2 musí s tím počítat (společný prostor). Density switcher má **přednost** (je součást tohoto specu), chips se vejdou vedle.
- **`src/panel/utils/event-category.ts:getEventTypeCategory`** — pokud Approach B/C: rozšířit o `'ecommerce'` kategorii (purchase/transaction/refund patterny) + odpovídající test v `tests/` (nyní test neexistuje pro ecom — grep verify: žádný ecom pattern v souboru).

## Assumptions (k potvrzení)

1. **DOM hook classes zůstávají**: `.req-row`, `.req-primary`, `.req-secondary` názvy se nemění (vázáno na `updateVisibleRowCache` selektor `request-list.ts:33-37`, keyboard nav, DOM testy) — mění se jen jejich obsah/CSS.
2. View modes (Grouped/Pinned/Stack) dědí vzhled řádků automaticky přes `createRequestRow` reuse — Stack view má vlastní DOM (`.stack-node`) a zůstává mimo scope.
3. Page dividers zůstávají — případný mini-timeline prvek nesmí kolidovat s `createNavDivider`.
4. Žádná virtualizace v této iteraci (2 896 testů zelených = baseline stability priorita); vizualizace 500+ requestů = Open Question pro budoucí spec.
5. Extension target = aktuální Chrome (container queries / `:has()` / `color-mix()` OK).

## Open Questions

0. **APPROACH VOLBA (gate)**: A, B, nebo C? Rozhoduje se nad živým mockupem (`mockup.html` v2) — approach + default tier se rozhodnou společně.
1. **Default tier**: Cozy (dnešní chování, bezpečné), nebo Rich (wow first impression, ale hustota ↓)?
2. **Event-type barvy**: page=modrá / interact=fialová / identity=zelená / ecom=zlatá brand — souhlasí mapování, nebo chceš jinou sémantiku (např. ecom=violet k brandu)?
3. **Rich tier param preview**: kolik parametrů (1–2) a které mají prioritou (`en`, `_c`, ecommerce amount, custom)? Dnes `data.decoded` obsahuje vše → nutná prioritizace.
4. **Segmented control umístění**: Row 2 vedle view modes (doporučeno), nebo do settings (míň viditelné)?
5. **Compact tier sloupce**: jen event+time+provider+status+duration+size (mockup v2 ukazuje), nebo i endpoint? Ikona skrytá (Quiet Pass) — souhlas?
6. **Detail pane tab badgy**: counts ano/ne? (malý zásah, samostatný acceptance blok v PLANu)
7. **Migration**: existující `compactRows` config boolean → mapovat 1:1 na Compact tier při prvním loadu?

## Spec Checklist (Q1-Q6)

- **Q1 anchors**: ✅ každý bod má file+symbol+řádek (request-list.ts:72-91/101-223, input.css:269-492/866-879, event-category.ts:9, view-mode-switcher, status-bar.ts:updateStatusBar, toolbar-controller:applyCompactRowsClass; DL grammar: mockup-v3.2.html:62-110).
- **Q2 pattern completeness**: ✅ všechny render cesty řádků pojmenovány: stream (`request-list.ts`), pinned reuse (`pinned-view.ts:87`), grouped reuse (`grouped-view.ts:367` + `views/grouped.css:217-234`), Stack view mimo scope (vlastní DOM), detail pane (panel.html:584-662 + `detail-tabs/*`), empty state (panel.html:529-571). Sdílené CSS patterny: při implementaci extrahovat do base.css, aby DL i Network kopírovaly ze stejného zdroje.
- **Q3 reality check**: ✅ verifikováno grepem — `.req-duration`/`.req-size` CSS existují, JS negeneruje (dead CSS k reaktivaci); `getEventTypeCategory` bez ecom kategorie; compact-rows infra existuje; visible-cache selektor závislý na `.req-row`; DL v3.2 grammar čtena z mockup-v3.2.html (verifikováno grepem ř. 62-110).
- **Q4 implementability**: ✅ acceptance metrics + success criteria + edge cases (migration, reuse views, shared-grammar extrakce) uvedeny; detailní per-fáze criteria vzniknou v PLANu po approach volbě.
- **Q5 pre-conditions**: do PLANu — baseline `npm run test` (2896 zelených) + `npm run build` před implementací; navíc: stav DL navbar implementace (jestli v3.2 patterny už existují v produkci, nebo se extrahují z mockupu).
- **Q6 approach confirmation**: ⏳ **gate otevřen** — user volí A/B/C + default tier nad mockupem v2; žádný PLAN před volbou.
