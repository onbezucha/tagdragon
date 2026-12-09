# Code Review: DataLayer Service Phases 1-6

> Reviewer: code-implementer (self-review)
> Datum: 2025-07-28 (initial), updated 2025-07-28 (post-fix)
> Scope: 11 nových TypeScript souborů, 4 test soubory

---

## 🚨 KRITICKÉ PROBLÉMY — VŠECHNY OPRAVENY ✅

### ❌ #1 — XSS zranitelnost v `renderConsentTimeline.ts` ✅ FIXED

**Soubor:** `src/panel/datalayer/components/consent-timeline.ts`

**Fix:** Přepsáno z `innerHTML` interpolace na DOM API (`createElement` + `textContent`). CMP name, event name, badge text — vše nyní escapované přes `textContent`. Také `buildGcmTableElement()` vrací `HTMLElement` místo stringu.

---

### ❌ #2 — XSS zranitelnost v `push-detail.ts` (reconciliation panel) ✅ FIXED

**Soubor:** `src/panel/datalayer/components/push-detail.ts:buildReconciliationPanel`

**Fix:** Přepsána celá funkce na DOM API. Currency, transaction ID, item names/IDs/categories — vše nyní přes `textContent`. Pomocná funkce `buildReconciliationRow()` pro opakující se label/value/badge pattern.

---

### ⚠️ #3 — Duplikace logiky consent-violation detekce ✅ FIXED

**Fix:** `consent-matcher.ts:39-58` — exportovány `ANALYTICS_REQUIRED_EVENTS` a `ADS_REQUIRED_EVENTS` jako named exports (single source of truth). `session-export.ts` a `report-builder.ts` je nyní importují.

---

### ⚠️ #4 — `analyticsEvents` check v audit CSV je duplikátní ✅ FIXED

**Fix:** `session-export.ts:154-194` — odstraněna lokální kopie event setu. Audit CSV nyní používá `ANALYTICS_REQUIRED_EVENTS` / `ADS_REQUIRED_EVENTS` importované z `consent-matcher.ts`.

---

## 🟡 STŘEDNÍ PROBLÉMY — VŠECHNY OPRAVENY ✅

### ⚠️ #6 — Type safety: `dlPersonaMode` není v `AppConfig` ✅ FIXED

**Fix:** `src/shared/constants.ts` — přidáno `dlPersonaMode: 'developer' | 'qa'` do `AppConfig` interface + `DEFAULT_CONFIG`. `persona-mode.ts` odstranil type assertions `as unknown as Record<string, unknown>` → nyní `getConfig().dlPersonaMode` přímo.

---

### ⚠️ #7 — PII redaction v session serializer chybí přes `PII_ECOMMERCE_FIELDS` 🚧 NEFIXED (viz nový nález #15)

**Problém:** Phase 1 `session-serializer.ts` a `session-store.ts` **neexistují v kódu**. PII redaction nebyla nikdy implementovaná, ale `PII_ECOMMERCE_FIELDS` Set v `constants.ts` se tváří jako že je používaný. → Viz **#15 níže**.

---

### ⚠️ #9 — Type assertions bez vysvětlení ✅ FIXED

**Fix:** `session-export.ts` — odebrány `as { cmp?: { name?: string }; googleConsentMode?: ... }` assertions. Používá se přímo `snap.data.cmp?.name`, `snap.data.googleConsentMode?.analytics_storage` atd. (typ `ConsentData` je již definovaný v `@/types/consent`).

---

### ⚠️ #10 — Inefficient: JSON.stringify pro consent change detection ✅ FIXED

**Fix:** `session-export.ts:121-134` — porovnání jednotlivých GCM kategorií (`ad_storage !== prev.ad_storage` atd.) místo `JSON.stringify`. Totéž v `consent-timeline.ts:45-47` (již správně od počátku).

---

## 🟢 DROBNÉ PROBLÉMY — OPRAVENY ✅

### ⚠️ #5 — `analyticsEvents` check v markdown report chybí ✅ FIXED

**Fix:** `report-builder.ts` — Consent column nyní obsahuje 🟢/🟡/🔴/— na základě snapshotu v čase pushu. Reuses `ANALYTICS_REQUIRED_EVENTS` / `ADS_REQUIRED_EVENTS`.

