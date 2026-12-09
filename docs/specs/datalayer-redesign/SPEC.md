# Spec: DataLayer Tab — Redesign ("Depth Over Breadth")

> **Strategie:** Diferenciace přes hloubku. Nestračíme s EventWatcherem na šířce
> (500+ providers). Posilujeme to, co nikdo nemá: multi-source depth, consent
> intelligence, GA4 validace, source-aware insights.
>
> Související: `docs/specs/datalayer-validation/SPEC.md` (health check + benchmark)

---

## Vize

> **TagDragon = nejhlubší multi-source dataLayer debugger na trhu.**

Kde EventWatcher ukáže 500 plochých pixelů v unified streamu, my ukážeme 5 vendorů
**do hloubky** — s cumulative state, diff, obousměrnou korelací, GA4 schema
validací a consent intelligence. Ne "všechno vidíš", ale "všechno rozumíš".

### Defensible útočiště (co nikdo nemá)

| Capability | EventWatcher | GTM Preview | ObservePoint | **TagDragon (cíl)** |
|---|---|---|---|---|
| Multi-source DL depth (cumulative/diff/live) | ❌ | ❌ | ⚠️ | ✅ **🥇** |
| Obousměrná push↔network korelace | ⚠️ | ❌ | ✅ | ✅ **🥇** |
| GA4 schema validace | ❌ | ❌ | ✅ ($$$) | ✅ **🥇 (free)** |
| Consent violation detection | ✅ | ❌ | ✅ | ✅ **(nové)** |
| Source-specific insights | ❌ | ❌ | ❌ | ✅ **(nové)** |

---

## Design Principles

### 1. Progressive Disclosure (3 úrovně)

Uživatel by měl vidět jen to, co potřebuje právě teď. Hloubka je na vyžádání.

```
ÚROVEŇ 1: SCAN          ÚROVEŇ 2: UNDERSTAND      ÚROVEŇ 3: VERIFY
(push list)             (detail)                  (validation panel)
┌──────────────┐        ┌──────────────────┐      ┌──────────────────┐
│ 🟢 purchase  │  ──►   │ Intelligence:    │  ──► │ GA4 Schema:       │
│ 🟡 view_item │        │ ✅ valid · 🟢cons│      │ ❌ missing items[]│
│ 🔴 signup    │        │ ──────────────── │      │ ⚠️ currency !=ISO │
│              │        │ [Data] [Net] [Li]│      │ Consent:          │
│ "traffic     │        │  event: purchase │      │ 🔴 fired denied   │
│  light scan" │        │  ...             │      └──────────────────┘
└──────────────┘        └──────────────────┘
```

- **Scan** = "kde je problém?" (traffic light badgy na push row)
- **Understand** = "co se stalo?" (detail s kontextem)
- **Verify** = "je to správně?" (validace + consent forenzní pohled)

### 2. Consent-Native (first-class citizen)

Consent není afterthought schovaný v "Other" kategorii. Je to **badge na úrovni
ecommerce badge**. Každý push ukazuje consent stav uživatele v momentě odeslání.

**Klíčové:** Infrastructure už existuje — `src/shared/cmp-detection.ts` extrahuje
`ad_storage`, `analytics_storage`, `ad_user_data`, `ad_personalization` přes
`GET_CONSENT_DATA_SCRIPT`. `types/consent.ts` definuje typy. DataLayer tab to
prostě **nevyužívá**.

### 3. Validation-Driven (headline, ne schované)

GA4 schema validace není v Settings draweru. Je to **vizuální součást každého
pushu** — červená tečka znamená "tento purchase nemá transaction_id". Auditor
přijde a okamžitě vidí health measurementu.

### 4. Source-Aware (vendor-specific intelligence)

Stejný push z GTM a Segment vypadá jinak. TagDragon ví, že:
- **Segment** má `integrations` field (které destinations dostanou data)
- **Tealium** má `utag.data` (UDO) + tag load order
- **Adobe** má `@type` schema + ACDL event structure
- **GTM** má `gtm.uniqueEventId` (firing order)

---

## Nový Layout

