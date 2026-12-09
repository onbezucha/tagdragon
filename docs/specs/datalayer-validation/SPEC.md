# Spec: DataLayer Tab — Health Check & Competitive Benchmark

## Problem Statement

TagDragon's DataLayer tab is the most feature-rich part of the extension (≈3 500
řádků kódu napříč 13 soubory). Funkcionalita se vyvíjela inkrementálně a existuje
obava, že **(a)** některé funkce nedodávají hodnotu nebo mate uživatele, **(b)**
kritické informace chybí, **(c)** konkurence (zejména GTM Preview Mode a
**EventWatcher**) umí věci, které uživatelé očekávají a my nemáme.

Tento dokument inventarizuje současný stav, porovnává ho s konkurencí
feature-po-feature a identifikuje **gaps**, **redundance** a **příležitosti**.
Cílem je dat majiteli rozhodovací rámec pro prioritizaci dalších kroků.

## Target Users / Stakeholders

| Persona | Hlavní job-to-be-done v DataLayer tabu |
|---|---|
| **Junior/mid marketer** (nastavuje GTM, neumí hluboce JS) | "Ověřit, že se můj event poslal, a pochopit, co obsahuje" |
| **Senior analytics engineer** (implementuje dataLayer, ladí e-commerce) | "Ladit kompletní measurement pipeline — od pushu přes network po korelaci" |
| **QA / auditorská role** (ověřuje tag governance) | "Validovat strukturu a kompletnost dat před releasem" |

> **Poznámka:** TagDragon cílí na obě hlavní persony. To vytváří napětí — junior
> potřebuje jednoduchost a nápovědu, senior hloubku a přesnost. Toto napětí je
> klíčem k hodnocení každé funkce níže.

## Success Metrics & KPIs

Následující metriky jsou hypotetické (nemáme telemetrii), ale definují směr:

- **Time-to-first-insight** — jak rychle uživatel najde relevantní push a pochopí ho.
- **Korektnost korelace** — % případů, kde push↔network korelace ukáže správnou dvojici.
- **Onboarding friction** — % nových uživatelů, kteří otevřou tab a ví, co dělat.
- **Feature utilization** — kolik z 5 sub-tabů průměrný uživatel reálně použije.

---

## Současný inventář (co existuje)

### A. Push List (levý panel)

| Funkce | Soubor:Symbol | Hodnocení |
|---|---|---|
| Řádek: `#index`, barevný source badge, event name, key count + nested count, timestamp, preview | `push-list.ts:createDlPushRow` | ✅ Dense, informativní |
| E-commerce badge (PURCHASE/CHECKOUT atd.) | `push-list.ts:158-163` | ✅ Skvělý quick-scan |
| Replay badge (↺) | `push-list.ts:166-175` | ✅ Užitečný pro SPA |
| Validation error dot + count | `push-list.ts:178-182` | ✅ Vizuální alert |
| Correlation count badge (`3 →`) | `push-list.ts:185-193` | ⚠️ Matoucí bez kontextu (viz §D) |
| Diff count badge (`±5`) | `push-list.ts:196-203` | ⚠️ Význam nejistý pro uživatele |
| Navigation dividers (SPA page breaks) | `push-list.ts:renderDlNavMarker`, `datalayer-controller.ts:692-746` | ✅ Klíčové pro SPA |
| Grouping by source | `push-list.ts:renderGroupedPushList` | ✅ Volitelné, OK |
| Sort (time/keycount/source) | `state.ts:574-611`, `push-list.ts:getSortedDlPushIds` | ✅ Dostatečné |
| Filtr: text s operátory (`event:`, `key:`, `val:`, `-negace`) | `push-list.ts:parseDlTextFilter` | ✅ Pokročilé, ale neobjevené |
| Filtr: source / event name / has key / ecommerce only / hide gtm system | `state.ts:55-73` | ✅ Kompletní |
| Export JSON | `push-list.ts:exportDlJson` | ✅ Standard |

### B. Push Detail — 5 sub-tabů (pravý panel)

