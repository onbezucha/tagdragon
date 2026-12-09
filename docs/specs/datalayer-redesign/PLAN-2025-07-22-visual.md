# Implementation Plan: DataLayer Tab — Visual Redesign

> **Parent:** `docs/specs/datalayer-redesign/SPEC.md`
> **Decisions:** `docs/specs/datalayer-redesign/DECISIONS.md`
> **Schválený mockup:** viz konverzace (push list + detail panel + intelligence card + nav marker)
>
> **Tento plán nemění datovou vrstvu.** GA4 validace, consent matcher, source insights
> jsou implementovány a funkční. Tento plán **překrývá jejich vizuální prezentaci**
> tak, aby byly reálně vidět a srozumitelné.
>
> Současný stav: Intelligence strip = 1 řádek 11px textu, neviditelný. Push row =
> jednořádkový, plochý. Nav marker chybí pro první page.

---

## Realita kódu (ground truth ověřeno)

| Předpoklad mockupu | Realita kódu | Důsledek pro implementaci |
|---|---|---|
| Push row je jednořádkový | ✅ `push-list.ts:100-211` (`createDlPushRow`) s `dl-push-primary` (1 řádek flex) + `dl-push-preview` (druhý řádek, jen plain text) | Budeme restrukturalizovat `dl-push-primary` na víceřádkový, `dl-push-preview` nahradíme metadatovými badgy |
| `buildPreview` tvoří 2. řádek | ✅ `push-list.ts:232-280` — extrahuje e-commerce summary jako plain text | Místo plain textu vyrobíme strukturované badgy (💰 · tx · items) |
| Nav marker chybí pro 1. page | ✅ `insertDlNavMarker` (`controller.ts:692`) se volá jen při `receivePageNavigation`. Inicializační marker neexistuje. | Vytvoříme initial marker při `receiveDataLayerSources` (první kontakt) nebo prvním pushu |
| Intelligence strip = `#dl-intelligence-strip` div | ✅ `panel.html:705` | Nahradíme za `#dl-intelligence-card` — 3-sloupcová karta |
| CONSENT kategorie v Push Data | ✅ Fáze 2 přidala `Consent` do `DATA_CATEGORIES` | Rozšíříme render o ✅/❌ ikony před hodnotami |
| Validation summary v Push Data | ✅ Fáze 1.3 přidala `.dl-validation-summary` blok | Přesuneme do Alert Banner v push listu (nebo necháme + alert je mirror) |
| CSS soubory | `push-list.css`, `detail.css`, `push-data-cards.css`, `intelligence-strip.css` (již existuje), `nav-marker.css`, `ecommerce.css` | Rozšíříme stávající, nový `intelligence-card.css` nahradí `intelligence-strip.css` |

---

## Scope (co se dělá)

### IN scope
1. **Push row redesign** — víceřádkový, barevný source pruh, inline metadatové badgy
2. **Intelligence card** — nahrazuje intelligence strip, 3-sloupcový grid
3. **Alert banner** mezi pushy (validation errors + consent violations)
4. **CONSENT karta** s ✅/❌ ikonami
5. **Nav marker fix** — vždy přítomen (i první page)
6. **Empty state** — "Co je dataLayer?" collapsible + detekce sources
7. **Diff toggle** — vizuálně přesunut nad karty

### OUT of scope (zachovat jak je)
- GA4 validation rules (funkční)
- Consent matcher (funkční)
- Source insights logika (funkční)
- 3-tab struktura (Overview/Network/Live)
- Traffic-light validation badge (error/warning/valid)
- Live inspector + watch paths
- Network tab confidence dots
- E-commerce tabulka (jen ji vložíme do barevného kontejneru)

---

## Files Affected

