# Implementation Plan: DataLayer Tab — Visual Redesign (Remaining Phases)

> **Parent:** `docs/specs/datalayer-redesign/SPEC.md`
> **Originální plán:** `docs/specs/datalayer-redesign/PLAN-2025-07-22-visual.md`
> **Tento plán:** Snapshot fází, které zůstaly neimplementovány z původního plánu.
>
> **Ground truth ověřeno 2025-07-23** proti skutečnému kódu (viz tabulka níže).

---

## Status původního plánu (ground truth)

| Fáze | Popis | Stav | Důkaz z kódu |
|------|-------|------|--------------|
| **A.1** Push row redesign | 2-řádkový, stripe, meta | ✅ Hotovo | `push-list.ts:87-95` (`dl-push-stripe/header/meta`) + testy `push-list.test.ts:76-80` |
| **A.2** Nav marker pro 1. page | Initial marker fix | ✅ Hotovo | `_initialNavMarkerInserted` v `datalayer-controller.ts:67,525,768` |
| **B.1** Intelligence card | Strip → 3-sloupcová karta | ❌ **Chybí** | Stále `intelligence-strip.ts:69` `renderIntelligenceStrip`, `#dl-intelligence-strip` v `panel.html:731` |
| **C.1** Alert banner | Sticky summary na TOP | ❌ **Chybí** | `alert-banner.ts` neexistuje, `collectAlerts` nenalezeno |
| **D.1** CONSENT ikony | ✅/❌ + card accent | ⚠️ **Poloviční** | Jen `dl-kv-denied` (`detail.css:154-162`, `push-detail.ts:703`); chybí `dl-kv-granted`, card accent |
| **E.1** Diff toggle nahoru | Do search row | ⚠️ **Částečně** | Toggle funguje (`push-detail.ts:451-465`), ale je *pod* search barem (`container.appendChild`), ne *v* něm |
| **E.2** Empty state | Collapsible + tips | ✅ Hotovo | `panel.html:650-704` má `<details class="es-explainer">`, tips, feature cards |

### Tento plán pokrývá

1. **Phase B.1** — Intelligence card redesign (největší změna, rename + rewrite)
2. **Phase C.1** — Alert banner (nová komponenta)
3. **Phase D.1-remaining** — CONSENT karta dokončení (✅ ikony + card accent)
4. **Phase E.1-fix** — Diff toggle přesun do search row (minor)

---

## Scope

### IN scope (zbývající)
1. **Intelligence card** — nahradit 1-řádkový `intelligence-strip` 3-sloupcovou kartou s velkými ikonami
2. **Alert banner** — sticky summary na TOP push listu (validation errors + consent violations)
3. **CONSENT karta** — doplnit `✅ granted` ikony + card-level oranžový accent
4. **Diff toggle** — přesunout do `.dl-push-search` row (vpravo od inputu)

### OUT of scope (zachovat jak je)
- Push row layout (A.1 — hotovo)
- Nav marker init (A.2 — hotovo)
- Empty state (E.2 — hotovo)
- GA4 validation rules, consent matcher, source insights (funkční logika, nemění se)
- 3-tab struktura, Live inspector, Network tab

---

## Files Affected

| File | Change | New/Modified |
|---|---|---|
| `src/panel/datalayer/components/intelligence-strip.ts` → `intelligence-card.ts` | **Rename** + rewrite na 3-sloupcový card layout | Rename + Modified |
| `src/panel/datalayer/components/alert-banner.ts` | **Nový** — `collectAlertSummary` + `renderAlertSummary` | New |
| `src/panel/datalayer/components/push-detail.ts` | Import rename; CONSENT granted ikony; Diff toggle do search row | Modified |
| `src/panel/controllers/datalayer-controller.ts` | Alert summary integrace do `flushPendingDlPushes` + `renderDlPushListFull` | Modified |
| `public/panel.html` | `#dl-intelligence-strip` → `#dl-intelligence-card` | Modified |
| `styles/panel/datalayer/intelligence-strip.css` → `intelligence-card.css` | **Rename** + rewrite na grid | Rename + Modified |
| `styles/panel/datalayer/alert-banner.css` | **Nový** — sticky summary styly | New |
| `styles/panel/datalayer/detail.css` | `.dl-kv-granted` styly + `.dl-category-card[data-category="consent"]` accent + `.dl-validation-summary*` (přesun z intelligence-strip.css) | Modified |
| `styles/input.css` | Import rename + `+alert-banner.css` | Modified |
| `tests/panel/datalayer/intelligence-card.test.ts` | **Nový** — testy pro card layout | New |
| `tests/panel/datalayer/alert-banner.test.ts` | **Nový** — testy pro `collectAlertSummary` + summary | New |

---

# Phase B: Intelligence Card

## B.1: Přejmenovat strip → card, 3-sloupcový grid

### Scope
Nahradit 1-řádkový intelligence strip (11px text, splývající) 3-sloupcovou kartou s velkými ikonami (18px) a bold uppercase labels. Zachovat existující logiku `computeIntelligence()` (validation + consent + source) — **mění se jen vizuální prezentace**.