| Sub-tab | Soubor:Symbol | Co ukazuje |
|---|---|---|
| **Push Data** | `push-detail.ts:renderPushDataTab` | Kategorizované karty (Event/User/Page/E-Commerce/Other), e-commerce tabulka, inline search, validation highlight, changed badges, copy JSON |
| **Diff** | `push-detail.ts:renderDiffTab` | `deepDiff(prevCumulative, currCumulative)` — added/removed/changed s dot-notation cestami |
| **Current State** | `push-detail.ts:renderCurrentStateTab` | Plný cumulative state po pushi, sorted keys, search filter |
| **Correlation** | `push-detail.ts:renderCorrelationTab` | Network requesty v časovém okně (slider 0.5–10s), confidence barevně, goto Network |
| **Live** | `push-detail.ts:renderLiveTab`, `live-inspector.ts` | Reactive tree aktuálního state, change highlighting, watch paths (max 10) s toasty, autocomplete, expand/collapse all |

### C. Reverse Correlation (v Network tab)

| Funkce | Soubor:Symbol | Hodnocení |
|---|---|---|
| "Triggered by DataLayer" banner | `reverse-correlation.ts:findTriggeringPush`, `:renderTriggeredBy` | ✅ **UNIKÁTNÍ** — konkurence to neumí |
| Confidence (high/medium/low) | `reverse-correlation.ts:63` | ⚠️ Thresholdy se liší od forward korelace (viz §D) |

### D. Validation Engine

| Funkce | Soubor:Symbol | Hodnocení |
|---|---|---|
| Preset rules (5x) | `validator.ts:17-75` | ⚠️ Pouze 5, všechny generické |
| Custom rules (`required_key`, `key_type`, `forbidden_key`, `custom`) | `validator.ts:181-225` | ⚠️ `custom` umí jen undefined check — slabé |
| Scope: eventName / source / ecommerceType | `validator.ts:161-179` | ✅ Flexibilní |
| Persistování v chrome.storage | `validator.ts:112-157` | ✅ |

### E. State Management & Performance

| Funkce | Hodnocení |
|---|---|
| Cumulative state cache (LRU 200) | ✅ Dobře optimalizované |
| Auto-prune (maxDlPushes) | ✅ |
| rAF batching | ✅ |
| Incrementální source/event county | ✅ |

---

## Konkurenční benchmark (deep)

### Nástroje v porovnání

| Nástroj | Typ | Source focus | Network korelace | Cena |
|---|---|---|---|---|
| **GTM Preview Mode (Tag Assistant)** | Google built-in | GTM-only | ❌ (jen tag firing) | Free |
| **Datalayer Checker** (Chrome ext) | 3rd-party | GTM-focused | ❌ | Free |
| **Data Layer Inspector Pro** (MeasureSchool) | 3rd-party | GTM-focused | ❌ | Freemium |
| **Adobe Experience Cloud Debugger** | Adobe built-in | Adobe-first | Částečně (beacony) | Free |
| **Segment Debugger** | Segment built-in | Segment-only | ❌ | Free (pro zákazníky) |
| **Tealium Tools** | Tealium built-in | Tealium-only | Částečně | Free (pro zákazníky) |
| **ObservePoint Audit** | Enterprise platform | Multi | ✅ (tag governance) | $$$ (enterprise) |
| **⚠️ EventWatcher** | 3rd-party DevTools | **Multi (500+ plat.)** | ✅ **unified timeline** | Free |
| **TagDragon** | 3rd-party DevTools | **Multi (GTM/Tealium/Adobe/Segment/W3C)** | ✅ **obousměrná** | Free |

### Feature matice (klíčové capability)