| File | Change | New/Modified |
|---|---|---|
| `src/panel/datalayer/components/push-list.ts` | `createDlPushRow` redesign: 2-řádkový layout, metadata badgy; `buildPreview` nahrazen strukturou | Modified |
| `src/panel/datalayer/components/intelligence-strip.ts` → `intelligence-card.ts` | **Přejmenovat** na `intelligence-card.ts`. 3-sloupcová karta místo stripu | Rename + Modified |
| `src/panel/datalayer/components/alert-banner.ts` | **Nový** — validation errors + consent violations banner mezi pushy | New |
| `src/panel/datalayer/components/push-detail.ts` | `#dl-intelligence-strip` → `#dl-intelligence-card`; CONSENT karta s ikonami; Diff toggle nahoru | Modified |
| `src/panel/controllers/datalayer-controller.ts` | `insertDlNavMarker` pro první page při initu; `flushPendingDlPushes` vloží alert banner | Modified |
| `public/panel.html` | `#dl-intelligence-strip` → `#dl-intelligence-card`; empty state restrukturalizace | Modified |
| `styles/panel/datalayer/push-list.css` | Push row redesign: 2-řádkový layout, source pruh, metadata badgy | Modified |
| `styles/panel/datalayer/intelligence-card.css` | **Nový** (nahrazuje `intelligence-strip.css`) — 3-sloupcový grid | New |
| `styles/panel/datalayer/alert-banner.css` | **Nový** — alert banner mezi pushy | New |
| `styles/panel/datalayer/push-data-cards.css` | CONSENT karta ✅/❌ ikony | Modified |
| `styles/input.css` | `intelligence-strip.css` → `intelligence-card.css` import; `+alert-banner.css` | Modified |
| `tests/panel/datalayer/push-list.test.ts` | Aktualizovat testy pro nový push row DOM | Modified |

---

# Phase A: Push Row Redesign

## A.1: Víceřádkový push row

### Scope
Přepsat `createDlPushRow` (push-list.ts:100-211) na 2-řádkový layout:
- **Řádek 1:** Source pruh (barevný vertikální) + `[GTM]` badge + event name (tučně)
- **Řádek 2:** Inline metadatové badgy (💰 value, tx_id, consent alert, korelace count, diff count)

### Anchor points

**TS (`src/panel/datalayer/components/push-list.ts:100-211`):**

Aktuální DOM struktura:
```html
<div class="dl-push-row">
  <div class="dl-push-primary">
    <span class="dl-push-index">#5</span>
    <span class="dl-push-badge">GTM</span>
    <span class="dl-push-event">purchase</span>
    <span class="dl-push-keycount">3 keys</span>
    <span class="dl-push-time">14:32:01</span>
  </div>
  <div class="dl-push-preview">🛒 T-Shirt +1 more · 128.00 EUR · ...</div>
</div>
```

Nová DOM struktura:
```html
<div class="dl-push-row" data-source="gtm">
  <!-- Levý barevný vertikální pruh -->
  <div class="dl-push-stripe" style="--source-color: #E8710A"></div>

  <div class="dl-push-content">
    <!-- Řádek 1: header -->
    <div class="dl-push-header">
      <span class="dl-push-badge">GTM</span>
      <span class="dl-push-event">purchase</span>
      <span class="dl-push-index">#5</span>
      <span class="dl-push-time">14:32:01</span>
    </div>

    <!-- Řádek 2: metadatové badgy -->
    <div class="dl-push-meta">
      <!-- E-commerce inline -->
      <span class="dl-meta dl-meta-ec">💰 EUR 128.00 · tx:#8843 · 3 items</span>
      <!-- Consent alert (pouze pokud relevant) -->
      <span class="dl-meta dl-meta-consent-violation">🔴 analytics_storage denied</span>
      <span class="dl-meta dl-meta-consent-no-cmp">○ No CMP</span>
      <!-- Korelace + diff -->
      <span class="dl-meta dl-meta-corr">3→ network</span>
      <span class="dl-meta dl-meta-diff">±2 changed</span>
      <!-- Validation -->
      <span class="dl-meta dl-meta-valid-error">✗ 3 errors</span>
      <span class="dl-meta dl-meta-valid-warn">⚠ 1 warning</span>
    </div>
  </div>
</div>
```

**`buildPreview` (push-list.ts:232-280)** — zachovat, ale použít jeho extrakční logiku pro e-commerce metadata badgy (místo plain textu).

### Metadata extrakce (z push.data)

