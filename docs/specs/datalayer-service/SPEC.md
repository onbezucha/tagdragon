# Spec: DataLayer — od UI tabu ke „killer feature" službě

> **Ambice:** Udělat z DataLayer modulu hlavní důvod, proč si lidi instalují TagDragon
> místo dataslayeru / GTM Preview / EventWatcheru.
>
> **Související:**
> - `docs/specs/datalayer-redesign/SPEC.md` — UI/UX redesign (3 taby, intelligence strip, progress. disclosure)
> - `docs/specs/datalayer-validation/SPEC.md` — health check + benchmark
> - `docs/specs/datalayer-redesign/DECISIONS.md` — konsolidovaná rozhodnutí (Depth Over Breadth strategie)

---

## Problem Statement

TagDragon má dnes **technicky nejsilnější DataLayer implementaci na trhu** — multi-source
interception (GTM, Tealium, Adobe ACDL, Segment, W3C), cumulative state s LRU cache,
obousměrná push↔network korelace s confidence levels, GA4 schema validace, consent
violation detection, live inspector s watch paths. Žádný konkurent tohle má všechno dohromady.

**Problém:** Tato hloubka není uživateli **viditelná ani přístupná** způsobem, který by ho
přesvědčil přejít z dataslayeru. Důvody:

1. **Žádná session persistence** — data zmizí při zavření DevTools. Uživatel nemůže sdílet,
   porovnat, ani se vrátit k minulé session.
2. **Žádný ticket-ready output** — neexistuje report/export, který by analytik mohl poslat
   vývojáři s „tady je rozbitý purchase event".
3. **Dual-persona gap** — junior analytik je zahlcen technical detail; QA lead potřebuje
   strukturovaný health report, ne raw JSON.
4. **E-commerce debug je shallow** — product table ano, ale chybí cross-session porovnání,
   revenue reconciliation, items[] diff.
5. **Consent je detekován, ale není auditable** — violation badge exists, ale chybí
   timeline view a export pro compliance report.

dataslayer má 50 000+ uživatelů s 5★. Pokud TagDragon nevytvoří **srozumitelnou, sdílitelnou,
trvale hodnotnou** službu nad svou technickou hloubkou, zůstane „lepší nástroj, který nikdo
nezná".

---

## Target Users / Stakeholders

| Persona | Jejich „job to be done" | Dnešní frustration |
|---|---|---|
| **Analytics Implementer** | „Naimplementoval jsem purchase event — ověř, že data tečou správně do GA4." | Musí ručně porovnávat dataLayer push s network request. GTM Preview neukazuje korelaci. |
| **QA Lead / auditor** | „Dej mi report zdraví measurement setupu na stagingu před release." | Ruční screenshoty, copy-paste do ticketu. Žádný strukturovaný health report. |
| **Digital marketer** | „Proč se mi nedaří konverze v Meta Ads? Je dataLayer rozbitý?" | Neumí číst JSON. Potřebuje „✅/❌ tvůj purchase event je OK". |
| **Vývojář (external)** | „Analytik mi poslal report — co přesně mám opravit?" | Dostane screenshot. Chce JSON s přesným push data + timestamp + co chybí. |

---

## Success Metrics & KPIs

| Metrika | Současný stav (odhad) | Cíl (6 měsíců) | Jak měříme |
|---|---|---|---|
| **Instalace referral z „DataLayer" keywords** | Neznámý | +300% growth | Chrome Web Store stats + landing page |
| **Weekly active users (WAU) DataLayer tabu** | Neznámý | 60%+ panel users | chrome.storage telemetry (opt-in) |
| **Session export usage** | Neexistuje | 15%+ sessions končí exportem | Feature usage counter |
| **Consent violation detections** | Neznámý | >0 denně = funkční | Telemetry event |
| **Review mentions „better than dataslayer"** | 0 | 10+ | CWS reviews monitoring |
| **Avg session duration** | Neznámý | >3 min (deep usage) | Session timing |

> **Poznámka:** Telemetrie je **opt-in**, privacy-first. Viz „Open Questions".

---

## Konkurenční analýza (hloubkové srovnání)