### Současný (problémy)
```
┌─────────────┬──┬──────────────────────────────────────┐
│  PUSH LIST  │  │  DETAIL (5 tabů — kognitivní overload) │
│             │  │  [Push Data][Diff][State][Corr][Live]  │
└─────────────┴──┴──────────────────────────────────────┘
```
- 5 tabů bez vodítka "kde začít"
- Diff vs Current State se překrývají
- Consent/validace neexistují jako koncept
- Detail začíná syrovými daty, ne intelligence

### Navrhovaný (2 sloupce, reorganizované)

```
┌─────────────────────┬─────────────────────────────────────────────┐
│   PUSH STREAM       │  DETAIL (3 taby + intelligence strip)        │
│                     │                                              │
│  ┌────────────────┐ │  ┌────────────────────────────────────────┐ │
│  │🟢 #5 purchase  │ │  │ 💡 INTELLIGENCE STRIP                  │ │
│  │   GTM · €128   │ │  │ ✅ Valid GA4 · 🟢 Consent: all granted │ │
│  │   3→  ±2  💰   │ │  │ 🏷️ GTM-GTMXXXXXX · 3 items · EUR      │ │
│  ├────────────────┤ │  ├────────────────────────────────────────┤ │
│  │🟡 #4 view_item │ │  │ [Overview] [Network] [Live]            │ │
│  │   SEG · ...    │ │  ├────────────────────────────────────────┤ │
│  │   1→  ±5       │ │  │                                        │ │
│  ├────────────────┤ │  │  ▼ EVENT                               │ │
│  │🔴 #3 signup    │ │  │    event: purchase                     │ │
│  │   GTM · ⚠️cons │ │  │    transaction_id: 8843                │ │
│  │   2→  ±1       │ │  │                                        │ │
│  ├────────────────┤ │  │  ▼ USER                                │ │
│  │   ─── page 2 ─ │ │  │    user_id: usr_123                    │ │
│  ├────────────────┤ │  │                                        │ │
│  │🟢 #1 page_view │ │  │  ▼ E-COMMERCE  💰                      │ │
│  │   GTM          │ │  │    currency: EUR    value: 128.00      │ │
│  └────────────────┘ │  │    ┌─────────────────────────────┐     │ │
│                     │  │    │ ID    Name      Qty  Price  │     │ │
│  [filter] [sort]    │  │    │ SKU1  T-Shirt   2    €49.00 │     │ │
│                     │  │    └─────────────────────────────┘     │ │
│                     │  │                                        │ │
│                     │  │  [☑ Show changes vs previous]          │ │
│                     │  └────────────────────────────────────────┘ │
└─────────────────────┴─────────────────────────────────────────────┘
```

### Co se mění

| Element | Před | Po | Proč |
|---|---|---|---|
| **Detail taby** | 5 (Push Data, Diff, Current State, Correlation, Live) | **3** (Overview, Network, Live) | Kognitivní zátěž ↓ |
| **Intelligence strip** | Neexistuje | **Nový** — souhrn nahoře v detailu | Junior: "je to OK?" na první pohled |
| **Diff** | Samostatný tab | **Toggle v Overview** | Diff ≠ separátní pohled, je to kontext push dat |
| **Current State** | Samostatný tab | **Spojen s Live** | Live = reaktivní Current State |
| **Consent badge** | Neexistuje | **🟢🟡🔴 na push row** | First-class, GDPR high-value |
| **Validation badge** | Červená tečka (skrytá) | **✅⚠️❌ v intelligence strip** | Headline, ne afterthought |
| **Source insights** | Neexistuje | **V intelligence strip** | "Destinations: All" pro Segment atd. |
| **Push row consent indikace** | Neexistuje | **Ikona u problematických pushů** | Scan-level awareness |

---

## Detail: Push Row Redesign

### Současný push row
```
[#3] [GTM] signup   3 keys (2 nested)   +250ms   2→  ±1
```

### Navrhovaný push row (traffic-light scan)

```
NORMALNÍ (zelený):
[#3] [GTM] purchase   💰 PURCHASE   €128.00   3→  ✅   🟢   14:32:01

PROBLÉM (červený/žlutý):
[#3] [GTM] signup     3 keys            2→  ❌   🔴   14:32:01
                                         │    │
                            validation   │    │ consent violation
                            error (missing user_id)  (analytics_storage denied)
```