### Anchor points (ground truth)

**1. Rename souborů:**
- `src/panel/datalayer/components/intelligence-strip.ts` → `intelligence-card.ts`
- `styles/panel/datalayer/intelligence-strip.css` → `intelligence-card.css`

**2. HTML — `public/panel.html:731`:**
```html
<!-- PŘED -->
<div id="dl-intelligence-strip"></div>
<!-- PO -->
<div id="dl-intelligence-card"></div>
```

**3. Import — `src/panel/datalayer/components/push-detail.ts:33`:**
```typescript
// PŘED
import { renderIntelligenceStrip } from './intelligence-strip';
// PO
import { renderIntelligenceCard } from './intelligence-card';
```

**4. Použití — `push-detail.ts:136-140`:**
```typescript
// PŘED
const $intelStrip = document.getElementById('dl-intelligence-strip');
if ($intelStrip) {
  $intelStrip.innerHTML = '';
  $intelStrip.appendChild(renderIntelligenceStrip(push));
}
// PO
const $intelCard = document.getElementById('dl-intelligence-card');
if ($intelCard) {
  $intelCard.innerHTML = '';
  $intelCard.appendChild(renderIntelligenceCard(push));
}
```

**5. CSS import — `styles/input.css:58`:**
```css
/* PŘED */
@import './panel/datalayer/intelligence-strip.css';
/* PO */
@import './panel/datalayer/intelligence-card.css';
```

### Nová DOM struktura

Současný `renderIntelligenceStrip` (`intelligence-strip.ts:69-94`) vrací flex row se 3 `<span>` segmenty. Nový `renderIntelligenceCard` vrací 3-sloupcový grid:

```html
<div class="dl-intelligence-card">
  <!-- Sloupec 1: Validation -->
  <div class="dl-cell dl-cell-validation dl-validation-error">
    <div class="dl-cell-icon">❌</div>
    <div class="dl-cell-label">3 ERR</div>
    <div class="dl-cell-detail">items[] missing</div>
  </div>
  <!-- Sloupec 2: Consent -->
  <div class="dl-cell dl-cell-consent dl-consent-violation">
    <div class="dl-cell-icon">🔴</div>
    <div class="dl-cell-label">VIOLATION</div>
    <div class="dl-cell-detail">analytics_storage denied</div>
  </div>
  <!-- Sloupec 3: Source -->
  <div class="dl-cell dl-cell-source">
    <div class="dl-cell-icon">📡</div>
    <div class="dl-cell-label">GTM</div>
    <div class="dl-cell-detail">12 keys</div>
  </div>
</div>
```

### TS implementace (`intelligence-card.ts`)

**Zachovat beze změny (čistá data, žádné DOM):**
- `computeValidationSummary(push)` (`intelligence-strip.ts:31-42`)
- `computeIntelligence(push)` (`intelligence-strip.ts:53-59`) — vrací `{ validation, consent, source }`
- Typy `ValidationSummary`, `IntelligenceSummary`

**Přepsat (render vrstva):**

```typescript
import type { DataLayerPush } from '@/types/datalayer';
import { getSourceBadge } from './push-list';  // ← NOVÝ IMPORT pro renderSourceCell
// ... existing imports (computeIntelligence, matchConsentToPush, getConsentColor, getConsentLabel, getSourceInsight) ...

export function renderIntelligenceCard(push: DataLayerPush): HTMLElement {
  const container = document.createElement('div');
  container.className = 'dl-intelligence-card';
  container.dataset['pushId'] = String(push.id);

  const intel = computeIntelligence(push);

  container.appendChild(renderValidationCell(intel.validation));
  container.appendChild(renderConsentCell(intel.consent));
  container.appendChild(renderSourceCell(intel.source, push));

  return container;
}
```

> **Import note:** `getSourceBadge` se importuje z `./push-list` (kde je exportován na ř. 39). Stejně jako `push-detail.ts:31` již dělá pro `getSourceColor, getSourceBadge`.

**`renderValidationCell(v: ValidationSummary)`** — mapa stavů:

| `v.status` | icon | label | detail | class | click |
|---|---|---|---|---|---|
| `valid` | ✅ | `VALID` | `GA4 schema` | `dl-validation-valid` | ne |
| `warning` | ⚠️ | `N WARN` | `v.errors[0].checkMessage.slice(0,30)` | `dl-validation-warning` | scroll k `.dl-kv-key-warning` |
| `error` | ❌ | `N ERR` | `v.errors[0].checkMessage.slice(0,30)` | `dl-validation-error` | scroll k `.dl-kv-key-invalid` |

> Pozn.: `v.errors` obsahuje všechny errory (error + warning severity). Pro label použij `v.errorCount` / `v.warningCount` (již spočítáno v `computeValidationSummary`). Pro detail najdi první error podle severity — `v.errors.find(e => e.severity === 'error')`.

**`renderConsentCell(consent: ConsentMatchResult | null)`** — mapa stavů:

| podmínka | icon | label | detail | class |
|---|---|---|---|---|
| `!consent` nebo `status === 'no-snapshot'` | `…` | `PENDING` | `Consent loading` | `dl-consent-pending` |
| `consent.isViolation` | 🔴 | `VIOLATION` | `${consent.violatedCategory} denied` | `dl-consent-violation` |
| `status === 'no-consent'` | ○ | `NO CMP` | `No consent framework` | `dl-consent-no-cmp` |
| `status === 'granted'` | 🟢 | `GRANTED` | `consent.cmpName ?? 'All granted'` | `dl-consent-granted` |
| `status === 'partial'` | 🟡 | `PARTIAL` | `Denied: ${deniedCategories.join(', ')}` | `dl-consent-partial` |
| `status === 'denied'` | 🔴 | `DENIED` | `All denied` | `dl-consent-denied` |

> existing helper `getConsentLabel(status)` a `getConsentColor(status)` zůstávají k dispozici (import z `consent-matcher.ts:158,176`). `ConsentMatchResult` typ (ř. 21-33) má vše potřebné: `status`, `isViolation`, `violatedCategory`, `cmpName`, `deniedCategories`.

**`renderSourceCell(source: SourceInsight | null, push: DataLayerPush)`** — neutrální sloupec:

| podmínka | icon | label | detail |
|---|---|---|---|
| `source` existuje | 📡 | `source.label` (uppercase) | `source.detail` (slice 30) |
| `source === null` | 📡 | `getSourceBadge(push.source)` (uppercase) | `N keys` (z `Object.keys(push.data).length`) |

### CSS (`styles/panel/datalayer/intelligence-card.css`)

Nahradí celý obsah `intelligence-strip.css` (189 řádků).

> **⚠ KRITICKÉ:** `.dl-validation-summary*` styly (ř. 136-189 v `intelligence-strip.css`) patří do Push Data tab (využívá je `push-detail.ts:500-528`), NE do intelligence card. **Před smazáním `intelligence-strip.css` je přesuň do `detail.css`** (např. na konec souboru). Bez tohoto přesunu se rozbije validation summary blok v Push Data tabu.

```css
#dl-intelligence-card {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 1px;
  background-color: var(--border);
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}

.dl-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 10px 8px;
  background-color: var(--bg-2, var(--bg-1));
  text-align: center;
  min-height: 64px;
}

.dl-cell-icon {
  font-size: 18px;
  line-height: 1;
}

.dl-cell-label {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.5px;
  text-transform: uppercase;
  color: var(--text-0);
}

.dl-cell-detail {
  font-size: 10px;
  color: var(--text-2);
  font-family: var(--font-mono);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Validation stavy */
.dl-cell-validation.dl-validation-valid .dl-cell-label { color: var(--green); }
.dl-cell-validation.dl-validation-warning .dl-cell-label { color: var(--yellow); }
.dl-cell-validation.dl-validation-error { background-color: rgba(239, 83, 80, 0.08); }
.dl-cell-validation.dl-validation-error .dl-cell-label { color: var(--red); }

/* Consent stavy */
.dl-cell-consent.dl-consent-granted .dl-cell-label { color: var(--green); }
.dl-cell-consent.dl-consent-partial .dl-cell-label { color: var(--yellow); }
.dl-cell-consent.dl-consent-denied .dl-cell-label { color: var(--red); }
.dl-cell-consent.dl-consent-no-cmp { background-color: rgba(251, 191, 36, 0.05); }
.dl-cell-consent.dl-consent-no-cmp .dl-cell-label { color: var(--yellow); }
.dl-cell-consent.dl-consent-violation { background-color: rgba(239, 83, 80, 0.12); }
.dl-cell-consent.dl-consent-violation .dl-cell-label { color: var(--red); }
.dl-cell-consent.dl-consent-pending .dl-cell-label { color: var(--text-3); font-style: italic; }

/* Source — neutrální */
.dl-cell-source .dl-cell-label { color: var(--text-1); }

/* Clickable cells (validation error/warning) */
.dl-cell[data-clickable] { cursor: pointer; transition: filter 100ms; }
.dl-cell[data-clickable]:hover { filter: brightness(1.1); }

/* Responsive: na úzkých displejích collapse na 1 sloupec */
@media (max-width: 400px) {
  #dl-intelligence-card { grid-template-columns: 1fr; }
}
```