### dataslayer (50 000+ uživatelů, 5★)
- **Sběr:** GTM, Adobe DTM/Launch, Tealium, TagCommander, W3C digitalData, any global var
- **UI:** Flat chronological list, simple expand/collapse, no categorization
- **Korelace:** ❌ Žádná (nevidí, jaké network requesty push spustil)
- **Validace:** ❌ Žádná
- **Consent:** ❌ Žádná
- **Export:** Blokový copy, žádný strukturovaný report
- **Persistence:** ❌ Ztratí se při reload
- **AI insights:** ❌

**Dataslayer's moat:** Byl první (2015), má GTM community mindshare, 50k nainstalovaných.
TagDragon ho nepřekoná „first mover advantage" — musí překonat **depth a workflow value**.

### GTM Preview Mode (oficiální, vestavěný v GTM)
- **Sběr:** Pouze GTM
- **UI:** Event timeline s tag firing order, variable resolution
- **Korelace:** Tag → network request (limitováno na GTM tags)
- **Validace:** ❌
- **Consent:** Limitováno na Google Consent Mode v2
- **Export:** ❌ (jen screenshoty)
- **AI insights:** ❌

**GTM Preview's moat:** Oficiální, integrovaný, všichni ho znají.
**TagDragon výhoda:** Multi-vendor (nejen GTM), network korelace, validace, consent.

### EventWatcher (Chrome ext, modern competitor)
- **Sběr:** 500+ providers, unified event stream
- **UI:** Modern, single-stream, AI-powered insights
- **Korelac:** Plošná (všechny events v jednom toku)
- **Validace:** ❌
- **Consent:** Consent detekce (headline feature)
- **AI insights:** ✅ BYOK (Claude/GPT/Gemini)
- **Export:** Anno (auto-save sessions)

**EventWatcher's moat:** Šíře (500+ providers), AI insights, modern UX, session persistence.
**TagDragon výhoda:** Hloubka (cumulative state, diff, obousměrná korelace, GA4 validace).

### ObservePoint (enterprise, $$$)
- **Sběr:** Crawl-based (ne real-time), 1000s of pages
- **UI:** Enterprise dashboard, compliance reports
- **Validace:** ✅ Custom rules, scheduled audits
- **Consent:** ✅ Compliance reporting
- **Export:** ✅ Audit reports, PDF, CSV
- **AI insights:** ❌

**ObservePoint's moat:** Enterprise features (crawl, scheduled audits, team workflows).
**TagDragon výhoda:** Real-time, free, developer-friendly, in-DevTools (nemusíš opustit browser).

### Segment Debugger (vendor-specific)
- **Sběr:** Pouze Segment
- **UI:** Source-specific, integrations routing
- **Korelace:** Integrations destinations
- **Export:** ❌
- **AI insights:** ❌

---

### Defensible útočiště (TagDragon's winning zone)

| Capability | dataslayer | GTM Preview | EventWatcher | ObservePoint | **TagDragon (cíl)** |
|---|---|---|---|---|---|
| Multi-source DL depth (cumulative/diff/live) | ❌ | ❌ | ❌ | ⚠️ | ✅ **🥇** |
| Obousměrná push↔network korelace | ❌ | ⚠️ | ⚠️ | ✅ | ✅ **🥇** |
| GA4 schema validace | ❌ | ❌ | ❌ | ✅ ($$$) | ✅ **🥇 (free)** |
| Consent violation detection | ❌ | ⚠️ | ✅ | ✅ | ✅ **(již máme)** |
| Session persistence + export | ❌ | ❌ | ✅ | ✅ ($$$) | ✅ **(nové — klíčové)** |
| Ticket-ready reporting | ❌ | ❌ | ⚠️ | ✅ ($$$) | ✅ **(nové — killer)** |
| E-commerce reconciliation | ❌ | ❌ | ❌ | ✅ ($$$) | ✅ **(nové)** |
| Dual persona (Dev/QA modes) | ❌ | ❌ | ⚠️ | ⚠️ | ✅ **(nové)** |
| Source-specific insights | ❌ | ⚠️ | ❌ | ❌ | ✅ **(již máme)** |