**Badge legenda (vlevo od timestampu):**

| Badge | Význam | Barva |
|---|---|---|
| `✅` | Validation OK | zelená |
| `⚠️` | Validation warning | žlutá |
| `❌` | Validation error | červená |
| `🟢` | Consent: all granted | zelená |
| `🟡` | Consent: partial (něco denied) | žlutá |
| `🔴` | Consent violation (event fired but required consent denied) | červená, **bold** |
| `💰` | E-commerce (existuje) | — |
| `3→` | Correlation count (existuje) | — |

**Pravidlo:** Consent badge se zobrazí **jen pokud není 🟢** (all granted = ticho,
problematické consent = vizuální alert). Exception: 🟢 se zobrazí u konverzních
eventů (purchase, begin_checkout) pro jistotu.

**Anchor:** `src/panel/datalayer/components/push-list.ts:createDlPushRow:100-211`

---

## Detail: Intelligence Strip (NOVÝ)

Když uživatel klikne na push, první co vidí, je **1-řádkový souhrn** (intelligence
strip) nad taby. Odpovídá na 3 otázky najednou:

1. **Je to validní?** (✅/⚠️/❌ + počet chyb)
2. **Jaký consent stav?** (🟢/🟡/🔴 + kategorie)
3. **Co je to za push?** (source, event, klíčové atributy)

### Vizuální návrh

```
┌─────────────────────────────────────────────────────────────────────┐
│ 💡  ✅ Valid GA4 purchase  ·  🟢 Consent: all granted               │
│     🏷️ GTM-GTMXXXXXX  ·  💰 3 items · EUR 128.00  ·  tx: #8843     │
└─────────────────────────────────────────────────────────────────────┘
```

**Problémový push:**
```
┌─────────────────────────────────────────────────────────────────────┐
│ ⚠️  ❌ 2 validation errors  ·  🔴 Consent VIOLATION                 │
│     🏷️ GTM  ·  missing ecommerce.items[]  ·  analytics_storage denied│
└─────────────────────────────────────────────────────────────────────┘
```

**Source-specific insight (Segment příklad):**
```
┌─────────────────────────────────────────────────────────────────────┐
│ 💡  ✅ Valid  ·  🟢 Consent  ·  📤 Destinations: Amplitude, Mixpanel │
│     🏷️ Segment  ·  Order Completed  ·  3 properties                  │
└─────────────────────────────────────────────────────────────────────┘
```

**Složky intelligence stripu:**

| Sekce | Zdroj dat | Kdy se zobrazí |
|---|---|---|
| Validation status | `validator.ts` výsledky | Vždy (pokud validace zapnutá) |
| Consent status | `cmp-detection.ts` snapshot | Vždy (pokud consent detekován) |
| Source insight | source-specific parser | Vždy (per-vendor logika) |
| E-commerce summary | `ecommerce-formatter.ts` | Jen pro e-commerce pushy |
| Container info | Extrakce z `gtm.js` push | Jen pro GTM |

**Anchor:** Nový component `src/panel/datalayer/components/intelligence-strip.ts`
(nový soubor). Renderuje se v `push-detail.ts:selectDlPush:105-143` nad taby.

---

## Detail: Overview Tab (konsolidovaný)

Spojuje současné Push Data + Diff do jednoho tabu s toggle.

### Struktura
```
OVERVIEW TAB
├── [☑ Show changes vs previous state]   ← Diff toggle (default OFF)
│
├── ▼ EVENT                    ← categorizováno (existuje)
│   event: purchase
│   transaction_id: 8843       ● changed    ← diff badge, pokud toggle ON
│
├── ▼ USER
│   user_id: usr_123
│
├── ▼ E-COMMERCE  💰           ← e-commerce tabulka (existuje)
│   currency: EUR
│   value: 128.00
│   ┌─────────────────────────────┐
│   │ ID    Name      Qty  Price  │
│   │ SKU1  T-Shirt   2    €49.00 │
│   └─────────────────────────────┘
│
├── ▼ CONSENT  🛡️             ← NOVÁ kategorie
│   ad_storage:         granted
│   analytics_storage:  granted
│   ad_user_data:       denied    ← zvýrazněno
│   ad_personalization: denied    ← zvýrazněno
│   source: Cookiebot (CMP)       ← detekováno z cmp-detection.ts
│
└── ▼ OTHER
    page_title: Checkout
```