```typescript
function buildPushMetadata(push: DataLayerPush): PushMetadata {
  const meta: PushMetadata = {};

  // E-commerce inline
  const ec = push.data['ecommerce'];
  if (ec && typeof ec === 'object') {
    const ecObj = ec as Record<string, unknown>;
    const currency = typeof ecObj['currency'] === 'string' ? ecObj['currency'] : '';
    const value = ecObj['value'];
    const items = Array.isArray(ecObj['items']) ? ecObj['items'] : [];
    const txId = ecObj['transaction_id'];
    if (value || txId || items.length) {
      meta.ecommerce = {
        currency,
        value: typeof value === 'number' ? value : undefined,
        txId: txId ? String(txId) : undefined,
        itemCount: items.length,
      };
    }
  }

  // Consent (čte _consentMatch cache nebo volá matcher)
  const consent = push._consentMatch ?? matchConsentToPush(push);
  if (consent.isViolation) {
    meta.consentViolation = consent.violatedCategory ?? 'consent';
  } else if (consent.status === 'no-consent') {
    meta.consentNoCmp = true;
  } else if (consent.status === 'partial') {
    meta.consentPartial = consent.deniedCategories;
  }

  // Korelace (už cached na push._correlatedCount)
  if (push._correlatedCount && push._correlatedCount > 0) {
    meta.correlation = push._correlatedCount;
  }

  // Diff (už cached na push._diffCount)
  if (push._diffCount !== undefined && push._diffCount > 0) {
    meta.diff = push._diffCount;
  }

  // Validation (z errors cache)
  const errors = getValidationErrors(push.id);
  const errCount = errors.filter((e) => e.severity === 'error').length;
  const warnCount = errors.filter((e) => e.severity === 'warning').length;
  if (errCount > 0) meta.validationErrors = errCount;
  if (warnCount > 0) meta.validationWarnings = warnCount;

  return meta;
}

interface PushMetadata {
  ecommerce?: { currency?: string; value?: number; txId?: string; itemCount: number };
  consentViolation?: string;
  consentNoCmp?: boolean;
  consentPartial?: string[];
  correlation?: number;
  diff?: number;
  validationErrors?: number;
  validationWarnings?: number;
}
```

### CSS (`styles/panel/datalayer/push-list.css`)

```css
.dl-push-row {
  position: relative;
  display: flex;
  gap: 0;
  padding: 0;
  border-bottom: 1px solid var(--border-subtle, var(--border));
  cursor: pointer;
  transition: background-color 80ms;
}
.dl-push-row:hover { background-color: var(--bg-1); }
.dl-push-row.active { background-color: var(--accent-muted); }

/* Levý barevný source pruh */
.dl-push-stripe {
  width: 3px;
  flex-shrink: 0;
  background: var(--source-color, var(--text-3));
}

.dl-push-content {
  flex: 1;
  padding: 6px 10px 6px 8px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

body.compact-rows .dl-push-content { padding: 2px 10px 2px 8px; gap: 0; }
body.compact-rows .dl-push-meta { display: none; }

.dl-push-header {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}
.dl-push-header .dl-push-badge {
  font-size: 9px;
  padding: 1px 5px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--source-color) 18%, transparent);
  color: var(--source-color);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.3px;
  flex-shrink: 0;
}
.dl-push-header .dl-push-event {
  font-weight: 600;
  color: var(--text-0);
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dl-push-header .dl-push-index {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-3);
  flex-shrink: 0;
}
.dl-push-header .dl-push-time {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-3);
  flex-shrink: 0;
  margin-left: auto;
}

.dl-push-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 10px;
  color: var(--text-2);
}
.dl-meta {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  white-space: nowrap;
  font-family: var(--font-mono);
}
.dl-meta-ec { color: var(--green); }
.dl-meta-consent-violation {
  background: rgba(239, 83, 80, 0.15);
  color: var(--red);
  padding: 1px 5px;
  border-radius: 3px;
  font-weight: 600;
}
.dl-meta-consent-no-cmp {
  color: var(--yellow);
}
.dl-meta-corr { color: var(--accent); opacity: 0.8; }
.dl-meta-diff { color: var(--yellow); opacity: 0.7; }
.dl-meta-valid-error { color: var(--red); font-weight: 600; }
.dl-meta-valid-warn { color: var(--yellow); }
```