**Strategický závěr:** TagDragon vyhrává v **hloubce + workflow**. Prohrává v **šířce** (EventWatcher)
a **enterprise features** (ObservePoint). Cesta: **posílit hloubku do workflow value** — udělat
z DataLayer inspector **inspectable, persistable, shareable, reportable službu**.

---

## Approaches Explored

### Approach A: „Developer Power Tool" — hloubka pro implementers

**Popis:** Posílit stávající UI pro power usery. Přidat: diff timeline (vizualizace
cumulative state v čase), multi-session comparison, advanced filter query language
(jako jq pro dataLayer), keyboard-first navigation, raw JSON export s schema annotations.

**Business:**
- **Pros:** Posiluje stávající differentiator (hloubka). nízké riziko — rozšiřujeme co funguje.
- **Cons:** Adresuje jen power usery. Junior marketer zůstane vyřazen. Neřeší sharing/reporting.

**Technical:**
- **Stack:** Žádná nová technologie — TypeScript + DOM manipulation (jako dnes).
- **Complexity:** Střední — diff timeline vyžaduje virtualizovaný list (performance).
- **Timeline:** 4-6 týdnů.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 4/5 | 3/5 | 4/5 | 3/5 |

---

### Approach B: „QA & Reporting Hub" — ticket-ready output pro týmy

**Popis:** Přidat **Session** koncept: uložit session (pushes + correlated requests +
consent timeline + validation results), exportovat jako **strukturovaný report**
(JSON, Markdown, CSV), sdílet s týmem, importovat zpět pro comparison. Dual UI mode:
Developer (raw, technical) + QA (health summary, traffic-light, checklist).

**Business:**
- **Pros:** Řeší #1 pain (analýt → vývojář komunikace). Ticket-ready output = virální smyčka
  (každý report = TagDragon exposure). QA tým feature = enterprise upsell potenciál.
- **Cons:** Session persistence vyžaduje IndexedDB (nová infra). Markdown report rendering
  = nová competency. Risk scope creep.

**Technical:**
- **Stack:** IndexedDB (session storage), Markdown renderer, structured export pipeline.
- **Complexity:** Vysoká — nová persistenční vrstva, report builder, dual-mode UI.
- **Timeline:** 8-12 týdnů.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 3/5 | 5/5 | 3/5 | 5/5 |

---

### Approach C: „Intelligence Platform" — AI-powered insights + proactive detection

**Popis:** AI insights (BYOK — Claude/GPT/Gemini): „vysvětlit mi tento push plain English",
„našel jsem anomálii ve tvém purchase flow". Proactive detection: background monitoring
consent changes, e-commerce revenue drop alerts, schema drift detection. Smart recommendations:
„tento push by měl obsahovat item_brand (recommended GA4 param)".

**Business:**
- **Pros:** EventWatcher parity (AI insights). Differentiation (proactive detection nikdo nemá).
  High perceived value = premium pricing potenciál.
- **Cons:** BYOK = user musí dodat API key (friction). AI hallucination risk. Proactive monitoring
  = privacy obavy. High complexity = dlouhý time-to-market.

**Technical:**
- **Stack:** LLM API integration (BYOK), background service worker monitoring, pattern matching.
- **Complexity:** Vysoká — API integration, prompt engineering, error handling, rate limiting.
- **Timeline:** 12-16 týdnů.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 2/5 | 4/5 | 2/5 | 4/5 |

---

## Recommendation

**Hybrid: Approach B (jádro) + Approach A (depth doplněk) + Approach C (phase 4, později).**

**Odůvodnění:**

1. **Approach B je „killer feature":** Ticket-ready report = hlavní důvod, proč analytik
   řekne kolegovi „nainstaluj si TagDragon, pošlu ti report". Tuhle virální smyčku nemá
   dataslayer ani GTM Preview. Je to **defensible** — konkurence by musela postavit celou
   persistenční + reporting vrstvu.

2. **Approach A posiluje stávající moat:** Diff timeline a multi-session comparison přirozeně
   navazují na session persistence (B). Bez B nemají A data k porovnávání.

