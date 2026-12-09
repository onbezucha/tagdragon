# Spec: Grouped View Redesign

> **Stav**: ✅ Finalizováno — všechna otevřená rozhodnutí potvrzena, připraveno k implementaci
> **Datum**: 2025-01-XX
> **Inspirace**: https://eventwatcher.dev (Grouped View — 8 pivot dimensions, rich metadata per group)
> **Rozsah**: Bug fix → Metadata redesign → Data pipeline pro slabé pivoty

---

## Problem Statement

Grouped view v navbaru (view-mode switcher → "Grouped") **vypadá prázdný** —
uživatel vidí group hlavičky (např. "GA4: 15"), ale po rozbalení skupiny
nejsou uvnitř žádné řádky. Kromě tohoto bugu Grouped view postrádá analytickou
hloubku, kterou má EventWatcher: žádná agregovaná metadata na úrovni skupiny,
žádný vizuální branding, a tři z osmi pivot dimenzí (`cookie`, `consent`,
`identity`) jsou placeholdery bez reálných dat.

Tento spec řeší:
1. **BUG**: Rows v Grouped view jsou skryté kvůli chybné visibility logice
2. **REDESIGN**: Group hlavičky bez užitečných metadat — chybí souhrnné statistiky
3. **DATA PIPELINE**: Slabé pivoty (cookie, consent, identity) nemají datový zdroj

---

## Root Cause Analysis: BUG (prázdné skupiny)

### Mechanismus

```
GroupedView.buildRowEl(req)  [src/panel/views/grouped-view.ts:351]
  └─ createRequestRow(req, false)   ← isVisible = false
       └─ [src/panel/components/request-list.ts:209-212]
            if (!isVisible) {
              row.classList.add(providerHidden ? 'provider-hidden' : 'filtered-out');
            }
       └─ CSS: .req-row.filtered-out { display: none; }   [styles/input.css:316-318]
            └─ ROW JE SKRYTÝ ← BUG
```

### Proč je `isVisible = false`

Komentář v `grouped-view.ts:7` vysvětluje záměr: GroupedView volá
`createRequestRow(data, false)` aby **neznečistil** sdílený `_visibleRows`
cache (vlastněný StreamView). StreamView používá tento cache pro keyboard
navigation (`navigateList()`). Pokud by GroupedView přidal rows do cache,
keyboard navigation by skákal na neviditelné rows po přepnutí zpět na Stream.

### Proč je to špatné řešení

Parametr `isVisible` v `createRequestRow()` má **dva účely**, které jsou
sloučené do jednoho booleanu:
1. **Cache management** — přidat do `_visibleRows` cache nebo ne
2. **CSS visibility** — přidat `filtered-out` třídu (→ `display: none`) nebo ne

GroupedView potřebuje (1) = ne (nepřidávat do cache), ale (2) = ano (rows mají
být viditelné). Současný kód to ale nedokáže vyjádřit — předává `false`, což
splní (1) ale rozbije (2).

---

## Current State of Pivot Dimensions

Audit `src/panel/views/grouped-pivot.ts` — 8 pivotů, rozdělených do 3 tiers:

### Tier 1: Plně funkční (po bug fixu)

| Pivot | Funkce | Datový zdroj | Poznámka |
|---|---|---|---|
| `tool` | `pivotByTool()` | `req.provider` | ✅ Brand color + icon dostupné |
| `eventName` | `pivotByEventName()` | `req._eventName` | ✅ Populováno v `indexRequest()` |
| `page` | `pivotByPage()` | `req._pageNavId`, `req._pageUrl` | ✅ Chronologické řazení |
| `endpoint` | `pivotByEndpoint()` | `new URL(req.url).hostname` | ✅ |
| `dataLayer` | `pivotByDataLayer()` | `req._triggeringPush` | ✅ Binární split |

### Tier 2: Funguje ale hrubý

| Pivot | Funkce | Datový zdroj | Problém |
|---|---|---|---|
| `identity` | `pivotByIdentity()` | `req._hasUserId` (boolean) | Pouze "With/Without User ID" — neextrahuje skutečnou ID hodnotu |