### Acceptance criteria
- [ ] Push row má `.dl-push-stripe` (barevný levý pruh) s barvou ze `getSourceColor(push.source)`
- [ ] Push row má `.dl-push-header` (1. řádek): badge + event (tučně) + index + time
- [ ] Push row má `.dl-push-meta` (2. řádek): inline badgy s metadaty
- [ ] `.dl-push-preview` je odstraněn (nahrazen strukturou v `.dl-push-meta`)
- [ ] Compact mode (`body.compact-rows`) skryje `.dl-push-meta`
- [ ] E-commerce badge: `💰 EUR 128.00 · tx:#8843 · 3 items` (pouze pro e-commerce pushy)
- [ ] Consent violation: `🔴 analytics_storage denied` (červený background)
- [ ] Korelace: `3→ network` (accent barva)
- [ ] Validation: `✗ 3 errors` (červená), `⚠ 1 warning` (žlutá)
- [ ] Edge: push bez e-commerce → chybí e-commerce badge
- [ ] Edge: push bez validation errors → chybí validation badge
- [ ] Edge: compact mode → jen header, žádné meta

### Verification
- `npm run test -- push-list` (aktualizovat existující testy pro novou DOM strukturu)
- Manuální test: otevřít eshop s GA4, ověřit že purchase push má `💰 EUR · tx:#X · N items`

---

## A.2: Nav marker pro první page (bug fix)

### Scope
Opravit bug, kdy první page load nemá nav marker (zobrazí se až při první SPA navigaci).

### Anchor points

**`src/panel/controllers/datalayer-controller.ts`** — vložit initial marker při první interakci.

Aktuální flow:
1. Panel init → `initDatalayerController()`
2. Content script detekuje sources → `window.receiveDataLayerSources(sources, labels)`
3. Content script přehraje existující pushy → `window.receiveDataLayerPush(push)` × N
4. Při SPA navigaci → `window.insertDlNavMarker(url)`

**Oprava:** V `receiveDataLayerSources` nebo při prvním pushu vložit marker pro aktuální URL.

```typescript
// datalayer-controller.ts — přidat module-level flag
let _initialNavMarkerInserted = false;

window.receiveDataLayerSources = function (sources, labels) {
  // ... existující kód ...

  // Insert initial nav marker if not yet done
  if (!_initialNavMarkerInserted && sources.length > 0) {
    _initialNavMarkerInserted = true;
    // Get current URL from inspected page via chrome.devtools
    chrome.devtools.inspectedWindow.eval('location.href', (url: unknown) => {
      const currentUrl = typeof url === 'string' ? url : '';
      if (currentUrl) {
        window.insertDlNavMarker?.(currentUrl);
      }
    });
  }
};
```

**Alternativa (bez chrome.devtools.eval):** Použít první push timestamp + URL z message. Content script může poslat URL v `receiveDataLayerSources` payload.

### Acceptance criteria
- [ ] Při prvním otevření panelu (nebo první receiveDataLayerSources) se vloží nav marker s URL aktuální stránky
- [ ] Marker je vždy první entry v `dlState.all`
- [ ] `_initialNavMarkerInserted` flag brání duplicitním markerům
- [ ] Po `clearDataLayer()` se flag resetuje (pro další session)
- [ ] Edge: inspected page nedostupná (eval fail) → fallback na prázdný URL marker

### Verification
- Manuální test: otevřít panel, refreshnout stránku → první push by měl být pod nav markerem s URL

---

# Phase B: Intelligence Card

## B.1: Přejmenovat strip → card, 3-sloupcový grid

### Scope
Nahradit 1-řádkový intelligence strip 3-sloupcovou kartou s velkými ikonami a bold labels.

### Anchor points

**Rename souboru:**
- `src/panel/datalayer/components/intelligence-strip.ts` → `intelligence-card.ts`
- `styles/panel/datalayer/intelligence-strip.css` → `intelligence-card.css`
- `#dl-intelligence-strip` (panel.html:705) → `#dl-intelligence-card`