3. **Approach C je „nice-to-have" pro pozdější fázi:** AI insights EventWatcher už má.
   Nejsou naším útočištěm. Ale proactive consent monitoring (část C) je hodnotná a
   má nízkou complexity — vyčlenit jako samostatný mini-milestone v Phase 3.

**Řazení (priorita → čas):**
1. **Session persistence + structured export** (B-core) — virální smyčka
2. **E-commerce reconciliation view** (A/B hybrid) — high-value pro analytiky
3. **Consent timeline + audit export** (B/A) — compliance high-value
4. **Dual persona mode (Dev/QA)** (B-UI) — adoption šířka
5. **AI insights (BYOK)** (C) — parity, ne differentiator

---

## Architektura: „Session" jako první-class koncept

> Detailní implementation plan se vytvoří jako `PLAN-YYYY-MM-DD.md` po potvrzení směru.
> Zde je architektonický návrh.

### Nový koncept: DataLayerSession

```typescript
// src/types/session.ts (NOVÝ)

export interface DataLayerSession {
  readonly id: string;                    // UUID
  readonly createdAt: string;             // ISO timestamp
  readonly url: string;                   // Page URL at session start
  readonly title: string;                 // User-editable (default: URL hostname + date)
  readonly sources: DataLayerSource[];    // Detected sources
  readonly entries: DlTimelineEntry[];    // All pushes + nav markers (frozen snapshot)
  readonly consentTimeline: ConsentSnapshot[];  // Consent state changes over time
  readonly validationResults: Map<number, ValidationResult[]>;  // pushId → errors
  readonly correlations: SessionCorrelation[];  // pushId → correlated requestIds
  readonly metadata: {
    totalPushes: number;
    ecommerceEvents: number;
    consentViolations: number;
    validationErrors: number;
    duration: number;                     // ms (first → last push)
  };
  tags: string[];                         // User tags (e.g., "staging", "purchase-bug")
  notes?: string;                         // User notes
}
```

### Persistence: IndexedDB (nová vrstva)

```
src/panel/session/
├── session-store.ts        ← IndexedDB CRUD (save/load/list/delete sessions)
├── session-serializer.ts   ← DataLayerSession ↔ serialized format
├── session-export.ts       ← JSON / Markdown / CSV export pipeline
└── session-import.ts       ← Import + comparison
```

**Proč IndexedDB, ne chrome.storage:**
- `chrome.storage.local` má 10MB limit — jedna session s 500 pushy může být 2-5MB.
- IndexedDB podporuje strukturované dotazy (sessions s tag "purchase-bug", posledních 30 dní).
- Chrome extension context: IndexedDB funguje v DevTools panel page (verified).

### Export pipeline (ticket-ready output)

```typescript
// src/panel/session/session-export.ts

export type ExportFormat = 'json' | 'markdown' | 'csv';

export function exportSession(session: DataLayerSession, format: ExportFormat): void;

// Markdown report structure:
// # TagDragon Session Report — [title]
// **URL:** https://shop.example.com/checkout
// **Date:** 2025-07-28 14:32
// **Sources:** GTM (GTM-ABC1234)
//
// ## Health Summary
// - ✅ 47 pushes captured
// - ❌ 2 validation errors (purchase missing transaction_id)
// - 🔴 1 consent violation (analytics_storage denied on purchase)
// - 💰 1 e-commerce event (€128.00)
//
// ## Issues Found
// ### ❌ Purchase event — missing transaction_id
// **Push #5** at 14:32:01
// - Event: purchase
// - Missing: ecommerce.transaction_id
// - Correlated requests: GA4 collect (2), Meta Pixel (1)
//
// ### 🔴 Consent violation — purchase fired with analytics_storage denied
// **Push #5** at 14:32:01
// - Required: analytics_storage = granted
// - Actual: analytics_storage = denied
// - CMP: Cookiebot
//
// ## Push Timeline
// | # | Event | Source | Time | Validation | Consent |
// |---|---|---|---|---|---|
// | 5 | purchase | GTM | 14:32:01 | ❌ 2 errors | 🔴 violation |
// ...
```

### E-commerce reconciliation view (nový)