### Acceptance criteria
- [ ] Soubor `intelligence-card.ts` existuje (přejmenováno ze `intelligence-strip.ts`), `intelligence-strip.ts` smazán
- [ ] `intelligence-card.css` existuje, `intelligence-strip.css` smazán
- [ ] `panel.html:731` obsahuje `<div id="dl-intelligence-card">` (ne `dl-intelligence-strip`)
- [ ] `push-detail.ts:33` importuje z `./intelligence-card`, volá `renderIntelligenceCard`
- [ ] `intelligence-card.ts` importuje `getSourceBadge` z `./push-list`
- [ ] `input.css:58` importuje `intelligence-card.css`
- [ ] Card má 3 sloupce (validation | consent | source) v CSS gridu
- [ ] Každý cell má `.dl-cell-icon` (18px), `.dl-cell-label` (10px bold uppercase), `.dl-cell-detail` (10px mono)
- [ ] Cells mají `min-height: 64px` (vizuálně prominentní)
- [ ] Validation error/warning cells jsou klikatelné → scroll k `.dl-kv-key-invalid` / `.dl-kv-key-warning`
- [ ] Consent violation má červený background (`rgba(239,83,80,0.12)`)
- [ ] Consent `no-snapshot` (první push) → `PENDING` s `…` detail
- [ ] Responsive: na šířce <400px → 1 sloupec
- [ ] `.dl-validation-summary*` styly zachovány (přesunuty do `detail.css`, ne ztraceny)
- [ ] `npm run test -- intelligence-card` projde (nové testy)
- [ ] `npm run build` exit 0
- [ ] `npm run lint` čistý

### Verification
- `npm run test -- intelligence-card`
- Manuální: otevřít GTM web, kliknout na push → viditelná 3-sloupcová karta nahoře v detail panelu
- Manuální: OneTrust web → consent cell ukazuje GRANTED/VIOLATION
- `grep -r "intelligence-strip" src/ styles/ public/ tests/` → 0 matches (plný rename)
- `grep "dl-validation-summary" styles/panel/datalayer/detail.css` → ≥1 match (přesun ověřen)

---

# Phase C: Alert Banner

## C.1: Sticky alert summary na TOP push listu

### Scope
Nový `alert-banner.ts` component. Když některý z **viditelných** pushů má validation error nebo consent violation, zobrazí se sticky `.dl-alert-summary` na TOP push listu s počtem problematických pushů. Klik → scroll k prvnímu problematickému pushu.

> **Design decision:** Původní plán uvažoval o inline bannerech *před* každým problematickým pushem, ale zvolil **sticky summary** na TOP — je jednodušší na integraci (nenarušuje sorting/grouping) a dává uživateli okamžitý health overview.

### Anchor points (ground truth)

**1. Nový soubor `src/panel/datalayer/components/alert-banner.ts`** — `collectAlertSummary()` + `renderAlertSummary()`.

**2. Integrace v controlleru** — 2 call sites:
- `flushPendingDlPushes()` (`datalayer-controller.ts:325-434`) — po DOM update (po ř. 408 `updateDlDividerCounts()`, před ř. 411 `clearDlPendingPushes`)
- `renderDlPushListFull()` (`datalayer-controller.ts:270-315`) — po `$list.appendChild(fragment)` (ř. 314)

**3. DOM cíl** — `.dl-alert-summary` se vloží jako první child `#dl-push-list` (před empty state i push rows), `position: sticky; top: 0`.

**4. API ověřeno (ground truth):**
- `dlState.getAllDlPushes()` — `state.ts:235` ✅
- `dlState.getDlFilteredIds()` — `state.ts:304`, vrací `Set<number>` ✅
- `getValidationErrors(pushId)` — `state.ts:528`, vrací `ValidationResult[]` ✅
- `matchConsentToPush(push)` — `consent-matcher.ts:60`, vrací `ConsentMatchResult` ✅
- `push._consentMatch` — `datalayer.ts:32`, optional `ConsentMatchResult` ✅

### TS implementace (`alert-banner.ts`)