**Nový layout v `renderIntelligenceStrip` → `renderIntelligenceCard`:**

```typescript
export function renderIntelligenceCard(push: DataLayerPush): HTMLElement {
  const container = document.createElement('div');
  container.className = 'dl-intelligence-card';
  container.dataset['pushId'] = String(push.id);

  const intel = computeIntelligence(push);

  // Sloupec 1: Validation
  container.appendChild(renderValidationCell(intel.validation));

  // Sloupec 2: Consent
  container.appendChild(renderConsentCell(intel.consent));

  // Sloupec 3: Source
  container.appendChild(renderSourceCell(intel.source, push));

  return container;
}

function renderValidationCell(v: ValidationSummary): HTMLElement {
  const cell = document.createElement('div');
  cell.className = `dl-cell dl-cell-validation dl-validation-${v.status}`;

  const icon = document.createElement('div');
  icon.className = 'dl-cell-icon';
  icon.textContent = v.status === 'valid' ? '✅' : v.status === 'warning' ? '⚠️' : '❌';

  const label = document.createElement('div');
  label.className = 'dl-cell-label';
  label.textContent = v.status === 'valid' ? 'VALID' : v.status === 'warning' ? `${v.warningCount} WARN` : `${v.errorCount} ERR`;

  const detail = document.createElement('div');
  detail.className = 'dl-cell-detail';
  if (v.status === 'valid') {
    detail.textContent = 'GA4 schema';
  } else {
    const first = v.errors[0];
    detail.textContent = first ? first.checkMessage.slice(0, 30) : '';
  }

  cell.appendChild(icon);
  cell.appendChild(label);
  cell.appendChild(detail);
  if (v.status !== 'valid') {
    cell.style.cursor = 'pointer';
    cell.addEventListener('click', () => {
      const firstInvalid = document.querySelector('.dl-kv-key-invalid, .dl-kv-key-warning');
      firstInvalid?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }
  return cell;
}

// renderConsentCell — podobně, ale:
//   - status: granted/partial/denied/no-cmp/no-snapshot
//   - ikona: 🟢/🟡/🔴/○/…
//   - label: GRANTED/PARTIAL/DENIED/NO CMP/PENDING
//   - detail: CMP name nebo violated category

// renderSourceCell:
//   - ikona: 📡 (univerzální)
//   - label: GTM/SEGMENT/ADOBE/...
//   - detail: key count nebo vendor-specific
```

**Integrace v `push-detail.ts:138-142`:**
```typescript
// PŘED: document.getElementById('dl-intelligence-strip')
// PO:   document.getElementById('dl-intelligence-card')
const $intelCard = document.getElementById('dl-intelligence-card');
if ($intelCard) {
  $intelCard.innerHTML = '';
  $intelCard.appendChild(renderIntelligenceCard(push));
}
```

### CSS (`styles/panel/datalayer/intelligence-card.css`)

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
  background-color: var(--bg-2);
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
.dl-cell-consent.dl-consent-denied .dl-cell-label { color: var(--orange); }
.dl-cell-consent.dl-consent-no-cmp { background-color: rgba(251, 191, 36, 0.05); }
.dl-cell-consent.dl-consent-no-cmp .dl-cell-label { color: var(--yellow); }
.dl-cell-consent.dl-consent-violation { background-color: rgba(239, 83, 80, 0.12); }
.dl-cell-consent.dl-consent-violation .dl-cell-label { color: var(--red); }

/* Source — neutrální */
.dl-cell-source .dl-cell-label { color: var(--text-1); }

/* Responsive: na úzkých displejích collapse na 1 sloupec */
@media (max-width: 400px) {
  #dl-intelligence-card { grid-template-columns: 1fr; }
}