```typescript
// src/panel/datalayer/utils/ecommerce-reconciliation.ts (NOVÝ)

export interface EcommerceReconciliation {
  eventName: string;                      // "purchase"
  currency: string;                       // "EUR"
  declaredValue: number | null;           // ecommerce.value
  itemsTotal: number | null;              // sum(items[].price * items[].quantity)
  mismatch: boolean;                      // declaredValue !== itemsTotal
  mismatchAmount: number | null;          // difference
  missingRequiredFields: string[];        // ["transaction_id"]
  itemIssues: ItemIssue[];                // per-item validation
}

// UI: E-commerce tab v detail pane (přidá se k Overview/Network/Live)
// ┌─────────────────────────────────────────────────┐
// │ 💰 E-COMMERCE RECONCILIATION                     │
// │                                                  │
// │ Declared value:    €128.00                       │
// │ Items sum:         €126.00  ⚠️ mismatch (-€2.00) │
// │ Transaction ID:    #8843                         │
// │ Currency:          EUR ✅ ISO 4217               │
// │                                                  │
// │ Items (3):                                       │
// │ ┌──────┬──────────┬─────┬────────┬────────────┐ │
// │ │ ID   │ Name     │ Qty │ Price  │ Issues     │ │
// │ ├──────┼──────────┼─────┼────────┼────────────┤ │
// │ │ SKU1 │ T-Shirt  │ 2   │ €49.00 │ ✅         │ │
// │ │ SKU2 │ Hoodie   │ 1   │ €28.00 │ ⚠️ no brand│ │
// │ └──────┴──────────┴─────┴────────┴────────────┘ │
// └──────────────────────────────────────────────────┘
```

### Consent timeline view (nový)

```typescript
// src/panel/state/consent-timeline.ts — EXTEND (již existuje, přidat UI)

// UI: Consent timeline v Live tabu (sub-view)
// ┌──────────────────────────────────────────────────┐
// │ 🛡️ CONSENT TIMELINE                              │
// │                                                   │
// │ 14:31:00 ┬─ Cookiebot loaded                      │
// │          │  ad_storage: granted                   │
// │          │  analytics_storage: granted            │
// │          │                                        │
// │ 14:31:15 ┼─ User opened preferences               │
// │          │  ad_personalization: denied  ← changed │
// │          │                                        │
// │ 14:32:01 ┼─ 🔴 PURCHASE fired (violation!)        │
// │          │  analytics_storage was denied at 14:30 │
// │          │                                        │
// │ 14:33:00 ┴─ Consent restored                      │
// └──────────────────────────────────────────────────┘
```

### Dual persona mode (nový)

```typescript
// src/panel/datalayer/persona-mode.ts (NOVÝ)

export type PersonaMode = 'developer' | 'qa';

// Developer mode (default for implementers):
// - Raw push data, JSON tree, diff toggle, network correlation detail
// - Keyboard shortcuts, advanced filters
// - Live inspector full power

// QA mode (default for auditors):
// - Health summary dashboard (push count, validation pass/fail, consent violations)
// - Traffic-light push list (green/yellow/red only, no technical detail)
// - Checklist view: "Purchase event: ❌ missing transaction_id"
// - Export button prominent
// - One-click "Generate Report"
```

---

## Phased Implementation Roadmap (3-6 měsíců)

> Každá fáze je samostatně shippable a testovatelná. Detailní PLAN se vytváří před
> implementací každé fáze.

### Phase 1: Session Persistence Foundation (4-5 týdnů)

**Cíl:** Uživatel může uložit aktuální session, načíst ji zpět, exportovat jako JSON.

**Scope:**
- IndexedDB session store (`src/panel/session/session-store.ts`)
- Session serializer (DataLayerState → DataLayerSession snapshot)
- „Save Session" button v toolbaru
- Session list view (modal nebo sidebar)
- JSON export (reuses `src/panel/utils/export.ts:downloadJson`)

**Acceptance criteria:**
- [ ] Uživatel klikne „Save Session" → session se uloží do IndexedDB
- [ ] Session list zobrazí uložené sessions (title, date, push count, health badge)
- [ ] Klik na session → načte data zpět do DataLayer tabu (read-only mode)
- [ ] „Export JSON" → stáhne kompletní session včetně correlated requests + consent timeline
- [ ] Session přežije reload DevTools i restart Chrome