```typescript
import type { DataLayerPush } from '@/types/datalayer';
import { getValidationErrors } from '../state';
import { matchConsentToPush } from '../utils/consent-matcher';

export interface AlertSummaryData {
  totalIssues: number;
  errorPushes: number;
  consentPushes: number;
  warningOnlyPushes: number;
  firstBadPushId: number | null;
}

/**
 * Scan visible pushes and compute alert summary.
 * Called after DOM render (flushPendingDlPushes / renderDlPushListFull).
 * Only counts pushes that are VISIBLE (respect active filter).
 */
export function collectAlertSummary(
  pushes: DataLayerPush[],
  visibleIds: Set<number>
): AlertSummaryData {
  const result: AlertSummaryData = {
    totalIssues: 0,
    errorPushes: 0,
    consentPushes: 0,
    warningOnlyPushes: 0,
    firstBadPushId: null,
  };

  for (const push of pushes) {
    if (!visibleIds.has(push.id)) continue;

    const errors = getValidationErrors(push.id);
    const errorCount = errors.filter((e) => e.severity === 'error').length;
    const warnCount = errors.filter((e) => e.severity === 'warning').length;
    const consent = push._consentMatch ?? matchConsentToPush(push);

    const hasError = errorCount > 0;
    const hasConsentViolation = consent.isViolation;
    const hasWarningOnly = warnCount > 0 && !hasError;

    if (hasError || hasConsentViolation) {
      result.totalIssues += errorCount + (hasConsentViolation ? 1 : 0);
      if (hasError) result.errorPushes++;
      if (hasConsentViolation) result.consentPushes++;
      if (result.firstBadPushId === null) result.firstBadPushId = push.id;
    } else if (hasWarningOnly) {
      result.warningOnlyPushes++;
      if (result.firstBadPushId === null) result.firstBadPushId = push.id;
    }
  }

  return result;
}

/**
 * Render the sticky alert summary. Returns null if no alerts (caller removes existing).
 */
export function renderAlertSummary(data: AlertSummaryData): HTMLElement | null {
  const hasErrors = data.errorPushes > 0 || data.consentPushes > 0;
  const hasWarnings = data.warningOnlyPushes > 0;

  if (!hasErrors && !hasWarnings) return null;

  const banner = document.createElement('div');
  banner.className = 'dl-alert-summary';
  banner.classList.toggle('dl-alert-warning-only', !hasErrors && hasWarnings);

  const icon = document.createElement('span');
  icon.className = 'dl-alert-summary-icon';
  icon.textContent = '⚠';

  const text = document.createElement('span');
  text.className = 'dl-alert-summary-text';
  if (hasErrors) {
    const parts: string[] = [];
    if (data.errorPushes > 0) parts.push(`${data.errorPushes} push${data.errorPushes !== 1 ? 'es' : ''} with errors`);
    if (data.consentPushes > 0) parts.push(`${data.consentPushes} consent violation${data.consentPushes !== 1 ? 's' : ''}`);
    text.textContent = parts.join(' · ');
  } else {
    text.textContent = `${data.warningOnlyPushes} push${data.warningOnlyPushes !== 1 ? 'es' : ''} with warnings`;
  }

  const hint = document.createElement('span');
  hint.className = 'dl-alert-summary-hint';
  hint.textContent = 'Click to jump →';

  banner.appendChild(icon);
  banner.appendChild(text);
  banner.appendChild(hint);

  if (data.firstBadPushId !== null) {
    banner.style.cursor = 'pointer';
    banner.addEventListener('click', () => {
      const row = document.querySelector(`.dl-push-row[data-id="${data.firstBadPushId}"]`);
      (row as HTMLElement)?.click();
      row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  return banner;
}
```

### Integrace v controlleru

Přidat helper funkci a volat z obou call sites:

```typescript
// datalayer-controller.ts — nová privátní funkce (kamkoli po importech)
import { collectAlertSummary, renderAlertSummary } from '../datalayer/components/alert-banner';

function updateAlertBanner(): void {
  const $list = DOM.dlPushList;
  if (!$list) return;

  // Odstranit existující summary
  const existing = $list.querySelector(':scope > .dl-alert-summary');
  existing?.remove();

  // Spočítat přes visible pushes
  const allPushes = dlState.getAllDlPushes();
  const visibleIds = dlState.getDlFilteredIds();
  const summary = collectAlertSummary(allPushes, visibleIds);
  const banner = renderAlertSummary(summary);

  if (banner) {
    $list.insertBefore(banner, $list.firstChild);
  }
}
```

**Call sites:**

1. `flushPendingDlPushes()` — za řádek 408 (`updateDlDividerCounts();` v bloku `if ($list) { ... }`), resp. po obou větvích (incremental i full re-render). Nejbezpečnější: zavolat těsně před `dlState.clearDlPendingPushes();` (ř. 411), vně bloku `if ($list)`:

```typescript
  // (za ř. 408, v rámci if ($list) {} — po updateDlDividerCounts)
  }  // konec if ($list)

  // NEW: Update alert banner after DOM render
  updateAlertBanner();

  dlState.clearDlPendingPushes();
```

2. `renderDlPushListFull()` — na konec funkce, před zavírací `}`:

```typescript
  // (konec funkce renderDlPushListFull)
  // NEW: Update alert banner after full re-render
  updateAlertBanner();
}
```

### CSS (`styles/panel/datalayer/alert-banner.css`)

Nový soubor:

```css
.dl-alert-summary {
  position: sticky;
  top: 0;
  z-index: 5;
  background: rgba(239, 83, 80, 0.1);
  border-bottom: 1px solid rgba(239, 83, 80, 0.3);
  padding: 6px 10px;
  font-size: 11px;
  color: var(--red);
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  transition: background-color 100ms;
}
.dl-alert-summary:hover { background: rgba(239, 83, 80, 0.15); }

.dl-alert-summary.dl-alert-warning-only {
  background: rgba(251, 191, 36, 0.08);
  border-bottom-color: rgba(251, 191, 36, 0.3);
  color: var(--yellow);
}
.dl-alert-summary.dl-alert-warning-only:hover { background: rgba(251, 191, 36, 0.12); }

.dl-alert-summary-icon { font-size: 13px; flex-shrink: 0; }
.dl-alert-summary-text { flex: 1; }
.dl-alert-summary-hint {
  font-size: 10px;
  font-weight: 400;
  color: var(--text-2);
  flex-shrink: 0;
}
```

**`input.css`** — přidat import za ř. 58 (`intelligence-card.css`):
```css
@import './panel/datalayer/alert-banner.css';
```