/* Hover/click */
.dl-cell[style*="pointer"] { transition: background-color 100ms; }
.dl-cell[style*="pointer"]:hover { background-color: var(--bg-hover); }
```

### Acceptance criteria
- [ ] `intelligence-card.ts` (přejmenováno ze `intelligence-strip.ts`) exportuje `renderIntelligenceCard`
- [ ] `#dl-intelligence-card` v panel.html má 3-sloupcový grid
- [ ] Sloupec 1 (Validation): ✅/⚠️/❌ ikona + `VALID`/`N WARN`/`N ERR` label + detail
- [ ] Sloupec 2 (Consent): 🟢/🟡/🔴 ikona + status label + CMP/violated category detail
- [ ] Sloupec 3 (Source): 📡 ikona + vendor label + key count/vendor-specific detail
- [ ] Cells mají min-height 64px (vizuálně prominentní)
- [ ] Error/violation mají barevné pozadí (rgba red/yellow)
- [ ] Klik na validation/error cell → scroll k prvnímu problematickému poli
- [ ] Responsive: na úzkých displejích (<400px) 1 sloupec
- [ ] Edge: consent `no-snapshot` (první push) → žlutý `PENDING` s `…` detail
- [ ] Edge: source bez insight → fallback `📡 GTM · N keys`

### Verification
- `npm run test -- intelligence-card` (přejmenovat existující testy)
- Manuální: otevřít GTM web, kliknout na push → viditelná 3-sloupcová karta nahoře

---

# Phase C: Alert Banner

## C.1: Validation/consent alert mezi pushy

### Scope
Nový `alert-banner.ts` component. Vloží se mezi pushy (jako nav marker) když jsou ve viditelných pushy validation errory nebo consent violations. Centralizuje chyby na jednom místě.

### Anchor points

**Nový soubor `src/panel/datalayer/components/alert-banner.ts`:**

```typescript
import type { DataLayerPush, ValidationResult } from '@/types/datalayer';
import { getValidationErrors } from '../state';
import { matchConsentToPush } from '../utils/consent-matcher';

export interface AlertBannerData {
  pushId: number;
  pushIndex: number;
  eventName: string;
  errors: ValidationResult[];
  consentViolation: string | null;
}

/**
 * Scan all visible pushes and return alert banners for any with errors or
 * consent violations. Called from flushPendingDlPushes after batch render.
 */
export function collectAlerts(pushes: DataLayerPush[]): AlertBannerData[] {
  const alerts: AlertBannerData[] = [];
  for (const push of pushes) {
    const errors = getValidationErrors(push.id);
    const errorCount = errors.filter((e) => e.severity === 'error').length;
    const consent = push._consentMatch ?? matchConsentToPush(push);

    if (errorCount === 0 && !consent.isViolation) continue;

    alerts.push({
      pushId: push.id,
      pushIndex: push.pushIndex,
      eventName: push._eventName ?? '(unnamed)',
      errors: errors.filter((e) => e.severity === 'error'),
      consentViolation: consent.isViolation ? consent.violatedCategory : null,
    });
  }
  return alerts;
}

export function renderAlertBanner(data: AlertBannerData): HTMLElement {
  const banner = document.createElement('div');
  banner.className = 'dl-alert-banner';
  banner.dataset['pushId'] = String(data.pushId);

  const header = document.createElement('div');
  header.className = 'dl-alert-header';
  const issueCount = data.errors.length + (data.consentViolation ? 1 : 0);
  header.textContent = `⚠ #${data.pushIndex} ${data.eventName} — ${issueCount} issue${issueCount !== 1 ? 's' : ''}`;

  const list = document.createElement('ul');
  list.className = 'dl-alert-list';
  for (const err of data.errors) {
    const li = document.createElement('li');
    li.textContent = `✗ ${err.checkMessage}`;
    list.appendChild(li);
  }
  if (data.consentViolation) {
    const li = document.createElement('li');
    li.className = 'dl-alert-consent';
    li.textContent = `🔴 Consent: ${data.consentViolation} denied`;
    list.appendChild(li);
  }

  banner.appendChild(header);
  banner.appendChild(list);

  banner.style.cursor = 'pointer';
  banner.addEventListener('click', () => {
    const row = document.querySelector(`.dl-push-row[data-id="${data.pushId}"]`);
    (row as HTMLElement)?.click();
  });

  return banner;
}
```

**Integrace v `flushPendingDlPushes` (`controller.ts:322-427`):**

Po vložení nových push rows do `$list`, zavolat `collectAlerts` na nové pushes a vložit bannery před každý problematický push.

**Zásah do DOM:** Bannery nelze snadno vložit "před" push row vždy (kvůli sortingu). Alternativní přístup: bannery vložit jako sticky alert na TOP push listu, který ukazuje celkový health:
```
┌──────────────────────────────────────────┐
│ ⚠ 3 pushes with issues (2 errors, 1 consent) │
│ Click to jump to first                    │
└──────────────────────────────────────────┘
```

**Jednodušší (sticky summary) přístup je lepší** — viz acceptance criteria níže.

### CSS (`styles/panel/datalayer/alert-banner.css`)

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
}
.dl-alert-summary:hover { background: rgba(239, 83, 80, 0.15); }
.dl-alert-summary-icon { font-size: 13px; }
.dl-alert-summary-count { font-family: var(--font-mono); }
.dl-alert-summary-hint {
  margin-left: auto;
  font-size: 10px;
  font-weight: 400;
  color: var(--text-2);
}
```