### Diff toggle chování

- **OFF (default):** Zobrazí `push.data` (co tento push poslal)
- **ON:** Zobrazí `deepDiff(prevCumulative, currCumulative)` (co se reálně změnilo
  v cumulative state). Klíče, které se změnily, dostanou `● changed` badge.

Tohle řeší REDUNDANCE-1 (Diff vs Current State). Diff už není samostatný tab — je
to **kontext** push dat. Junior vidí syrová data, senior může zapnout diff pro
debugging přepisujících pushů.

**Anchors:**
- `push-detail.ts:renderPushDataTab:407-480` — rozšířit o toggle
- `push-detail.ts:renderDiffTab:639-653` — sloučit do Overview jako toggle logika
- `push-detail.ts:categorizeData:482-510` — přidat CONSENT kategorii

---

## Detail: Network Tab (zjednodušený Correlation)

Přejmenovat "Correlation" → "Network" (jasnější). Obsah stejný, ale:

1. **Přidat confidence badge** per-request (sjednotit s reverse korelací)
2. **Smart filter:** Pokud `request.provider` matches `push._eventName` sémanticky,
   zvýšit confidence i při větším delay

### Confidence sjednocení

Současný stav (NEJASNOST-1):
- Forward (`correlation.ts`): zobrazí delay, confidence je jen v legendě
- Reverse (`reverse-correlation.ts:63`): `delay < 200 ? high : < 1000 ? medium : low`

Návrh: Forward korelace taky zobrazí per-item confidence dot (🟢🟡🴜) se stejnou
škálou. Implementovat `getConfidence(delayMs)` helper, sdílený oběma směry.

**Anchors:**
- `correlation.ts:50-125` (`renderCorrelation`) — přidat confidence dot per item
- `reverse-correlation.ts:63` — extrahovat `getConfidence()` do shared helperu

---

## Detail: Live Tab (spojený s Current State)

Spojit Live inspector + Current State do jednoho tabu.

### Struktura
```
LIVE TAB
├── Watch bar (existuje — watch paths s toasty)
│
├── [Current State] [Live Monitor]   ← sub-toggle
│
├── (Current State mode):
│   Cumulative state after push #5 (47 keys)
│   [filter keys...]
│   ad_storage:         granted
│   analytics_storage:  granted
│   ... (sorted, searchable)
│
└── (Live Monitor mode):
    Reactive tree s change highlighting (existuje)
    + watch paths (existuje)
```

**Default:** Live Monitor (reaktivní). Toggle na Current State = snapshot v čase
tohoto pushu.

Tohle řeší REDUNDANCE-2 (5→3 taby) a REDUNDANCE-1 (Current State vs Live překryv).

**Anchors:**
- `push-detail.ts:renderCurrentStateTab:657-715` — přesunout do Live jako sub-view
- `push-detail.ts:renderLiveTab:833-838` — rozšířit o toggle

---

## Differentiátor 1: Consent Intelligence

### Co už máme (infrastructure)
- `src/shared/cmp-detection.ts` — `GET_CONSENT_DATA_SCRIPT` extrahuje consent
  snapshot z inspected page přes `chrome.devtools.inspectedWindow.eval()`
- `src/types/consent.ts` — `ConsentSnapshot` typ (`ad_storage`, `analytics_storage`,
  `ad_user_data`, `ad_personalization`)
- `docs/consent-modes.md` — vendor-by-vendor consent encoding (GA4 `gcs`/`gcd`,
  Meta `cdl`/`cf`, Clarity event 47, TikTok gap)

### Co chybí (propojení do DataLayer)

**Fáze 1: Consent badge na push row + intelligence strip**
- Při každém pushu zachytit consent snapshot (buď poll CMP, nebo číst z dataLayeru
  pokud tam consent signály jsou)