### Acceptance criteria
- [ ] `alert-banner.ts` existuje, exportuje `collectAlertSummary` + `renderAlertSummary`
- [ ] `alert-banner.css` existuje, importován v `input.css`
- [ ] Když viditelný push má validation error nebo consent violation → `.dl-alert-summary` se zobrazí na TOP `#dl-push-list`
- [ ] Text: `N pushes with errors · K consent violations` (nebo jen jedna složka)
- [ ] Když jsou jen warnings (žádné errory) → žlutá varianta `.dl-alert-warning-only` s textem `N pushes with warnings`
- [ ] Klik na summary → vybere a scrolluje k `firstBadPushId` (`.dl-push-row[data-id="X"]`)
- [ ] Když nejsou žádné chyby → summary chybí (ne prázdný pruh)
- [ ] Summary respektuje aktivní filtr (počítá jen `visibleIds` z `dlState.getDlFilteredIds()`)
- [ ] Summary se aktualizuje při: novém pushu (`flushPendingDlPushes`), filtrace (`renderDlPushListFull`), clear
- [ ] Sticky `top: 0; z-index: 5` — zůstává viditelný při scrollování push listu
- [ ] Edge: 0 pushů → žádná summary
- [ ] `npm run test -- alert-banner` projde
- [ ] `npm run build` exit 0

### Verification
- `npm run test -- alert-banner`
- Manuální test: web s nevalidním purchase pushem + consent violation → červená sticky summary nahoře
- Manuální test: zapnout filtr → summary se přepočítá na viditelné pushy
- Manuální test: klik na summary → skok na problémový push

---

# Phase D-remaining: CONSENT karta — ✅ ikony + card accent

## D.1-remaining: Doplnit granted ikony a card-level accent

### Scope
Současný stav má jen `dl-kv-denied` (červený border na denied řádcích). Chybí:
1. `dl-kv-granted` class + ✅ prefix pro granted hodnoty
2. Card-level oranžový accent pro CONSENT kartu (`data-category="consent"`)
3. `❌` prefix pro denied řádky (doplněno k existujícímu červenému stylování)

### Anchor points (ground truth)

**1. `renderKvRow` (`push-detail.ts:693-729`)** — přidat `isGranted` parametr:

```typescript
// PŘED (ř. 693-700)
function renderKvRow(
  container: HTMLElement,
  key: string,
  value: unknown,
  errorMap?: Map<string, string>,
  isChanged?: boolean,
  isDenied?: boolean
): void {
  const row = document.createElement('div');
  row.className = 'dl-kv-row';
  if (isDenied) row.classList.add('dl-kv-denied');
  if (isChanged) row.classList.add('dl-kv-changed');

// PO — přidat isGranted parametr
function renderKvRow(
  container: HTMLElement,
  key: string,
  value: unknown,
  errorMap?: Map<string, string>,
  isChanged?: boolean,
  isDenied?: boolean,
  isGranted?: boolean
): void {
  const row = document.createElement('div');
  row.className = 'dl-kv-row';
  if (isDenied) row.classList.add('dl-kv-denied');
  if (isGranted) row.classList.add('dl-kv-granted');
  if (isChanged) row.classList.add('dl-kv-changed');
```

**2. Consent override (`push-detail.ts:534-571`)** — doplnit `grantedKeys` Set:

```typescript
// PŘED (ř. 535)
let deniedKeys: Set<string> | null = null;

// PO
let deniedKeys: Set<string> | null = null;
let grantedKeys: Set<string> | null = null;
```

A v bloku where `deniedKeys.add(...)` (ř. 544-557), doplnit granted:

```typescript
if (gcm.ad_storage) {
  cardEntries.push(['ad_storage', gcm.ad_storage]);
  if (gcm.ad_storage === 'denied') deniedKeys!.add('ad_storage');
  else if (gcm.ad_storage === 'granted') {
    grantedKeys ??= new Set();
    grantedKeys.add('ad_storage');
  }
}
// ... analogicky pro analytics_storage, ad_user_data, ad_personalization
```

A předat do `renderCategoryCard` (ř. 563-571):

```typescript
// PŘED (ř. 569-570)
true,
deniedKeys ?? undefined

// PO
true,
deniedKeys ?? undefined,
grantedKeys ?? undefined
```

**3. `renderCategoryCard` (`push-detail.ts:318-399`)** — propassthrough `grantedKeys` do `renderKvRow`:

```typescript
// PŘED (ř. 318-326)
export function renderCategoryCard(
  label: string,
  entries: [string, unknown][],
  errorMap: Map<string, string>,
  pushData: Record<string, unknown>,
  changedKeys?: Set<string>,
  defaultExpanded: boolean = true,
  deniedKeys?: Set<string>
): HTMLElement | null {

// PO — přidat grantedKeys na konec
export function renderCategoryCard(
  label: string,
  entries: [string, unknown][],
  errorMap: Map<string, string>,
  pushData: Record<string, unknown>,
  changedKeys?: Set<string>,
  defaultExpanded: boolean = true,
  deniedKeys?: Set<string>,
  grantedKeys?: Set<string>
): HTMLElement | null {
```

