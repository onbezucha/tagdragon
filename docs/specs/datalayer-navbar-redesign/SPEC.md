# Spec: DataLayer Navbar Redesign

> **Status**: FINÁLNÍ — v3.2 „Quiet Pass", `PLAN-2026-09-24.md` aktualizován pro code-implementer.
> **Vizuální source of truth**: `mockup-v3.2.html` (celý panel, interaktivní, quiet-pass verze)
> **Archiv**: `mockup.html` (v1), `mockup-v2.html` (v2), `mockup-v3.html` (v3), `mockup-v3.1.html` (v3.1 před noise audit)
> **Created**: 2026-09-24 · **Finalized**: 2026-09-24 (v3.2)

## Problem Statement

DataLayer tab navbar (unified toolbar 3 řádky + status bar ~112px):

1. **Nejasné rozdělení funkcí** — Row 1 míchá session akce, site-kontext i app-konfiguraci bez odstupu.
2. **DL feature gap** — DL toolbar má jen filtr + 2 bezpopiskové ikonky (Network má view módy).
3. **Cizí kontext v Row 3** — network providery i v DL tabu; DL zdroje bez pilulek.
4. **Chybí quick filtry** — validační chyby se nikde nezobrazují v chrome.
5. **Detail pane nepropojený** — korelace push→request bez UI cesty; validace bez kódů pravidel.

## Historie iterací

| Verze | Koncept | Osud |
|---|---|---|
| v1 | A/B/C: kebab komprese / clustery / unified bar | Zamítnuto — „ani jeden ideální" |
| v2 | Split Chrome: přerozdělení funkcí | Zamítnuto — ubralo funkce z dohledu, chyběl detail panel |
| v3 | Complete Contextual: nic nezmizelo, additive | Schváleno jako baseline |
| v3.1 | v3 + 9 rozhodnutí (chips vč. PII, search, read-only pill…) | Schváleno, ale při auditu hustoty nalezen šum |
| **v3.2** | **Quiet Pass: −5 šumových prvků, 0 ztracených informací** | **Finál** |

## Finální design (v3.2)

Základ = v3.1 (Live/Pause pilulka s readonly stavem · 5 chips Issues/E-commerce/Consent/Changed/PII · DL source pilulky toggle · search-in-history · Export JSON/CSV menu · Fired by pod Validation · degradace ≤620/≤500/≤400px).

**Quiet Pass opravy šumu:**
1. **Jedna ⚠ jednotka všude** — tab badge ⚠N = **počet pushů s issues** (stejná metrika jako chip Issues i řádkové badge; v3.1 míchala pushes × jednotlivé chyby). Detailní breakdown (✗x ⚠y ✓z) jen ve validaci detaile.
2. **Status bar dieta** — jen `N pushes` (+ `Showing X of N` při aktivním filtru), Abs toggle, shortcut hint. Segmenty ⚠/e-commerce/sources zrušeny (duplikovaly chips/pilulky na téže obrazovce). *Pozn.: Network status bar (size/avg) zůstává beze změny.*
3. **Fired by = 1 kompaktní řádek** v Overview („GA4 · g/collect… +1 další → Network") — plná tabulka korelací žije výhradně v Network pane detaile (žádná duplikace na dvou místech).
4. **Row 3 bez textu** — žádný label „Sources", žádný permanentní hint; tooltip na hover (konzistence s Network Row 3).
5. **PII 2× místo 3×** — chip (filtr) + řádkový badge (sken) zůstávají; anotace hodnoty jen `(masked)` (bez „· PII").

**Datová konzistence mockupu**: 7 pushů = pilulky 3+1+1+1+1 · Issues 3 = badge ⚠3 = 3 řádky · PII 2 = 2 řádky · E-com 2 = 2 řádky.

**Záměrná hustota (obhájeno, zůstává)**: počty na chips · badge na řádcích · meta linka řádků · validační kódy + ✓passed · kompletní Row 1 · shortcut hint ve status baru.

## Rozhodnutí uživatele (9/9 + quiet pass, 2026-09-24)

| # | Otázka | Rozhodnutí |
|---|---|---|
| Q1 | Live + Pause | Sloučit do pilulky |
| Q2 | Chips sada | Všech 5 vč. PII |
| Q3 | DL source pilulky | Toggle hide/show |
| Q4 | Search-in-history | Phase 1 |
| Q5 | Tab badge | Errors + warnings (per push) |
| Q6 | „Fired by" pozice | Pod Validation |
| Q7 | Read-only | Pilulka místo Live (banner zaniká) |
| Q8 | DL export | JSON + CSV menu |
| Q9 | PII detekce | Nová `pii-detect.ts` |
| Q10 | Vizualizační šum | Quiet Pass (5 oprav výše) |

## Klíčová zjištění z kódu (verified 2026-09-24)

- `correlation.ts:findCorrelatedRequests()` + `renderCorrelation()` existují — Forward korelace reuse pro Fired by i Network pane.
- `reverse-correlation.ts` je opačný směr (request→push) — nemíchat.
- PII v kódu neexistuje → nová `pii-detect.ts` (whitelist email/phone/name/user_id/address; `item_name`/`price` NEmatchují).
- `dlState._sourceCountMap` + `getDlSourceCount()` ready pro pilulky; `SOURCE_LABELS`/`SOURCE_DESCRIPTIONS` pro labely/tooltips.
- `updateDlStatusBar()` už umí „Showing X of N" — status bar dieta = hlavně PŘIDAT NIC (jen drop plánované segmenty).
- F1 lesson: nové popovery (export menu, history search) → `isAnyPopoverOpen()` + Esc sekvence + outside-click.

## Handoff

- **Implementace**: `PLAN-2026-09-24.md` (5 fází, AC, rizika) → code-implementer.
- **Vizuál 1:1**: `mockup-v3.2.html` — implementovat řady 34/36/30/26px (mockup má +2px pro čitelnost prezentace).