| Capability | GTM Preview | DL Checker | DL Inspector | Adobe Debug | Segment Debug | ObservePoint | **EventWatcher** | **TagDragon** |
|---|---|---|---|---|---|---|---|---|
| Multi-source dataLayer (GTM+Tealium+Adobe+Segment) | ❌ | ❌ | ❌ | ⚠️ Adobe only | ⚠️ Segment only | ✅ | ⚠️ DL source detection | ✅ **🥇** |
| **Unified event stream (network + dataLayer + scripts)** | ❌ | ❌ | ❌ | ❌ | ❌ | ⚠️ | ✅ **🥇** | ❌ (oddělené taby) |
| Push↔Network korelace (forward) | ❌ | ❌ | ❌ | ⚠️ | ❌ | ✅ | ✅ (nativně, unified) | ✅ |
| Network→Push reverse korelace | ❌ | ❌ | ❌ | ❌ | ❌ | ⚠️ | ⚠️ | ✅ **🥇** |
| Tag/Trigger/Variable firing detail | ✅ **🥇** | ❌ | ❌ | ✅ | ❌ | ✅ | ❌ | ❌ |
| Consent mode detekce + **violation flagging** | ⚠️ | ❌ | ❌ | ⚠️ | ❌ | ✅ | ✅ **🥇** | ❌ |
| Cumulative state diff | ❌ | ❌ | ❌ | ❌ | ❌ | ⚠️ | ❌ | ✅ **🥇** |
| Live reactive tree + watch paths | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ **🥇** |
| Custom validation rules | ❌ | ❌ | ⚠️ basic | ❌ | ❌ | ✅ **🥇** | ❌ | ✅ |
| E-commerce formátování (tabulky) | ❌ | ❌ | ⚠️ | ⚠️ | ❌ | ✅ | ✅ | ✅ **🥇** |
| SPA navigation markers | ❌ | ❌ | ❌ | ❌ | ❌ | ⚠️ | ⚠️ | ✅ **🥇** |
| Schema-based validace (GA4 spec) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ **🥇** | ❌ | ❌ |
| Container/version info | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ |
| Replay existing dataLayer | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| **Push origin (stack trace: website vs GTM vs 3rd-party)** | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ **🥇** | ❌ |
| **Script dependency tree** | ❌ | ❌ | ❌ | ❌ | ❌ | ⚠️ | ✅ **🥇** | ❌ |
| **GTM container manipulation (block/swap/preview)** | ⚠️ preview | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ **🥇** | ❌ |
| AI insights (BYOK) | ❌ | ❌ | ❌ | ❌ | ❌ | ⚠️ | ✅ | ❌ |

### ⚠️ Strategické ohrožení: EventWatcher

EventWatcher (`eventwatcher.dev`, od Rune Andersena, Kodaň) je **nejzávažnější
konkurent** — nikoliv GTM Preview Mode. Důvody:

1. **Stejný formát**: Chrome DevTools panel, free, no account, privacy-first.
   TagDragon a EventWatcher hrát ve stejné lize.

2. **Unified event stream** — EventWatcher dává network requests, dataLayer
   pushes a script loads do **jedné timeline**. Korelace je nativní, nepotřebuje
   sub-tab. Tohle je fundamentálně elegantnější model než TagDragon oddělené
   Network a DataLayer taby spojené "correlation" sub-tabem.

3. **500+ platform recognition** vs. TagDragon ~30 providers. Rozdíl v pokrytí
   je dramatický — i když TagDragon hlouběji parsuje ty, co má.

4. **Consent monitoring s violation detection** — nejen ukáže consent state, ale
   aktivně flaguje "event fired without required consent". TagDragon nemá nic.

5. **GTM Hub** — block/swap/preview GTM containers. Game changer pro testing.

6. **Script dependency tree** — vizualizuje load chain (page → GTM → pixel).

7. **Push origin (stack trace)** — ví, jestli push přišel z webu, GTM, nebo
   3rd-party scriptu. TagDragon ví jen vendor source (GTM vs Tealium).

### Shrnutí pozice TagDragon

**TagDragon je jednoznačně nejsilnější v:**
1. **Multi-source dataLayer depth** — sjednocuje GTM + Tealium + Adobe + Segment + W3C
   a pro každý jde hlouběji (cumulative state, diff, live tree)
2. **Obousměrná korelace** — reverse korelace v Network tabu je unikátní
3. **Live inspector + watch paths** — nikdo jiný to nemá
4. **Cumulative state diff** — správná architektura, unikátní debugging value