A volání `renderKvRow` (ř. 398):

```typescript
// PŘED (ř. 398)
const isDenied = deniedKeys?.has(key) ?? false;
renderKvRow(body, key, value, errorMap, isChanged, isDenied);

// PO
const isDenied = deniedKeys?.has(key) ?? false;
const isGranted = grantedKeys?.has(key) ?? false;
renderKvRow(body, key, value, errorMap, isChanged, isDenied, isGranted);
```

> **Call site ověřeno (Q2):** `grep renderCategoryCard src/` → jediný call site je `push-detail.ts:563`. Nový optional parametr je backward-compatible.

**4. `card.dataset['category']` (`push-detail.ts:336`)** — již nastaveno na `catKey` (pro Consent = `'consent'`, mapováno v `CATEGORY_KEY_MAP` ř. 297). ✅ Anchor existuje, CSS targeting bude fungovat.

### CSS (`styles/panel/datalayer/detail.css`)

Přidat za existující `.dl-kv-row.dl-kv-denied` blok (ř. 154-162):

```css
/* Phase D.1: granted consent value (green check) */
.dl-kv-row.dl-kv-granted .dl-kv-key {
  color: var(--green);
}
.dl-kv-row.dl-kv-granted .dl-kv-value {
  color: var(--green);
}
.dl-kv-row.dl-kv-granted::before {
  content: '✅';
  margin-right: 4px;
  font-size: 11px;
}
.dl-kv-row.dl-kv-denied::before {
  content: '❌';
  margin-right: 4px;
  font-size: 11px;
}

/* Phase D.1: CONSENT card-level accent */
.dl-category-card[data-category="consent"] {
  border-left: 3px solid var(--orange);
}
.dl-category-card[data-category="consent"] .dl-category-header {
  background: rgba(232, 113, 10, 0.08);
}
```

### Acceptance criteria
- [ ] `renderKvRow` (`push-detail.ts:693`) akceptuje `isGranted?: boolean` (optional, backward-compatible)
- [ ] `renderCategoryCard` (`push-detail.ts:318`) akceptuje `grantedKeys?: Set<string>` (optional)
- [ ] Consent override (`push-detail.ts:536-557`) naplňuje `grantedKeys` pro `status === 'granted'`
- [ ] Granted řádky mají class `dl-kv-granted` + `✅` prefix + zelená barva
- [ ] Denied řádky mají `❌` prefix (doplněno k existujícímu červenému stylování)
- [ ] CONSENT karta (`.dl-category-card[data-category="consent"]`) má oranžový `border-left: 3px`
- [ ] CONSENT karta header má `rgba(232,113,10,0.08)` background tint
- [ ] Edge: hodnota není granted/denied (např. `cmp` nebo `captured_at`) → bez ikony, bez barvy
- [ ] Edge: ne-GCM consent (jiný framework) → karta bez granted/denied, ale card accent zůstává
- [ ] `npm run test -- push-detail` projde (aktualizovat consent karta testy)
- [ ] `npm run build` exit 0

### Verification
- `npm run test -- push-detail`
- Manuální: OneTrust web s `analytics_storage: denied` → ❌ prefix + červená
- Manuální: web se vším granted → ✅ prefix + zelená
- Manuální: CONSENT karta má vizuálně oranžový accent

---

# Phase E.1-fix: Diff toggle do search row

## E.1-fix: Přesunout toggle vedle search inputu

### Scope
Diff toggle (`push-detail.ts:451-465`) je momentálně vložen `container.appendChild(diffToggleWrap)` — tedy *pod* search barem jako samostatný řádek. Plán chtěl toggle *v* `.dl-push-search` row, vpravo od inputu (šetří vertikální prostor).

### Anchor points (ground truth)

**`push-detail.ts:451-465`:**

```typescript
// PŘED (ř. 451-465)
const diffToggleWrap = document.createElement('label');
diffToggleWrap.className = 'dl-diff-toggle-wrap';
diffToggleWrap.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:11px;color:var(--text-2);margin:6px 0;cursor:pointer;';
// ... checkbox + label ...
searchWrap.parentElement?.appendChild(diffToggleWrap);
container.appendChild(searchWrap);
container.appendChild(diffToggleWrap);  // ← pod search barem

// PO — vložit do searchWrap, né do container
const diffToggleWrap = document.createElement('label');
diffToggleWrap.className = 'dl-diff-toggle-wrap';
diffToggleWrap.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:11px;color:var(--text-2);cursor:pointer;margin-left:auto;';
// ... checkbox + label (zkrátit na "Show changes") ...
searchWrap.appendChild(diffToggleWrap);  // ← dovnitř do search row
container.appendChild(searchWrap);
// ODSTRANIT: container.appendChild(diffToggleWrap);
```

**Zkrátit label** (ř. 460):
```typescript
// PŘED
toggleLabel.textContent = 'Show changes vs previous state';
// PO
toggleLabel.textContent = 'Show changes';
```