---

### ⚠️ #11 — `exportConsentAudit` netrackuje event ✅ FIXED

**Fix:** Přidán `'export_audit_csv'` do `TelemetryEvent` union + `void trackEvent('export_audit_csv')` v `exportConsentAudit()`.

---

### ⚠️ #8 — `formatCurrency` export ale nepoužitý ✅ FIXED

**Fix:** Odebrán `formatCurrency` (nebyl použitý, zbytečný export).

---

## 🚨 NOVÝ KRITICKÝ NÁLEZ (z review)

### ❌ #15 — Chybějící Phase 1 soubory 🚧 DEFERRED

**Soubory:**
- `src/panel/session/session-store.ts` (IndexedDB CRUD) — **NEEXISTUJE**
- `src/panel/session/session-serializer.ts` (atomic snapshot + PII redaction) — **NEEXISTUJE**
- `src/panel/session/session-ui.ts` (Save button + modal + wiring) — **NEEXISTUJE**
- `src/panel/session/session-readonly.ts` (read-only mode) — **NEEXISTUJE**
- `src/panel/session/index.ts` (barrel export) — **NEEXISTUJE**

**Dopad:** Phase 1 specifikace (`PLAN-2025-07-28.md`) popisovala 9 souborů, ale jen **5** bylo vytvořeno (types, export, import, compare, components/compare-view). Session **save/load UI, IndexedDB persistence, PII redaction, read-only mode** neexistují v produkčním kódu. Uživatel **nemůže uložit session**, pouze exportovat do JSON.

**Fix (deferred do Phase 7):**
1. Vytvořit `session-store.ts` (IndexedDB CRUD s `fake-indexeddb` testem)
2. Vytvořit `session-serializer.ts` (atomic snapshot + **PII redaction přes `PII_ECOMMERCE_FIELDS`** — tím se vyřeší #7)
3. Vytvořit `session-ui.ts` (Save Session button + modal + wiring; přidat do `keyboard-shortcuts.ts` Escape handler + `toolbar-controller.ts` outside-click handler)
4. Vytvořit `session-readonly.ts` (read-only mode + banner)
5. Přidat do `index.ts` (panel init)
6. Přidat `dlPersonaMode` UI toggle v `public/panel.html`

**Doporučení:** Vložit jako Phase 7 v roadmapě — **dokud to není hotové, Phase 1 je polofunkční** (export ano, persistence ne).

---

## ✅ Co je v pořádku

- **session-compare.ts** — čistá logika, O(n) složitost, dobrý test coverage
- **session-import.ts** — robustní validace včetně vitest frozen-fixture workaround (`JSON.parse(JSON.stringify(...))` + `Object.prototype.hasOwnProperty`)
- **qa-push-row.ts / qa-dashboard.ts** — minimální, single-purpose, dobře oddělené
- **telemetry.ts** — opt-in design, správně nikdy nezahrnuje dataLayer data
- **persona-mode.ts** (po fixu) — type-safe, persistence OK
- **consent-timeline.ts** (po fixu) — DOM API, type-safe consent status
- **session-export.ts** (po fixu) — single source of truth pro consent event sets
- **report-builder.ts** (po fixu) — pure function, správně počítá consent status per push

---

## 📊 Výsledky verifikace (po opravách)

```
npm run test     → 2852 passed, 0 failed
npm run lint     → 0 errors, 0 warnings
npm run build    → Všech 6 bundles (background, devtools, panel, popup, data-layer-main, data-layer-bridge)
```

---

## Akční plán pro Phase 7 (doporučeno)

Priorita:

1. **#15** — Phase 1 completion: `session-store.ts`, `session-serializer.ts` (s PII redaction), `session-ui.ts`, `session-readonly.ts`. **Bez tohoto není session persistence funkční.**

2. Wire-up v `keyboard-shortcuts.ts` (Escape handler) + `toolbar-controller.ts` (outside-click handler) + `index.ts` (init).

3. CSS styly pro nové UI prvky (session modal, reconciliation panel, consent timeline, persona toggle).

4. Telemetrie opt-in modal (Phase 2 plán) — implementace odložena, momentálně trackEvent jen bufferuje lokálně.

5. AI insights (Phase 7+ v roadmapě) — ponecháno na budoucnost.