**TagDragon výrazně za EventWatcher v:**
1. **Unified event stream** — náš korelace sub-tab je workaround za to, co oni
   mají nativně
2. **Consent monitoring + violation detection** — kritické pro 2025 EEA
3. **GTM container manipulation** — block/swap/preview
4. **Script dependency tree** — load chain vizualizace
5. **Push origin (stack trace)** — kdo push vyvolal
6. **Platform coverage** — 500+ vs ~30
7. **AI insights** — AI summaries, session chat

**TagDragon výrazně za ostatní konkurencí v:**
1. **GTM tag/trigger/variable firing** — #1 očekávání (GTM Preview monopol)
2. **Container/version info** — každý debugger to ukáže kromě nás
3. **Schema-based validace** — ObservePoint-level governance chybí

---

## Identifikované problémy (gaps + redundance + nejasnosti)

### GAP-1: Consent Mode detekce chybí (KRITICKÉ — potvrzeno EventWatcherem)

**Stav:** V dataLayeru se často objevují consent signály (`ad_storage`, `analytics_storage`,
`ad_user_data`, `ad_personalization`, `consent` objekt). TagDragon je zachytí jako
běžná data, ale **nic je speciálně nehighlightuje**.

**Proč to bolí:** Consent Mode v2 je dnes pro EEA traffic klíčové. Marketer přijde
do DataLayer tabu a chce rychle vidět "jaký consent stav měl uživatel, když se
poslal purchase". Musí ručně hledat v Push Data → Other.

**Konkurence:** EventWatcher má **Consent Monitoring** — detekuje CMP platformy,
mapuje consent categories a **flaguje violation** (events firing without consent).
ObservePoint má plný consent audit. GTM Preview občas ukáže consent state.
`docs/consent-modes.md` v repu dokumentuje vendor encoding — máme know-how,
nevyužíváme.

**Návrh:** Consent badge na push row + dedicated sekce v Push Data tabu. Fáze 2:
violation detection ("event fired but analytics_storage denied").

---

### GAP-2: GTM Container ID & version (OČEKÁVÁNO — potvrzeno EventWatcherem)

**Stav:** `sourceLabel` se nastavuje, ale kód neextrahuje/nezobrazuje **GTM-XXXXXXX
container ID** ani **container version**. Tyto info jsou v `gtm.start` / `gtm.js`
push nebo v `google_tag_manager` global.

**Proč to bolí:** Uživatel ladí "mám vůbec správný container published?" — musí
jít do GTM interface. GTM Preview, EventWatcher, Adobe Debugger, Segment Debugger
— všichni ukazují container/version.

**Návrh:** Extrahovat z prvního pushu (`gtm.js` event) GTM ID + verzi, zobrazit
v status baru DataLayer tabu.

---

### GAP-3: Schema-based validace proti GA4 spec (VALUE PROP)

**Stav:** Preset rules jsou 5 generických (`preset-purchase-txid` atd.). Nevalidují
**GA4 recommended events schema** kompletně — např. `view_item` by měl mít
`ecommerce.items[]` s `item_id` a `item_name`, `currency` ISO 4217, atd.

**Proč to bolí:** Auditor přijde, chce "je moje measurement validní?" a dostane
jen 5 povrchních checků. ObservePoint za to účtuje tisíce dolarů.

**Konkurence:** ObservePoint = gold standard. GTM Preview = nic. EventWatcher =
nic (nemá validaci vůbec). **My = příležitost být #1 free tool pro GA4 schema
validaci — jediné místo, kde EventDragon BEATNE EventWatcher.**

**Návrh:** Rozšířit preset rules o kompletní GA4 e-commerce schema validaci (30+
pravidel z `docs/ecommerce-tracking.md`). Rep už má referenci.

---

### GAP-4: GTM Tag/Trigger firing (NEJVĚTŠÍ gap vs. GTM Preview)

**Stav:** TagDragon ví o **pushu**, ale ne o tom, **jaké GTM tagy se kvůli němu
spustily**, jaké triggery matchly, jaké variables se resolvovaly.