### Acceptance criteria
- [ ] Když některý z viditelných pushů má validation error nebo consent violation, zobrazí se sticky `.dl-alert-summary` na TOP push listu
- [ ] Text: `⚠ N pushes with issues (M errors, K consent)`
- [ ] Klik na summary → scroll k prvnímu problematickému pushu a vybere ho
- [ ] Když nejsou žádné chyby → summary chybí (ne prázdný pruh)
- [ ] Summary se aktualizuje při filtraci (jen viditelné pushy se počítají)
- [ ] Edge: 0 pushů → žádná summary
- [ ] Edge: pouze warnings (ne errors) → žlutá `⚠ N pushes with warnings`

### Verification
- Manuální test: nevalidní purchase push + consent violation → sticky summary nahoře

---

# Phase D: CONSENT karta v detailu

## D.1: ✅/❌ ikony v CONSENT kartě

### Scope
Rozšířit CONSENT kategorii v Push Data tabu o ✅/❌ ikony před hodnotami.

### Anchor points

**`src/panel/datalayer/components/push-detail.ts:527-565`** (Consent card override):

Aktuálně: cardEntries = `[['ad_storage', 'granted'], ['analytics_storage', 'denied'], ...]`

Nově: přidat ikonu jako prefix do value:
```typescript
const gcmValue = (status: 'granted' | 'denied') => `${status === 'granted' ? '✅' : '❌'} ${status}`;
```

Nebo lépe: rozšířit `renderKvRow` tak, aby akceptoval `valuePrefix` (emoji ikona).

**CSS (`styles/panel/datalayer/push-data-cards.css`):**

```css
/* CONSENT karta — barevný header */
.dl-category-card[data-category="consent"] {
  border-left: 3px solid var(--orange);
}
.dl-category-card[data-category="consent"] .dl-category-header {
  background: rgba(232, 113, 10, 0.08);
}
.dl-category-card[data-category="consent"] .dl-category-icon {
  color: var(--orange);
}

/* Denied hodnoty — červený highlight */
.dl-kv-row.dl-kv-denied .dl-kv-key {
  color: var(--red);
  font-weight: 600;
}
.dl-kv-row.dl-kv-denied .dl-kv-value {
  color: var(--red);
}
.dl-kv-row.dl-kv-denied::before {
  content: '❌';
  position: absolute;
  left: -16px;
}
.dl-kv-row.dl-kv-granted::before {
  content: '✅';
  position: absolute;
  left: -16px;
}
```

### Acceptance criteria
- [ ] CONSENT karta má `data-category="consent"` a `--orange` accent
- [ ] Header CONSENT karty má oranžový background tint
- [ ] Granted hodnoty mají `dl-kv-granted` class + `✅` prefix
- [ ] Denied hodnoty mají `dl-kv-denied` class + `❌` prefix + červená barva
- [ ] Edge: hodnota není granted/denied (např. timestamp) → bez ikony

### Verification
- `npm run test -- push-detail` (consent karta tests)

---

# Phase E: Diff Toggle + Empty State