### Tier 3: Placeholder (žádná reálná data)

| Pivot | Funkce | Současný stav | Co chybí |
|---|---|---|---|
| `cookie` | `pivotByCookie()` | Vrací "Cookie data not available" | Cookies se parsují v `header-parser.ts:67` do `ParsedHeader.cookies`, ale neukládají se do `ParsedRequest` pro pivoting |
| `consent` | `pivotByConsent()` | Vrací "Unknown consent state" | Consent data existuje (`consent-panel.ts`, `ConsentData`), ale chybí consent snapshot per-request (timeline) |

---

## Data Pipeline Audit (pro Tier 2-3)

### Cookies — NEJBLIŽŠÍ k naplnění

**Existující infrastruktura**:
- `src/panel/utils/cookie-parser.ts:13` — `parseCookies()` parsuje `Cookie` header do `ParsedCookie[]`
- `src/panel/utils/header-parser.ts:66-68` — při parsování headers detekuje cookie header a volá `parseCookies()`
- Výsledek se uloží do `ParsedHeader.cookies` (v rámci lazy-loaded `requestHeaders`)

**Proč pivot nefunguje**: `indexRequest()` (`src/panel/controllers/network-controller.ts:51-59`)
nepřistupuje k cookies — extrahuje jen `_eventName`, `_hasUserId`, `_statusPrefix`.
Cookies zůstávají v lazy `requestHeaders`, ke kterým pivot nemá přístup.

**Řešení**: V `indexRequest()` extrahovat cookie names z `requestHeaders.cookie`
do `ParsedRequest._cookieNames` (nové pole). Pivoting pak může grupovat podle
cookie name.

**Komplexita**: Nízká (~1 den). Cookie parsing už existuje, jen se výsledek
musí propagovat do `ParsedRequest`.

### Identity — střední komplexita

**Existující infrastruktura**:
- `indexRequest()` kontroluje `USER_ID_PARAM_KEYS` → `_hasUserId` (boolean)
- Identity param keys jsou definované v `network-controller.ts`

**Problém**: Pivot ví jen "má / nemá ID", ale ne **jakou** ID hodnotu.
Groupovat podle konkrétního user ID (např. "user_123: 5 events") by bylo
analyticky mnohem cennější.