**Dependencies:** Žádné (nová infra).

### Phase 2: Structured Reporting (3-4 týdny)

**Cíl:** Markdown report generation — ticket-ready output pro tým.

**Scope:**
- Markdown renderer (`src/panel/session/report-builder.ts`)
- Health summary computation (aggregate validation + consent + ecommerce stats)
- Issue detection + formatting („Purchase missing transaction_id")
- Export do Markdown (.md) a CSV (items table)
- Report preview modal před stažením

**Acceptance criteria:**
- [ ] „Export Report" → generuje Markdown s health summary, issues found, push timeline tabulkou
- [ ] Report obsahuje: URL, datum, zdroje, health badge, validation errors, consent violations
- [ ] E-commerce events mají items tabulku + reconciliation (pokud Phase 3 hotová)
- [ ] Report je čitelný pro ne-technického člověka (QA mode preview)

**Dependencies:** Phase 1 (session data).

### Phase 3: E-commerce Reconciliation (3 týdny)

**Cíl:** Hloubkový e-commerce debug — revenue mismatch detection, per-item validation.

**Scope:**
- `ecommerce-reconciliation.ts` utility (declared value vs items sum)
- Per-item GA4 validation (item_id OR item_name, price type, quantity type)
- Reconciliation panel v detail view (nová sekce v Overview tabu)
- Cross-session e-commerce comparison (pokud session import exists)

**Acceptance criteria:**
- [ ] Purchase event ukazuje: declared value, items sum, mismatch warning
- [ ] Každý item má per-item validation badge (✅/⚠️/❌)
- [ ] Currency validace (ISO 4217) — sjednocení s existující GA4 schema rule
- [ ] Mismatch > tolerance (0.01) → žlutý badge v intelligence strip

**Anchors:**
- `src/panel/datalayer/utils/ecommerce-formatter.ts:renderEcommerceTable:73` — rozšířit
- `src/panel/datalayer/utils/ga4-schema.ts` — přidat item-level rules
- `src/panel/datalayer/components/push-detail.ts` — nová sekce v Overview

**Dependencies:** Žádné (nezávislé na Phase 1/2, ale report v Phase 2 využije data).

### Phase 4: Consent Timeline + Audit Export (2-3 týdny)

**Cíl:** Consent changes vizualizované v čase + compliance-ready export.

**Scope:**
- Consent timeline UI (sub-view v Live tabu)
- Audit export (CSV: timestamp, event, consent state, violation)
- Proactive consent violation counter (session-level health metric)

**Acceptance criteria:**
- [ ] Live tab má sub-view „Consent Timeline" vedle „Live Monitor" a „Current State"
- [ ] Timeline ukazuje: každá consent změna, každý violation event, CMP load
- [ ] Violation event je clickable → skočí na odpovídající push
- [ ] Audit CSV export: řádek per event s consent kontextem

**Anchors:**
- `src/panel/datalayer/components/live-inspector.ts:renderLiveInspector` — přidat sub-view toggle
- `src/panel/state/consent-timeline.ts` — extend o UI data
- `src/panel/datalayer/utils/consent-matcher.ts` — využít existing violation detection

**Dependencies:** Phase 1 (session data pro audit export).

### Phase 5: Dual Persona Mode (2-3 týdny)

**Cíl:** QA mode pro ne-technické uživatele, Developer mode pro power usery.

**Scope:**
- Persona toggle v toolbaru (Developer / QA)
- QA mode: health dashboard, traffic-light list, checklist, prominent export
- Developer mode: současné UI (raw, technical)
- Per-mode preferences (persistence)

**Acceptance criteria:**
- [ ] Toggle mezi Developer a QA mode
- [ ] QA mode: push list ukazuje jen traffic-light badge + event name + health (žádný JSON)
- [ ] QA mode: detail ukazuje health summary + issues checklist (ne raw data)
- [ ] QA mode: „Generate Report" tlačítko prominentní
- [ ] Developer mode: plná hloubka (current state)
- [ ] Preference se persistuje (chrome.storage)

**Dependencies:** Phase 2 (reporting), Phase 3 (reconciliation data pro QA summary).

### Phase 6: Multi-Session Comparison (nice-to-have, 3 týdny)

**Cíl:** Porovnání dvou sessions (např. „před fixem" vs „po fixu").

**Scope:**
- Session diff engine (structural diff two DataLayerSessions)
- Side-by-side comparison view
- „What changed" report (nové/chybějící pushy, validace rozdíly)

**Dependencies:** Phase 1 (session persistence).

---

## Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| IndexedDB quota exceeded (velké sessions) | Střední | Střední | Session size warning + auto-trim >500 pushes. IDB quota ~50MB, jedna session ~1-5MB. |
| Markdown report je moc technický pro QA | Vysoká | Střední | Dual persona mode (Phase 5) — QA report zjednodušený. Preview před exportem. |
| Session snapshot je inconsistent (pruning) | Střední | Vysoký | Snapshot v jednom synchronním ticku. Document: „snapshot reflects what user saw, including pruning". |
| Dual mode = 2× UI maintenance | Střední | Střední | Sdílet komponenty, lišit jen layout/data filtering. QA mode = subset Developer mode. |
| Performance: session serialization blokuje panel | Nízká | Vysoký | Web Worker pro serialization (offload z main thread). |
| E-commerce reconciliation false positives | Vysoká | Střední | Tolerance config (default 0.01). Warning, ne error. Whitelist pro known rounding. |
| AI insights (Phase pozdější) — hallucination | Vysoká | Vysoký | BYOK only. „AI suggestion" label, ne „AI verdict". User potvrzuje. |

---

## Open Questions

1. **Session auto-save?** Ukládat každou session automaticky (s prefix „auto-") nebo jen
   na explicitní „Save"? Doporučuji explicitní (user control), s „auto-save last session"
   jako opt-in setting.

2. **Session sharing mechanism?** Lokální export/import (JSON soubor) vs. URL-based sharing
   (encoded session v URL)? Doporučuji Phase 1 = file export/import. URL sharing = budoucnost
   (vyžaduje compression + privacy review).

3. **QA mode — komplexita.** Má QA mode být kompletně oddělené UI, nebo „zjednodušený pohled"
   na stejná data? Doporučuji后者 (filtered view) — méně maintenance, konzistentní data.

4. **Telemetrie.** Bez ní nezměříme success metrics. Opt-in telemetry (anonymizovaná) od
   Phase 2? Nebo user feedback form v export modalu?

5. **AI insights timing.** Phase 7+ nebo integrace do Phase 5 (QA mode)? Doporučuji Phase 7+
   — nechte AI jako „future enhancement", nezahltit roadmapu.

6. **Enterprise/SaaS pivot.** Má session + reporting otevřít cestu k Pro verzi (paid)?
   Doporučuji: Phase 1-5 zdarma (free moat builder). Pro features = scheduled audits,
   team sharing, API access — až po validaci adoption.

7. **GDPR v samotném nástroji.** Sessions obsahují user data (PII z dataLayeru). PII redaction
   před exportem? Doporučuji: opt-in „Redact PII" checkbox v export modalu (default ON pro
   e-commerce fields jako email, phone).

---

## Handoff

Tento spec je **strategický exploration document**. Po potvrzení směru se vytvoří detailní
implementation plan (`docs/specs/datalayer-service/PLAN-YYYY-MM-DD.md`) pro Phase 1
(Session Persistence), s konkrétními fázemi, acceptance criteria a anchors.

**Pre-conditions pro implementaci:**
- Potvrzení Approach B+A hybrid (nebo jiný směr z Approaches)
- Rozhodnutí na Open Questions #1 (auto-save), #3 (QA mode komplexita)
- Potvrzení, že IndexedDB je přijatelná technologie (Chrome ext context)

**Post-conditions (definice „killer feature service"):**
- Uživatel může uložit session, sdílet report, porovnat sessions
- QA lead může vygenerovat health report bez technických znalostí
- Analytik může poslat ticket-ready output vývojáři
- Consent violations jsou auditable v timeline
- E-commerce reconciliation odhalí revenue mismatch