**Proč to bolí:** Tohle je **#1 reason proč lidé otevírají GTM Preview**. Bez toho
je TagDragon "pouze" dataLayer inspector, ne GTM debugger.

**Realita:** GTM internal data (`google_tag_manager.dataLayer.gtmDom`, tag registry)
jsou částečně přístupné, ale nestabilní a vendor-specific. Není to 1:1 parity
dosažitelné bez hluboké integrace.

**Konkurence:** GTM Preview = monopol. EventWatcher = **GTM Hub** (block/swap/preview
containers, ale ne tag firing detail). ObservePoint částečně přes DOM instrumentation.

**Návrh:** Vyhodnotit proveditelnost čtení `google_tag_manager` API pro tag
registry. Pokud ano — game changer. Pokud ne — jasné scope vymezení v messagingu.

---

### GAP-5: Unified event stream (STRATEGICKÉ — EventWatcher领先)

**Stav:** TagDragon má **oddělené** Network tab a DataLayer tab. Spojení dělá
"Correlation" sub-tab v detailu pushu.

**Proč to bolí:** EventWatcher dává network + dataLayer + scripts do **jedné
timeline**. Korelace je nativní. Uživatel EventWatcheru vidí "purchase push →
GA4 request → Meta pixel" v jednom pohledu bez klikání. TagDragon uživatel musí:
otevřít DataLayer → vybrat push → Correlation tab → vidět requesty → nebo přepnout
Network tab → vybrat request → "Triggered by" banner.

**Naše výhoda:** TagDragon hlouběji — cumulative state, diff, live inspector.
EventWatcher nemá tyto advanced features.

**Návrh:** Nezrušit oddělení (poskytuje hloubku). Ale přidat **"Unified View"
toggle** v DataLayer tabu, který intercalates push rows s correlated network
requests v jedné timeline. Udrží hloubku, přidá rychlost.

---

### GAP-6: Push origin — stack trace detection (NOVÉ — od EventWatcheru)

**Stav:** TagDragon ví, že push přišel z "GTM" nebo "Tealium" (vendor source).
Neví, **kdo push vyvolal** — web code, GTM tag, nebo 3rd-party script.

**Proč to bolí:** Senior analytics engineer ladí "proč se tento push poslal 2x?"
Stack trace by ukázal, že jeden přišel z webu a druhý z pixelu. EventWatcher to umí
přes automatic stack trace analysis.

**Konkurence:** EventWatcher = ✅ jediný. EventWatcher to uvádí jako headline feature.

**Návrh:** Prozkoumat, zda lze zachytit `Error().stack` v okamžiku push hooku
(v content script injection). Pokud ano — zobrazit origin badge ("🌐 web" vs "🏷️ GTM"
vs "📦 3rd-party: facebook.net").

---

### GAP-7: Consent violation detection (NOVÉ — od EventWatcheru)

**Stav:** Souvisí s GAP-1, ale jde dál. Nejen zobrazit consent state, ale aktivně
**flagovat**: "Tento purchase event se spustil, ale `analytics_storage` byl denied".
EventWatcher to uvádí jako killer screenshot feature.

**Návrh:** Po implementaci GAP-1 (consent badge) přidat violation logic: pokud
push obsahuje e-commerce/konverzní event a consent state = denied → červený
warning badge. High value pro GDPR compliance audity.

---

### GAP-8: GTM container manipulation (NOVÉ — od EventWatcheru)

**Stav:** EventWatcher "GTM Hub" — block, swap, nebo preview GTM containers na
jakémkoliv webu. Testuj tag changes v produkci bez publish. TagDragon = nic.

**Proč to bolí:** Tohle je testing workflow, který dnes dělá každý GTM power user
ručně přes cookie manipulation nebo request blocking. EventWatcher to automatizuje.

**Návrh:** Scope evaluation. Block je triviální (content script block `gtm.js`).
Swap je middle. Preview je hard (GTM preview mode injection). Začít s block.

---

### REDUNDANCE-1: Diff tab vs Current State tab (překryv)