- Mapovat na traffic-light: 🟢 (all granted) / 🟡 (partial) / 🔴 (violation)
- Zobrazit v intelligence stripu + CONSENT kategorie v Overview

**Fáze 2: Consent violation detection**
- Pravidlo: Pokud push obsahuje konverzní/e-commerce event (`purchase`,
  `begin_checkout`, `view_item`, `sign_up`, `login`) a `analytics_storage` =
  `denied` → 🔴 violation badge
- Pokud push obsahuje ads-related event a `ad_storage` = `denied` → 🔴 violation
- Logika v novém `src/panel/datalayer/utils/consent-analyzer.ts`

**Fáze 3: Consent timeline (nice-to-have)**
- V Live tabu přidat "Consent changes" pohled — kdy se consent změnil během session

### Consent snapshot strategie

**Problém:** CMP detekce (`cmp-detection.ts`) je **pull-based** — volá se na
vyžádání. DataLayer push přijde asynchronně. Jak zjistíme consent stav **v momentě
pushu**?

**3 přístupy:**

| Přístup | Jak | Pro/Kontra |
|---|---|---|
| **A: Poll při pushu** | Při každém pushu zavolat `GET_CONSENT_DATA_SCRIPT` | ✅ Přesné. ❌ Výkonnostně drahé (eval na každý push) |
| **B: Consent push detekce** | Detekovat consent signály v dataLayeru (`ad_storage`, `analytics_storage`, `consent` objekt) | ✅ Rychlé. ❌ Ne každý web to tam má |
| **C: Hybrid** | Poll jednou za N sekund + detekovat consent pushy pro okamžitou aktualizaci | ✅ Nejlepší balance. ⚠️ Mírná nepřesnost |

**Doporučení:** Hybrid (C). Poll každých 5s pro baseline + event-driven update při
consent pushu. Uložit jako `Map<pushId, ConsentSnapshot>`.

---

## Differentiátor 2: GA4 Schema Validace

### Současný stav
`validator.ts:17-75` má 5 preset pravidel. Všechny generické.

### Cíl: Kompletní GA4 e-commerce schema (30+ pravidel)

Zdroj: `docs/ecommerce-tracking.md` (máme v repu) + GA4 official spec.

**Struktura pravidel:**

```
EVENT-LEVEL (scope: eventName)
├── purchase: requires ecommerce.transaction_id, ecommerce.value, ecommerce.currency, ecommerce.items[]
├── view_item: requires ecommerce.currency, ecommerce.value, ecommerce.items[]
├── add_to_cart: requires ecommerce.currency, ecommerce.value, ecommerce.items[]
├── begin_checkout: requires ecommerce.currency, ecommerce.value, ecommerce.items[]
├── refund: requires ecommerce.transaction_id
├── view_item_list: requires ecommerce.items[]
└── ... (12 GA4 recommended events)

ITEM-LEVEL (scope: ecommerceType, key: ecommerce.items[])
├── items[].item_id OR items[].item_name required (alespoň jedno)
├── items[].price: number
├── items[].quantity: number
└── items[].affiliation: string (optional)

VALUE-LEVEL (cross-event)
├── ecommerce.currency: ISO 4217 (3 uppercase letters)
├── ecommerce.value: number > 0
├── ecommerce.transaction_id: non-empty string
└── ecommerce.value ≈ sum(items[].price * items[].quantity) (warning, ne error)
```

### UI: Validation Summary panel

V intelligence stripu:
```
✅ Valid GA4 purchase     (0 errors, 1 warning)
⚠️ value mismatch:       128.00 ≠ sum(items) 126.00
```

Nebo:
```
❌ 3 validation errors
   • Missing ecommerce.transaction_id
   • ecommerce.items[] is empty
   • currency "eur" is not ISO 4217 (expected "EUR")
```

**Rozkliknutí:** Klik na validation status → scroll k problematickým polím v
Overview (červené zvýraznění).

**Anchors:**
- `validator.ts:17-75` (`PRESET_RULES`) — rozšířit na 30+ pravidel
- `validator.ts:181-225` (`runCheck`) — přidat `regex_match` a `sum_check` typy
- `types/datalayer.ts:87` (`ValidationCheckType`) — přidat nové typy