**CSS** — `.dl-push-search` už **je flex** (`detail.css:193-198`: `display:flex; align-items:center; gap:6px`). `margin-left:auto` na `diffToggleWrap` ho zarovná vpravo. **Žádná změna CSS není potřeba.**

### Acceptance criteria
- [ ] Diff toggle je uvnitř `.dl-push-search` (vpravo od search inputu, `margin-left:auto`)
- [ ] Label je zkrácen na "Show changes"
- [ ] Toggle není samostatný řádek pod search barem
- [ ] `container.appendChild(diffToggleWrap)` řádek odstraněn
- [ ] Funkčnost zachována: OFF (default) → `.dl-kv-changed-badge` skryté; ON → viditelné
- [ ] `npm run build` exit 0

### Verification
- Manuální: otevřít push → toggle je vpravo od "Find in push…" inputu
- Manuální: toggle ON → changed keys se zvýrazní

---

# Implementation Order

1. **Phase B.1** (Intelligence card) — největší změna, největší vizuální dopad. **Samostatný commit.**
2. **Phase D.1-remaining** (CONSENT ikony) — malý, nezávislý na B.1. **Samostatný commit.**
3. **Phase C.1** (Alert banner) — nová komponenta, závislá na existujícím validation/consent. **Samostatný commit.**
4. **Phase E.1-fix** (Diff toggle) — minor, quick win. **Může být v commit s D.1.**

**Doporučené commity:**
- `feat(datalayer): intelligence card replaces strip (B.1)`
- `feat(datalayer): consent card granted icons + accent (D.1)`
- `feat(datalayer): alert summary banner (C.1)`
- `refactor(datalayer): diff toggle into search row (E.1)`

---

# Risks & Mitigations

| Risk | L | I | Mitigation |
|---|---|---|---|
| Rename `intelligence-strip` → `intelligence-card` rozbije zapomenutý import | Střední | Vysoký | `grep -r "intelligence-strip" src/ styles/ public/ tests/` musí vracet 0 před commit |
| `.dl-validation-summary*` styly se ztratí při přesunu z `intelligence-strip.css` | Střední | Střední | Přesunout do `detail.css` před smazáním `intelligence-strip.css`; ověř `grep "dl-validation-summary" styles/` |
| `renderCategoryCard` nový optional parametr rozbije jiné call sites | Nízká | Střední | Ověřeno: jediný call site je `push-detail.ts:563` (grep ověřeno) |
| Alert banner sticky konflikt s existující filter bar | Nízká | Nízký | `z-index: 5` + `top: 0` na `#dl-push-list`, ne na scroll containeru |
| `collectAlertSummary` čte `push._consentMatch` které může být null/undefined | Nízká | Nízký | Fallback na `matchConsentToPush(push)` (již v kódu) |
| Intelligence card zabere moc místa na úzkých displejích | Střední | Střední | Responsive grid → 1 sloupec na <400px |

---

# Handoff to Implementation

## Pre-conditions
- Čistý working tree nebo explicitně oddělené pre-existující změny
- **Baseline check před implementací:**
  ```bash
  git status --short       # čistý working tree?
  npm run test 2>&1 | tail  # zaznamenej baseline (N passed, M failed)
  npm run build            # exit 0?
  npm run lint             # čistý?
  ```
  Pokud testy již padají nebo working tree obsahuje cizí změny, **zaznamenej baseline** do commit message, aby rozdíl "před vs po" byl měřitelný.
- `npm run build` exit 0
- `npm run lint` čistý

## Post-conditions (definition of done)
- [ ] **B.1:** `intelligence-card.ts` + `.css` (rename), 3-sloupcový grid, `#dl-intelligence-card` v HTML
- [ ] **C.1:** `alert-banner.ts` + `.css` (nové), sticky summary na TOP push listu
- [ ] **D.1:** `dl-kv-granted` class + ✅ prefix, CONSENT card oranžový accent
- [ ] **E.1:** Diff toggle v `.dl-push-search` row, label "Show changes"
- [ ] `grep -r "intelligence-strip" src/ styles/ public/ tests/` → 0 matches
- [ ] `grep "dl-validation-summary" styles/panel/datalayer/detail.css` → ≥1 match (přesun ověřen)
- [ ] Všechny existující testy procházejí (`npm run test`)
- [ ] Nové testy procházejí (`intelligence-card.test.ts`, `alert-banner.test.ts`)
- [ ] `npm run build` exit 0
- [ ] `npm run lint` čistý

## Verification matrix

| Fáze | Test command | Manuální test |
|---|---|---|
| B.1 Intelligence card | `npm run test -- intelligence-card` | GTM web → klik na push → 3-sloupcová karta |
| C.1 Alert banner | `npm run test -- alert-banner` | Nevalidní push → červená sticky summary nahoře |
| D.1 CONSENT ikony | `npm run test -- push-detail` | OneTrust web, denied/granted category |
| E.1 Diff toggle | (žádné testy) | Toggle vpravo od search inputu |