**Stav:**
- **Diff tab** = `deepDiff(prevCumulative, currCumulative)` — co se změnilo tímto pushem
- **Current State tab** = `currCumulative` — plný stav po pushi

**Problém:** Pro **většinu pushů** platí, že Diff = `push.data` (nové klíče
přidány). Diff je smysluplný jen pro **přepisující pushy** (`dataLayer.push({page_url: '...'})`
přepíše předchozí `page_url`). Junior to nechápe — "proč Diff ukazuje něco jiného
než push data?".

**Návrh buď:**
- (a) Sjednotit Diff do Push Data tabu jako toggle ("zobraz změny vs. předchozí stav")
- (b) Nebo Diff tab zachovat, ale přidat jasný tooltip: "Tento push přepsal N existujících klíčů"

---

### REDUNDANCE-2: 5 sub-tabů je pro juniora moc (kognitivní zátěž)

**Stav:** Push Data, Diff, Current State, Correlation, Live.

**Problém:** Junior otevře detail a vidí 5 tabů bez jasného vodítka "kde začít".
Senior používá 2–3, zbytek ignoruje.

**Návrh:** Konsolidovat na **3 primární taby**:
1. **Overview** (= Push Data + merged Diff jako toggle)
2. **Network** (= Correlation)
3. **Live** (= Live inspector)

Current State by šel do Live tabu (je to v podstatě stejný cumulative view, jen
bez reactivity).

---

### NEJASNOST-1: Correlation confidence — thresholdy nejsou konzistentní

**Stav:**
- **Forward** (push→request), `correlation.ts:36`: okno `[−lookback, +window]`, confidence **barevně v legendě** (`<200ms high`, `200-1000 medium`, `>1000 low`) — ale confidence se **nepočítá**, jen se zobrazí delay.
- **Reverse** (request→push), `reverse-correlation.ts:63`: confidence = `delay < 200 ? 'high' : delay < 1000 ? 'medium' : 'low'`.

**Problém:** Forward korelace **nezobrazí confidence label**, jen barvu podle legendy.
Reverse ano. Uživatel vidí "3 correlated requests" v seznamu, ale neví, jaká je
confidence jednotlivých položek bez ručního luštění delay hodnot.

**Návrh:** Forward korelace by měla zobrazit per-request confidence badge
(stejně jako reverse) — sjednotit UX.

---

### NEJASNOST-2: Korelace accuracy pro batched/scheduled requesty

**Stav:** Default window 2000ms, lookback 500ms.

**Problém:** Některé requesty přicházejí **zpožděně** kvůli:
- **GA4 batch scheduler** — může poslat event 1–5s po pushu
- **Consent Mode pings** — asynchronní
- **Pixel fire debounce** (Meta CAPI)

Risk: false negatives (push spustil request, ale je mimo okno) i false positives
(náhodný request v okně nesouvisí s pushem).

**Návrh:**
- (a) Zvýšit default window na 3000–5000ms pro real-world accuracy
- (b) Přidat **smart filter**: pokud request.provider odpovídá push._eventName sémantice (např. purchase push → GA4/collect request s `en=purchase`), zvýšit confidence i při větším delay
- (c) Umožnit per-provider window override

---

### NEJASNOST-3: Push row badge `±5` (diff count) bez kontextu

**Stav:** `push-list.ts:196-203` — badge `±N` = počet změněných paths z předchozího
cumulative state.

**Problém:** Pro juniora záhadný symbol. Pro seniora ok, ale "5 changes" neříká
**co** se změnilo — musí kliknout do Diff tabu.

**Návrh:** Tooltip by měl ukázat top 3 změněné cesty, ne jen count.

---

### NEJASNOST-4: Onboarding — co je dataLayer?

**Stav:** Empty state = "Open a page with GTM, Tealium, Adobe, or Segment...".
Info popover (`DATA_LAYER_SOURCES` v `datalayer-constants.ts`) = dlouhý text.

**Problém:** Junior neví, co dataLayer **je** a proč by ho měl sledovat. Otevře
tab na stránce bez GTM a odejde zmaten.