---

## Differentiátor 3: Source-Specific Insights

### Koncept
Stejný push z GTM a Segment vypadá jinak. TagDragon ví o vendor specifikách a
zobrazí je v intelligence stripu.

### Per-source insight logika

| Source | Insight | Zdroj dat |
|---|---|---|
| **GTM** | Container ID (`GTM-XXXXXXX`), version | `gtm.js` push: `gtm.start` |
| **Segment** | Destinations (`integrations` field) | `push.data.integrations` |
| **Tealium** | Tag load order, UDO source | `utag.data` + `utag.db` |
| **Adobe** | `@type` schema, event type | `push.data['@type']` |
| **W3C** | Page vs user vs transaction scope | `digitalData.page` / `.user` |

### Příklad UI

**Segment push:**
```
💡  ✅ Valid  ·  🟢 Consent  ·  📤 Destinations: Amplitude, Mixpanel (2 of 8)
     🏷️ Segment  ·  Order Completed  ·  3 properties
```

**GTM push:**
```
💡  ✅ Valid  ·  🟢 Consent  ·  🏷️ GTM-ABC1234 v:342
     purchase  ·  3 items · EUR 128.00  ·  tx: #8843
```

**Implementace:** Nový `src/panel/datalayer/utils/source-insights.ts` s funkcí
`getSourceInsight(push): { label: string; detail?: string }`.

---

## Konsolidace tabů: 5 → 3

### Mapování

| Současný tab | Nové umístění | Jak |
|---|---|---|
| **Push Data** | **Overview** tab | Hlavní obsah |
| **Diff** | **Overview** tab | Toggle "Show changes vs previous" |
| **Current State** | **Live** tab | Sub-view "Current State" |
| **Correlation** | **Network** tab | Přejmenovat + confidence badges |
| **Live** | **Live** tab | Hlavní obsah (Live Monitor) |

### HTML změny

`public/panel.html:705-710` — redukovat z 5 na 3 taby:

```html
<!-- PŘED -->
<div id="dl-detail-tabs" role="tablist">
  <button class="dl-dtab active" data-tab="push-data">Push Data</button>
  <button class="dl-dtab" data-tab="diff">Diff</button>
  <button class="dl-dtab" data-tab="current-state">Current State</button>
  <button class="dl-dtab" data-tab="correlation">Correlation</button>
  <button class="dl-dtab" data-tab="live">Live</button>
</div>

<!-- PO -->
<div id="dl-detail-tabs" role="tablist">
  <button class="dl-dtab active" data-tab="overview">Overview</button>
  <button class="dl-dtab" data-tab="network">Network</button>
  <button class="dl-dtab" data-tab="live">Live</button>
</div>
```

---

## Empty State Redesign (Onboarding)

Současný empty state má 3 feature karty (Monitor/Inspect/Validate). Jsou hezké,
ale neříkají juniorovi **co dataLayer je**.

### Navrhovaný empty state

```
┌─────────────────────────────────────────────────────────┐
│                                                         │
│                    📊 TagDragon                         │
│              DataLayer Inspector                         │
│                                                         │
│  ┌──────────────────────────────────────────────────┐   │
│  │ Co je dataLayer?                              ▼  │   │
│  │                                                    │   │
│  │ DataLayer je "přepážka" mezi tvým webem a         │   │
│  │ tracking nástroji (GA4, Meta, ...). Když se       │   │
│  │ něco stane (nákup, registrace), web pošle data    │   │
│  │ do dataLayeru a tag manager je odtud distribuuje. │   │
│  │                                                    │   │
│  │ TagDragon ti ukáže, jaká data se posílají,        │   │
│  │ jestli jsou správná, a jaké requesty spustily.    │   │
│  └──────────────────────────────────────────────────┘   │
│                                                         │
│  Detekované zdroje:                                     │
│  ○ GTM  ○ Tealium  ○ Adobe  ○ Segment  (none yet)       │
│                                                         │
│  💡 Tipy:                                               │
│  • Otevři web s GTM a TagDragon ukáže pushy             │
│  • Nevidíš nic? Možná web nemá GTM — zkus GA4 Checker   │
│  • Přepni do Network tab — vidíš tam síťové requesty    │
│                                                         │
│  [↺ Re-inject scripts]                                  │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

**Klíčové:** "Co je dataLayer?" collapsible sekce. Junior to rozklikne a pochopí.
Senior to ignoruje.

**Anchors:**
- `public/panel.html:639-682` (`#dl-empty-state`) — restrukturalizovat
- `datalayer-controller.ts:543-553` (`receiveDataLayerSources`) — empty hint logika