**Řešení**: V `indexRequest()` extrahovat skutečnou ID hodnotu (první match z
`USER_ID_PARAM_KEYS`) do `ParsedRequest._userIdValue`. Pivot pak grupuje podle
hodnoty. PII masking viz [Confirmed Decisions](#confirmed-decisions-z-qa-s-uživatelem).

**Komplexita**: Střední (~1 den). PII masking strategie potvrzena (poslední 4 znaky).

### Consent timeline — NEJVĚTŠÍ komplexita

**Existující infrastruktura**:
- `src/panel/components/consent-panel.ts` — detekuje CMP a čte consent categories
- `src/shared/cmp-detection.ts` — eval scripty pro OneTrust, UserCentrics, Cookiebot…
- `src/types/consent.ts` — `ConsentData`, `ConsentCategory`, `GoogleConsentMode`
- Consent override (Accept All / Reject All) funguje a perzistuje

**Co chybí**: **Consent snapshot per page navigation**. Současná consent data
jsou jen aktuální stav (poslední čtení). Neexistuje:
1. Snapshot consent state v okamžiku každé navigace
2. Korelace request → consent state (jaký consent platil, když request odeslán)
3. Timeline struktur pro pivot "jaké consent category měl request v okamžiku firing"

**Řešení**: Nová komponenta — consent snapshot store:
- Na každé `receivePageNavigation()` uložit snapshot `ConsentData`
- Každému `ParsedRequest` přiřadit `_consentSnapshotId` (ID snapshotu platného v daném čase)
- Pivot `consent` grupuje podle Google Consent Mode vektoru (potvrzeno)

**Komplexita**: Vysoká (~3-4 dny). Nový subsystém, asynchronní (consent čtení
přes `inspectedWindow.eval`), korelace timestamps.

---

## Approaches Explored

### Approach A: Quick Fix Only (bugfix)

- **Popis**: Opravit visibility bug v `createRequestRow()` tak, aby Grouped view
  začal fungovat. Žádné nové featury, žádné metadata.
- **Business**: Rychlé (½ dne). Grouped view bude použitelný, ale bez added value
  oproti Stream view (jen jinak seřazené rows).
- **Technical**: 1 soubor, ~10 řádků.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 5/5 | 2/5 | 5/5 | 2/5 |

### Approach B: Full Redesign (metadata + pipeline naráz)

- **Popis**: Opravit bug + přidat metadata na group hlavičky + postavit datové
  pipeline pro všechny slabé pivoty najednou.
- **Business**: Větší práce (5-7 dní), vysoký dopad. Grouped view se stane
  plnohodnotným analytickým nástrojem.
- **Technical**: ~10 souborů, nové subsystémy (consent timeline), vyšší riziko
  regrese.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 2/5 | 5/5 | 2/5 | 5/5 |

### Approach C: Phased Rollout (doporučeno — POTVRZENO UŽIVATELEM)

- **Popis**: Rozdělit do 4 fází. Každá fáze je samostatně shippable a přináší
  měřitelnou hodnotu.
- **Business**: Bug fix za ½ dne → metadata za 2-3 dny → pipeline za 2 dny →
  consent timeline (oddlžené).
- **Technical**: Nízké riziko — každá fáze staví na ověřeném základu.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 4/5 | 5/5 | 4/5 | 5/5 |

---

## Recommendation

**Approach C: Phased Rollout** — potvrzeno uživatelem.

### Odůvodnění:

1. **Fáze 1 (bug fix)** musí být první — nemá smysl stavět metadata na
   rozbitém rendering. Fix je triviální a okamžitě zpřístupní 5 funkčních
   pivotů.
2. **Fáze 2 (metadata redesign)** přináší největší perceived value — group
   hlavičky s agregovanými statistikami transformují Grouped view z "jiný
   seznam" na analytický nástroj.
3. **Fáze 3 (cookie + identity pipeline)** jsou nejbližší k naplnění —
   existující parsing infrastruktura, jen se výsledky nepropagují. Nízké
   riziko, vysoký dopad na pivot kvalitu.
4. **Fáze 4 (consent timeline)** je největší a může být oddláno — consent
   pivot je analyticky cenný, ale vyžaduje nový subsystém.

---

## Confirmed Decisions (z Q&A s uživatelem)

| Otázka | Rozhodnutí |
|---|---|
| Směr řešení | **Phased** (fix → redesign → pipeline) |
| Slabé pivoty | **Build pipeline** (nezahazovat, naplnit daty) |
| Group header design | **Compact + collapsible metadata** (default kompaktní, rozbalitelné přes 'i' ikonu) |
| Pivot dimenze | Zachovat všech 8 (po pipeline naplnění budou všechny smysluplné) |
| Metadata v compact zobrazení | Count badge + brand color/icon + error badge (when >0) |
| Metadata v rozbaleném zobrazení | Top event names + time range + status breakdown |
| **PII masking v identity pivotu** | **Poslední 4 znaky** přes existující `maskValue()` z `src/panel/utils/mask-value.ts` — konzistentní s header/cookie masking (`••••1234`) |
| **Consent pivot granularity** | **Google Consent Mode vektor** (4 stavy: `ad_storage` + `analytics_storage` granted/denied) — strukturované, rozšířitelné později |
| **Metadata panel default state** | **Vždy zavřený** (kompaktní default) — metadata až po klik na 'ⓘ' ikonu; stav se NEperzistuje napříč re-render (nový render = vše zavřené) |

### Metadata recommendations (uživatel vybral "collapsible-meta", konkrétní metadatové typy doporučeny na základě analytické hodnoty):

**Vždy viditelné (compact header)**:
- ✅ Count badge (již existuje)
- ✅ Brand color accent + kategorie ikona (z `GROUP_ICONS` / `getProviderColor()`)
- ✅ Error badge — počet requestů se statusem ≥400 (červený, jen když >0)

**Rozbalitelné (přes 'ⓘ' ikonu nebo rozkliknutí)**:
- ✅ Top 3-5 event names s počty
- ✅ Časový rozsah (first hit → last hit)
- ✅ Status breakdown (2xx / 3xx / 4xx / 5xx počty)

---

## Phase Breakdown

### Phase 1: Bug Fix — Rows visibility (½ dne)

**Cíl**: Grouped view zobrazí rows uvnitř skupin.

**Root cause**: `createRequestRow(req, false)` přidává `filtered-out` třídu
kvůli sloučení cache-management a CSS-visibility do jednoho booleanu.

**Řešení**: Oddělit cache management od CSS visibility.
- `createRequestRow(data, isVisible, addToCache)` — 3 parametry místo 2
- NEBO: ponechat 2 parametry, ale GroupedView po vytvoření row ručně odstraní
  `filtered-out` třídu: `row.classList.remove('filtered-out', 'provider-hidden')`

**Anchor points**:
- `src/panel/components/request-list.ts:101` — `createRequestRow()` signatura
- `src/panel/components/request-list.ts:209-212` — visibility class logika
- `src/panel/views/grouped-view.ts:351` — `buildRowEl()` volání
- `src/panel/views/grouped-view.ts:365-402` — `incrementalUpdate()` append path

**Acceptance criteria**:
- [ ] Group view zobrazí rows uvnitř rozbalených skupin
- [ ] Klik na row otevře detail pane (stejně jako Stream view)
- [ ] Stream view keyboard navigation funguje po přepnutí Grouped → Stream
- [ ] `_visibleRows` cache není znečištěný rows z Grouped view

---

### Phase 2: Metadata Redesign — Rich group headers (2-3 dny)

**Cíl**: Group hlavičky obsahují agregovaná metadata + vizuální branding.
Kompaktní default s rozbalitelnou metadata sekcí.

**Scope**:

#### 2a. Metadata computation (pure functions)

Rozšířit `GroupNode` interface v `src/panel/views/grouped-pivot.ts`:

```typescript
export interface GroupMetadata {
  count: number;
  errorCount: number;          // status >= 400
  topEventNames: { name: string; count: number }[];  // top 3-5
  timeRange: { first: string; last: string } | null; // ISO timestamps
  statusBreakdown: { '2xx': number; '3xx': number; '4xx': number; '5xx': number };
}

export interface GroupNode {
  key: string;
  label: string;
  count: number;
  requests: ParsedRequest[];
  metadata?: GroupMetadata;  // ← NOVÉ
}
```

Přidat `computeGroupMetadata(requests: ParsedRequest[]): GroupMetadata` do
`grouped-pivot.ts` — pure funkce, testovatelná nezávisle.

**Anchor points**:
- `src/panel/views/grouped-pivot.ts:17-23` — `GroupNode` interface
- `src/panel/views/grouped-pivot.ts:34-47` — `pivotByTool()` (vzor pro všechny pivoty)
- `src/panel/views/grouped-pivot.ts:218-237` — `pivotRequests()` dispatch

#### 2b. Brand visualization na group hlavičkách

Group header zobrazí:
- Kategorie ikona (z `GROUP_ICONS` v `src/panel/utils/group-icons.ts`) — relevantní
  pro `tool` pivot (kategori provideru)
- Brand color accent (z `getProviderColor()`) — relevantní pro `tool` pivot
- Pro ostatní pivoty (eventName, page, endpoint…): generická ikona

**Anchor points**:
- `src/panel/views/grouped-view.ts:279-342` — `buildGroupEl()` (DOM construction)
- `src/panel/utils/group-icons.ts` — `GROUP_ICONS`, `GROUP_COLORS` (již existují)
- `src/shared/provider-groups.ts:114` — `getProviderGroup()` (mapování provider → kategorie)
- `src/shared/provider-brand-colors.ts` — `getProviderColor()`, `getProviderGlow()`

#### 2c. Collapsible metadata panel (default: COLLAPSED)

**Default state: VŽDY ZAVŘENÝ** (potvrzeno uživatelem). Metadata panel se
otevírá klikem na 'ⓘ' ikonu v group hlavičce. Stav rozbalení se NEperzistuje
— každý nový render (pivot switch, filter change, incremental update) vrací
všechny metadata panely do zavřeného stavu. To znamená:
- Žádný `Set<string>` pro pamatování otevřených group (jako `collapsedGroups`)
- Každý `render()` volá generuje metadata panel v zavřeném stavu
- Klik na 'ⓘ' toggle `.metadata-open` třídu lokálně na daném `.group-wrap`

Group header obsahuje 'ⓘ' ikonu. Klik otevře/zavře metadata panel pod hlavičkou
(animovaný, `max-height` transition). Metadata panel obsahuje:
- Top event names (s count bary)
- Time range (formatted)
- Status breakdown (barevné pills)

**Anchor points**:
- `src/panel/views/grouped-view.ts:279-342` — `buildGroupEl()` (přidat metadata panel)
- `styles/panel/views/grouped.css` — nové CSS pro `.group-metadata-panel`,
  `.group-metadata-row`, animace

**Acceptance criteria**:
- [ ] `tool` pivot zobrazuje kategorie ikonu + brand barvu na hlavičce
- [ ] Error badge se zobrazí (červený) když skupina obsahuje ≥1 error request
- [ ] Klik na 'ⓘ' rozbalí metadata panel s top event names, time range, status breakdown
- [ ] **Metadata panel je default zavřený** při každém renderu
- [ ] Metadata panel je animovaný (expand/collapse transition)
- [ ] Metadata se updatuje při incremental request addition
- [ ] Dark/light theme podpora

---

### Phase 3: Data Pipeline — Cookie + Identity (2 dny)

**Cíl**: `cookie` a `identity` pivoty mají reálná data místo placeholderů.

#### 3a. Cookie extraction

**Změna**: V `indexRequest()` extrahovat cookie names z request headers.

```typescript
// src/panel/controllers/network-controller.ts — indexRequest()
// Po existující logice přidat:
const cookieHeader = data.requestHeaders?.['cookie'] ?? data.requestHeaders?.['Cookie'];
if (cookieHeader) {
  data._cookieNames = parseCookies(cookieHeader).map(c => c.name);
}
```

Pivot `cookie` pak grupuje podle cookie name:
```
▾ _ga (12 requests)
▾ _fbp (8 requests)
▾ _gcl_au (5 requests)
```

**Anchor points**:
- `src/panel/controllers/network-controller.ts:51-59` — `indexRequest()`
- `src/panel/utils/cookie-parser.ts:13` — `parseCookies()` (již existuje)
- `src/types/request.ts:12-52` — `ParsedRequest` (přidat `_cookieNames?: string[]`)
- `src/panel/views/grouped-pivot.ts:168-182` — `pivotByCookie()` (přepsat z placeholderu)

**Edge cases**:
- Request bez cookie headeru → `_cookieNames = []` → pivot skupina "(no cookies)"
- Lazy-loaded headers nemusí být dostupné při `indexRequest()` — řešit deferred
  indexing nebo pivot-time extraction (pivot čte `requestHeaders` přímo)

#### 3b. Identity value extraction (s PII masking)

**Změna**: V `indexRequest()` extrahovat skutečnou ID hodnotu.

```typescript
// src/panel/controllers/network-controller.ts — indexRequest()
const userIdKey = USER_ID_PARAM_KEYS.find(
  (key) => data.decoded?.[key] ?? data.allParams?.[key]
);
data._userIdValue = userIdKey ? (data.decoded?.[userIdKey] ?? data.allParams?.[userIdKey]) : null;
```

**PII masking (potvrzeno uživatelem): Poslední 4 znaky.**
Pivot label použije existující `maskValue()` z
`src/panel/utils/mask-value.ts` — konzistentní s header/cookie masking:

```typescript
// src/panel/views/grouped-pivot.ts — pivotByIdentity()
// Při tvorbě group labelu:
import { maskValue } from '../utils/mask-value';

const label = value ? maskValue(value) : '(anonymous)';
// Příklad: 'user_abc123def' → '••••3def'
// Příklad: 'ab' → '••••ab' (krátké hodnoty ukážou poslední 2 znaky)
```

Pivot `identity` pak grupuje podle maskované ID hodnoty:
```
▾ ••••3def (5 requests)
▾ ••••789 (3 requests)
▾ (anonymous) (12 requests)
```

**Anchor points**:
- `src/panel/controllers/network-controller.ts:51-59` — `indexRequest()`
- `src/panel/controllers/network-controller.ts` — `USER_ID_PARAM_KEYS` konstanta
- `src/types/request.ts:12-52` — `ParsedRequest` (přidat `_userIdValue?: string | null`)
- `src/panel/views/grouped-pivot.ts:184-210` — `pivotByIdentity()` (přepsat)
- `src/panel/utils/mask-value.ts:11` — `maskValue()` (již existuje, POUŽÍT pro label)

**Edge cases**:
- Multiple ID keys přítomné → použít první match (priorita z `USER_ID_PARAM_KEYS`)
- ID hodnota je prázdná string → "(empty ID)"
- ID hodnota < 8 znaků → `maskValue()` automaticky ukáže poslední 2 znaky
- PII: vždy maskovat v pivot labelu přes `maskValue()`, nikdy nezobrazit plnou ID hodnotu

**Acceptance criteria**:
- [ ] `cookie` pivot grupuje podle cookie name (ne "Cookie data not available")
- [ ] `identity` pivot grupuje podle maskované ID hodnoty (ne "With/Without User ID")
- [ ] ID hodnoty jsou maskované jako `••••<poslední 4>` přes `maskValue()`
- [ ] Krátké ID hodnoty (<8 znaků) ukážou poslední 2 znaky (chování `maskValue()`)
- [ ] Requests bez cookies/ID mají vlastní skupinu ("(no cookies)" / "(anonymous)")
- [ ] Lazy-loaded headers handling je otestovaný

---

### Phase 4: Consent Timeline (3-4 dny, oddláno)

**Cíl**: `consent` pivot má reálná data — korelace request → consent state.

**Scope**: Nový subsystém — consent snapshot store.

#### Architektura (high-level):

1. **Consent snapshot store** — nový modul `src/panel/state/consent-timeline.ts`
   - Na `receivePageNavigation()` zachytí `ConsentData` snapshot
   - Uloží `{ navId, timestamp, consentData }` do pole
   - Exportuje `getConsentAtTime(timestamp): ConsentData | null`

2. **Request correlation** — v `indexRequest()`
   - `data._consentSnapshot = getConsentAtTime(data.timestamp)`
   - Extrahuje `googleConsentMode` vektor (potvrzeno)

3. **Consent pivot — Google Consent Mode granularity (potvrzeno uživatelem)**
   - Přepsat `pivotByConsent()` tak, aby grupoval podle GCM vektoru:
     - **Group 1**: `ad_storage: granted, analytics_storage: granted` → label "Full consent"
     - **Group 2**: `ad_storage: denied, analytics_storage: granted` → label "Analytics only"
     - **Group 3**: `ad_storage: denied, analytics_storage: denied` → label "No consent"
     - **Group 4**: `googleConsentMode == null` → label "Consent unknown (no CMP / no GCM)"
   - Čtyři stavy pokrývají nejčastější konfigurace. Detailnější granularity
     (CMP categories) může být přidána později jako další pivot nebo sub-pivot.

**Anchor points**:
- `src/panel/components/consent-panel.ts` — současná consent čtecí logika
- `src/shared/cmp-detection.ts` — eval scripty pro CMP detekci
- `src/types/consent.ts:52-59` — `ConsentData` struktura (obsahuje `googleConsentMode`)
- `src/types/consent.ts:20-28` — `GoogleConsentMode` interface (`ad_storage`, `analytics_storage`…)
- `src/panel/controllers/network-controller.ts:51-59` — `indexRequest()`
- `src/panel/views/grouped-pivot.ts:55-69` — `pivotByConsent()` (přepsat)

**Komplexita a rizika**:
- Asynchronní consent čtení (`inspectedWindow.eval`) — snapshot může být delayed
- CMP inicializace trvá — consent state může být "not yet loaded" při prvních requestech
- Korelace timestamps: consent snapshot má vlastní timestamp, request má vlastní timestamp
- Google Consent Mode je Google-specific — non-Google CMPs nemusí GCM emitovat (→ Group 4 fallback)

**Acceptance criteria**:
- [ ] Consent snapshot se zachytí při každé page navigation
- [ ] Každý request má korelovaný consent state (`_consentSnapshot`)
- [ ] `consent` pivot grupuje do 4 GCM skupin (Full consent / Analytics only / No consent / Unknown)
- [ ] "No consent" skupina je vizuálně zvýrazněná (varování — requesty firing bez consent)
- [ ] Requesty bez GCM dat (non-Google CMP nebo no CMP) padají do "Consent unknown" skupiny

---

## Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| `createRequestRow` API change rozbije jiné view modes | Medium | High | Audit všech volajících: grep `createRequestRow` — GroupedView, PinnedView, StreamView. Testovat každý. |
| Metadata computation je pomalá při 1000+ requestů | Low | Medium | `computeGroupMetadata()` je O(n) per group — acceptable. Cache výsledek na `GroupNode`. |
| Lazy-loaded headers nejsou dostupné při cookie pivoting | Medium | High | Pivot-time extraction (číst `requestHeaders` přímo v `pivotByCookie()`) místo index-time. Nebo deferred indexing. |
| PII leak v identity pivot | Medium | High | Vždy maskovat ID hodnoty v pivot labelu pomocí `maskValue()`. Nikdy nezobrazit plnou ID. Maskování = poslední 4 znaky. |
| Consent snapshot race condition (CMP not loaded yet) | High | Medium | Snapshot retry logika (podobná `applyOverrideWithRetry()` v consent-panel.ts). "Consent pending" skupina. |
| GCM chybí u non-Google CMPs | High | Low | Fallback do "Consent unknown" skupiny (Group 4). Ne tichá chyba. |

---

## Open Questions

✅ Všechny open questions vyřešeny v Q&A kole (viz [Confirmed Decisions](#confirmed-decisions-z-qa-s-uživatelem)):

1. **PII masking strategie** → ✅ Poslední 4 znaky přes `maskValue()` (konzistentní s existujícím masking)
2. **Consent pivot granularity** → ✅ Google Consent Mode vektor (4 stavy)
3. **Metadata panel default state** → ✅ Vždy zavřený, neperzistentní

---

## Quality Checklist (spec-quality-checklist)

**Q1 (Anchor clarity)**: ✅ Všechny fáze mají konkrétní file:symbol kotvy.
`indexRequest()` v `network-controller.ts:51`, `buildGroupEl()` v
`grouped-view.ts:279`, `pivotByCookie()` v `grouped-pivot.ts:168`,
`maskValue()` v `mask-value.ts:11`, `GoogleConsentMode` v `consent.ts:20`.

**Q2 (Pattern completeness)**: ✅ `createRequestRow()` je volán z 3 view modes
(GroupedView:351, PinnedView, StreamView) — všechny jsou jmenovité v Phase 1
risks. Všech 8 pivot funkcí v `grouped-pivot.ts` je explicitně auditováno.

**Q3 (Reality check)**: ✅ Během analýzy bylo ověřeno:
- Cookies se PARSUJÍ (`header-parser.ts:67`) ale neukládají do `ParsedRequest`
- Consent data EXISTUJE (`consent-panel.ts`) ale bez timeline infrastruktury
- `USER_ID_PARAM_KEYS` a `_hasUserId` jsou real (ne fiktivní)
- CSS `.filtered-out { display: none }` existuje v `input.css:316`
- `maskValue()` v `mask-value.ts:11` existuje a vrací `••••` + poslední 4 znaky
- `GoogleConsentMode` interface v `consent.ts:20-28` obsahuje `ad_storage` + `analytics_storage`
- Root cause bugu je verifikován čtením kódu (ne hádání)

**Q4 (Implementability)**: ✅ Každá fáze má: scope, anchor points, acceptance
criteria, edge cases, risks. Code-implementer může začít bez dodatečných otázek.