## E.1: Diff toggle nahoru

### Scope
Přesunout Diff toggle checkbox z pod search baru nad karty (viditelnější).

### Acceptance criteria
- [ ] Diff toggle je v `.dl-push-search` row (vpravo od search inputu)
- [ ] Toggle má vizuální label "Show changes" (krátký text)
- [ ] Toggle OFF (default) → `.dl-kv-changed-badge` skryté
- [ ] Toggle ON → `.dl-kv-changed-badge` viditelné

---

## E.2: Empty state "Co je dataLayer?"

### Scope
Restrukturalizovat empty state o collapsible "Co je dataLayer?" + barevné source detection + tips.

### Anchor points
- `public/panel.html:639-682` (`#dl-empty-state`) — restrukturalizace
- `styles/panel/empty-state.css` — styly

### Acceptance criteria
- [ ] `<details class="es-explainer">` s "Co je dataLayer?" (default closed)
- [ ] Source detection pills: barevné puntíky (`● GTM`) místo textových statusů
- [ ] Tips sekce s 3 bullet points
- [ ] Feature karty zachovány (Monitor/Inspect/Validate)

---

# Implementation Order

1. **Phase A.2** (Nav marker fix) — nezávislý, quick win, okamžitě viditelný
2. **Phase A.1** (Push row redesign) — vizuální dopad, největší změna
3. **Phase B.1** (Intelligence card) — nahrazuje strip, velká vizuální změna
4. **Phase D.1** (CONSENT karta ikony) — malý vizuální dopad, závislé na Fázi 2
5. **Phase C.1** (Alert banner) — sticky summary, závislé na A.1
6. **Phase E.1** (Diff toggle) — vizuální přesun
7. **Phase E.2** (Empty state) — onboarding polish

**Každou fázi commitovat zvlášť.**

---

# Risks & Mitigations

| Risk | L | I | Mitigation |
|---|---|---|---|
| Push row redesign rozbije stávající testy (DOM selectors) | Vysoká | Střední | Aktualizovat testy pro novou DOM strukturu před commit |
| Intelligence card zabere moc místa na úzkých displejích | Střední | Střední | Responsive grid → 1 sloupec na <400px |
| Nav marker pro 1. page vyžaduje URL z inspected page | Nízká | Nízký | `chrome.devtools.inspectedWindow.eval('location.href')` s fallback |
| Alert summary konfliktuje s existující filter bar | Nízká | Nízký | Sticky na top s vyšším z-index než filter bar |
| Compact mode skryje metadata | Nízká | Nízký | Explicitně testovat compact mode |

---

# Handoff to Implementation

## Pre-conditions
- Čistý working tree nebo explicitně oddělené pre-existující změny
- `npm run test` baseline prochází
- `npm run build` exit 0

## Post-conditions (definition of done)
- [ ] Push row: 2-řádkový, barevný stripe, metadata badgy
- [ ] Intelligence card: 3-sloupcový grid, velké ikony
- [ ] Alert banner: sticky summary na top push listu
- [ ] CONSENT karta: ✅/❌ ikony, oranžový accent
- [ ] Nav marker: vždy přítomen (i první page)
- [ ] Diff toggle: přesunut do search row
- [ ] Empty state: collapsible + barevné sources + tips
- [ ] Všechny existující testy procházejí
- [ ] `npm run build` exit 0
- [ ] `npm run lint` čistý

## Verification matrix

| Fáze | Test command | Manuální test |
|---|---|---|
| A.1 Push row | `npm run test -- push-list` | GA4 eshop purchase push |
| A.2 Nav marker | (žádné testy, manual) | Refresh stránky → první push pod markerem |
| B.1 Intelligence card | `npm run test -- intelligence-card` | Klik na push → 3-sloupcová karta |
| C.1 Alert banner | `npm run test -- alert-banner` | Nevalidní push → sticky summary |
| D.1 CONSENT ikony | `npm run test -- push-detail` | OneTrust web, denied category |
| E.1 Diff toggle | (žádné testy) | Toggle ON/OFF v Overview |
| E.2 Empty state | (žádné testy) | Otevřít panel bez GTM |