---

## Phased Implementation Plan

> **Poznámka:** Toto je návrh fází. Detailní implementation plan (PLAN-YYYY-MM-DD.md)
> se vytvoří po potvrzení tohoto specu.

### Phase 1: Foundation (consent + validace propojení)
**Cíl:** Propojit existující infrastructure (CMP detekce, validator) do DataLayer UI.

- Consent snapshot při pushu (hybrid strategie — poll + event-driven)
- Consent badge na push row (🟢🟡🔴)
- CONSENT kategorie v Overview tabu
- GA4 schema pravidla (rozšířit PRESET_RULES na 15-20)
- Validation status v intelligence stripu

**Effort:** Střední. Většina infrastructure existuje.

### Phase 2: UX konsolidace (5→3 taby)
**Cíl:** Snížit kognitivní zátěž.

- Intelligence strip component (nový)
- Overview tab (Push Data + Diff toggle)
- Network tab (Correlation + confidence badges)
- Live tab (Live + Current State sub-toggle)
- HTML změny v panel.html

**Effort:** Střední. Refaktoring existujícího kódu.

### Phase 3: Depth differentiátory
**Cíl:** Posílit defensible útočiště.

- Consent violation detection (🔴 flagging)
- Source-specific insights (Segment destinations, GTM container, Tealium UDO)
- GA4 schema rozšíření na 30+ pravidel
- Container ID extrakce z gtm.js push

**Effort:** Střední-vysoká. Nová logika.

### Phase 4: Onboarding & polish
**Cíl:** Junior retention.

- Empty state redesign ("Co je dataLayer?")
- Diff badge tooltip (top 3 změny)
- Forward/reverse confidence sjednocení
- Korelace accuracy (smart filter, window tuning)

**Effort:** Nízká-střední.

---

## Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Consent snapshot nepřesný (poll delay) | Střední | Střední | Hybrid strategie + "as of" timestamp v UI |
| GA4 pravidla moc striktní (false positives) | Vysoká | Vysoký | Warning vs error rozlišení; whitelist běžných variant |
| 3 taby moc omezí power usery | Střední | Střední | Toggle/advanced mode; Live tab zůstává plný |
| Source insights vendor-specific maintenance | Střední | Nízký | Začít s GTM + Segment (nejčastější), expandovat postupně |
| Big rebuild = regression risk | Vysoká | Vysoký | Fázové dodání; každá fáze samostatně testovatelná |

---

## Open Questions

1. **Consent snapshot strategie:** Hybrid (poll + event-driven) vs čistě event-driven?
   Záleží na výkonnostních testech.

2. **GA4 pravidla — error vs warning?** Např. chybějící `item_brand` — error nebo
   warning? Doporučuji warning (GA4 spec říká "recommended", ne "required").

3. **Když web nemá CMP vůbec** — zobrazit "No CMP detected" nebo mlčet?
   Doporučuji: v intelligence stripu " Consent: not configured" (šedá), ne alert.

4. **AI insights (EventWatcher má)?** Mimo scope tohoto specu, ale stojí za
   zvážení jako budoucí fáze. BYOK model, PII redaction.

5. **Telemetrie:** Bez ní hádáme, zda konsolidace 5→3 tabů pomůže. Před/phased
   rollout s feedback kanálem?

---

## Handoff

Tento spec je **exploration document**. Po potvrzení směru se vytvoří detailní
implementation plan (`docs/specs/datalayer-redesign/PLAN-YYYY-MM-DD.md`) pro
code-implementer, s konkrétními fázemi, acceptance criteria a anchors.