**Návrh:**
- Onboarding tooltip / first-run tour
- Empty state s odkazem "Co je dataLayer?" → stručné vysvětlení + odkaz do docs
- Detekce "page nemá GTM, ale má GA4 přímo" → nápověda

---

### NEJASNOST-5: Source-specific insight nevyužit

**Stav:** Máme 5 source detekcí, ale kód je **source-agnostic** — stejná UI pro
GTM i Segment.

**Problém:** Každý vendor má specifika, která nevyužíváme:
- **Segment**: `integrations` field = které destinations dostanou data (klíčové pro debugging)
- **Tealium**: `utag.data` + tag load order
- **Adobe**: `@type` schema, ACDL event structure
- **GTM**: `gtm.uniqueEventId`, tag firing order

**Návrh:** Source-specific "insight strip" v Push Data tabu (např. pro Segment
zobrazit "Destinations: All" vs "Destinations: Amplitude, Mixpanel").

---

## Priority matrix (návrh — aktualizováno o EventWatcher intelligence)

| Problém | Impact (junior) | Impact (senior) | Effort | Priorita |
|---|---|---|---|---|
| GAP-1 Consent Mode detekce | 🟡 Střední | 🔴 Vysoký | 🟡 Střední | **P0** |
| GAP-3 GA4 schema validace | 🟢 Nízký | 🔴 Vysoký | 🟡 Střední | **P0** |
| NEJASNOST-4 Onboarding | 🔴 Vysoký | 🟡 Střední | 🟢 Nízký | **P0** |
| GAP-2 Container ID | 🟡 Střední | 🟡 Střední | 🟢 Nízký | **P1** |
| GAP-7 Consent violation detection | 🟡 Střední | 🔴 Vysoký | 🟡 Střední | **P1** (po GAP-1) |
| GAP-5 Unified view toggle | 🔴 Vysoký | 🔴 Vysoký | 🔴 Vysoký | **P1** (strategické) |
| REDUNDANCE-2 Konsolidace na 3 taby | 🔴 Vysoký | 🟡 Střední | 🔴 Vysoký | **P1** |
| NEJASNOST-1 Forward confidence UX | 🟡 Střední | 🟡 Střední | 🟢 Nízký | **P1** |
| GAP-6 Push origin (stack trace) | 🟢 Nízký | 🔴 Vysoký | 🔴 Vysoký | **P2** (research) |
| NEJASNOST-2 Korelace accuracy | 🟡 Střední | 🔴 Vysoký | 🔴 Vysoký | **P2** |
| GAP-4 Tag/Trigger firing | 🟡 Střední | 🔴 Vysoký | 🔴🔴 Velmi vysoký | **P2** (research) |
| GAP-8 GTM container manipulation | 🟡 Střední | 🔴 Vysoký | 🔴🔴 Velmi vysoký | **P3** (scope) |
| REDUNDANCE-1 Diff vs Current State | 🟢 Nízký | 🟡 Střední | 🟡 Střední | **P2** |
| NEJASNOST-5 Source-specific insight | 🟢 Nízký | 🔴 Vysoký | 🔴 Vysoký | **P3** |
| NEJASNOST-3 Diff badge tooltip | 🟢 Nízký | 🟢 Nízký | 🟢 Nízký | **P3** |

---

## Recommendation

### Strategická pozice: TagDragon vs. EventWatcher

**EventWatcher je existenciální hrozba.** Hraje stejnou hru (free DevTools panel,
privacy-first), ale má širší pokrytí (500+ plat.), unified stream, consent
monitoring a GTM control. Pokud TagDragon neposílí svá jedinečná útočiště,
EventWatcher ho vytlačí.

**TagDragon defensible útočiště (kde BEATNE EventWatcher):**
1. **Multi-source dataLayer depth** — cumulative state, diff, live inspector, watch
   paths. EventWatcher má unified stream, ale měl by jít do hloubky.
2. **Reverse korelace** — "Triggered by DataLayer" v Network tabu. EventWatcher to
   nemá explicitně.
3. **GA4 schema validace** — GAP-3. EventWatcher nemá validaci vůbec. Tohle je
   naše šance být #1 free governance tool.
4. **Obousměrná korelace** — i když EventWatcher má unified stream, TagDragon má
   explicit forward + reverse correlation s confidence levels.

### Co TagDragon dělá dobře (NESAHAT)

1. **Multi-source unification** — jediný nástroj sjednocující GTM + Tealium + Adobe
   + Segment + W3C s hloubkou. **Pokud cokoliv, tuto oblast posílit.**

2. **Obousměrná korelace** (`correlation.ts` + `reverse-correlation.ts`) — unikátní
   na trhu. Reverse korelace v Network tabu ("Triggered by DataLayer") je killer
   feature.

3. **Live inspector + watch paths** — power-user feature, kterou nemá ani GTM
   Preview, ani EventWatcher.

4. **Cumulative state diff** — správná architektura (LRU cache, incremental build).

### Top 4 akční kroky (P0)

1. **Consent Mode detekce (GAP-1)** — Nejvyšší business impact v 2025 EEA kontextu.
   EventWatcher to má jako headline feature. Máme know-how v `docs/consent-modes.md`.
   Implementace: consent badge na push row + dedicated kategorie v Push Data tabu.

2. **GA4 schema validace (GAP-3)** — **Jediná oblast, kde TagDragon BEATNE
   EventWatcher.** EventWatcher validaci nemá vůbec. Rozšířit `PRESET_RULES` v
   `validator.ts` o kompletní GA4 e-commerce schema (30+ pravidel). Z
   `docs/ecommerce-tracking.md` čerpat. Tohle je marketingový differentiator.

3. **Onboarding (NEJASNOST-4)** — Nejvyšší impact pro junior retention. Empty state
   redesign + "Co je dataLayer?" vysvětlení + detekce chybějícího GTM.

4. **Consent violation detection (GAP-7)** — Fáze 2 po GAP-1. Flaguje "event fired
   without consent". EventWatcher to má jako killer screenshot. High value pro GDPR
   compliance audity.

### Strategická rozhodnutí k udělání

**GAP-5 (Unified view toggle)** je strategická priorita. EventWatcher nás poráží
na unified timeline. Nezrušit oddělení tabů (poskytuje hloubku), ale přidat toggle
"Unified View" v DataLayer tabu, který intercalates push rows s correlated
requests v jedné timeline. Zachová hloubku, přidá rychlost.

**GAP-4 (Tag/Trigger firing)** — doporučuji **research spike**: zjistit, jestli lze
číst `google_tag_manager` API pro tag registry.

**GAP-6 (Push origin stack trace)** — EventWatcher headline feature. Prozkoumat,
zda lze zachytit `Error().stack` v content script injection hooku.

**GAP-8 (GTM container manipulation)** — scope evaluation. Block je triviální, swap
middle, preview hard. EventWatcher má plnou verzi.

---

## Open Questions

1. **Máme telemetrii o feature utilization?** — potřebné pro data-driven rozhodnutí
   o konsolidaci tabů. Bez toho hádáme.

2. **Cílíme na auditor/QA roli?** — Pokud ano, GAP-3 (schema validace) je P0 a je
   to náš hlavní differentiator vs. EventWatcher.

3. **Je scope TagDragon "dataLayer inspector" nebo "univerzální tracking debugger"?**
   — EventWatcher je univerzální. Pokud se chceme vyhnout head-to-head porážce,
   diferencujme přes hloubku (cumulative state, diff, live, schema validace).

4. **Máme kapacitu na research spike pro GTM tag registry API?** — Určuje, jestli
   GAP-4 je realistický.

5. **Lze zachytit push origin přes stack trace?** — Určuje, jestli GAP-6 je možný.
   EventWatcher to umí, technická proveditost v Chrome extension kontextu je otázka.

6. **Kolik providerů má TagDragon skutečně?** — EventWatcher má 500+. Pokud máme
   ~30, rozdíl je dramatický. Ale máme hlubší parsing.
