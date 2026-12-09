# Decisions: DataLayer Service

> Konsolidováno po Q&A s majitelem. Tato rozhodnutí mění priority a detaily
> oproti původnímu `SPEC.md` (kde jsou zachována jako „Open Questions"
> s doporučeními). Tam, kde se rozhodnutí liší od doporučení, je to níže
> explicitně vyznačeno.

---

## 0. Strategický směr: Hybrid (B+A core, C Phase 7+) — EXPLICITNĚ POTVRZENO

**Rozhodnutí:** Uživatel explicitně potvrdil Hybrid approach.

- **Jádro:** Approach B (QA & Reporting Hub) — session persistence,
  ticket-ready export, dual persona mode. To je „killer feature" s virální smyčkou.
- **Hloubka:** Approach A (Developer Power Tool) — diff timeline, multi-session
  comparison. Přirozeně navazuje na session persistence (B).
- **Budoucnost:** Approach C (Intelligence Platform) — AI insights (BYOK),
  proactive detection. Phase 7+, mimo core roadmapu.

**Důvod:** Decision matrix ukázal B jako nejvyšší Impact (5/5) i Strategic Fit
(5/5). Ticket-ready report = hlavní důvod, proč analytik řekne kolegovi
„nainstaluj si TagDragon, pošlu ti report". Hybrid dává smysl, protože A (diff
timeline) a B (session persistence) se přirozeně doplňují.

**Procesní poznámka:** Původně architekt předložil 7 Open Questions, které všechny
předpokládaly Hybrid směr, aniž by uživatel explicitně volil approach. Na
upozornění uživatele byla dodatečně položena explicitní volba — Hybrid potvrzen.
(Viz Q6 v `spec-quality-checklist` skillu.)

---

## 1. Session Auto-Save: Explicitní save (+ opt-in auto-save last)

**Rozhodnutí:** Uživatel klikne „Save Session" když chce. Žádná data se
neukládají bez jeho vědomí.

**Doplňující:** Setting „auto-save last session" jako opt-in (default OFF).
Když je zapnutý, poslední session zůstane k dispozici i po reload DevTools
(„recover your last session"), ale nezaplňuje storage historií.

**Důvod:** Privacy-first. Uživatel má plnou kontrolu nad tím, co extension
persistuje. Auto-save by zahlcoval storage a vyžadoval komplexní cleanup.

**Vliv na architekturu:** Session store (`session-store.ts`) má `saveSession()`
volanou explicitně. Žádný background auto-save worker.

---

## 2. Session Sharing: File export/import (Phase 1)

**Rozhodnutí:** Phase 1 = file export/import (.json pro session, .md pro report,
.csv pro e-commerce tables). URL sharing = budoucnost (až po validaci adoption).

**Důvod:** Plně offline, žádný backend, žádný privacy risk (data nikdy
neopustí stroj uživatele mimo soubor, který si sám sdílí). URL sharing vyžaduje
compression + privacy review + potenciálně shortlink service — zbytečná
komplexita pro Phase 1.

**Vliv na architekturu:** Export pipeline (`session-export.ts`) generuje soubory.
Import (`session-import.ts`) čte .json zpět. Žádné API volání.

---

## 3. QA Mode: Filtered view na stejná data

**Rozhodnutí:** QA mode = stejná komponenta, ale skryje raw JSON, ukáže jen
traffic-light badges + health summary + export. Není to oddělené UI.

**Důvod:** Poloviční maintenance cost. Konzistentní data (QA vidí přesně to,
co Developer). Odstranění rizika, že dva mody ukazují rozdílné výsledky
(debugging noční můra).

**Vliv na architekturu:** `persona-mode.ts` nastavuje flag. Komponenty
kontrolují flag a podmíněně renderují detailní vs. zjednodušené pohledy.
Žádné duplikátní komponenty.

---

## 4. Telemetrie: Opt-in, anonymní, od Phase 2

**Rozhodnutí:** Při prvním exportu se zeptáme „Poslat anonymní usage stat?".
Sbíráme jen: feature usage counts (kolik exportů, kolik session save), session
duration, počet detekovaných zdrojů. **Žádná data z dataLayeru.**

**Důvod:** Bez telemetrie nemůžeme měřit success metrics (WAU, export usage %).
Ale privacy-first extenze nesmí odesílat data bez souhlasu. Opt-in při přirozeném
momentu (export) = nejméně rušivé.

**Vliv na architekturu:** Telemetry service (`src/panel/session/telemetry.ts`)
v Phase 2. Event counter (in-memory) + batch send. Žádné PII. Endpoint přes
extension privacy policy.

---

## 5. AI Insights (BYOK): Phase 7+ (až po core service)

**Rozhodnutí:** AI insights necháme na později. Nejdřív session persistence +
reporting + reconciliation + consent timeline + dual persona.

**Důvod:** Náš moat je hloubka + workflow, ne AI. EventWatcher má AI, ale ne
validaci ani korelaci. BYOK = friction (user musí dodat API key), hallucination
risk, prompt engineering maintenance. Risk: EventWatcher mezitím získá náskup
v AI — ale parity není naším cílem, differentiace ano.

**Vliv na architekturu:** Roadmapa zůstává 6-fázová (Phase 1-6). AI = Phase 7+,
mimo tento spec.

---

## 6. Monetizace: Vše zdarma (free moat builder)

**Rozhodnutí:** Phase 1-5 (celá core service) zdarma. Žádný paywall, žádné tier
omezení.

**Důvod:** Cílem je adoption a virální smyčka přes reporty (každý report =
TagDragon exposure). Pro features (scheduled audits, team sharing, API access,
multi-session comparison across environments) = až po validaci traction.

**Vliv na architekturu:** Žádná license/tier logika v kódu. Vše plně přístupné.
Protier = budoucí rozhodnutí na základě reálných usage dat z telemetrie (#4).

---

## 7. PII Redaction: Vždy redact v e-commerce polích ⚠️ ROZDÍL OD DOPORUČENÍ

**Rozhodnutí (odlišné od doporučení v SPEC.md):** Automaticky redact známé PII
pole **pouze v e-commerce datech** (email, phone, customer_id, user_email,
billing_email). Ostatní data nechat syrová. Bez checkboxu — chová se automaticky.

**SPEC.md doporučil:** Opt-in „Redact PII" checkbox, default ON.

**Proč uživatel zvolil jinak:** Kompromis mezi safety a použitelností.
E-commerce PII (email, telefon kupce) je největší privacy risk při sdílení
reportu. Ostatní data (user_id, session_id) jsou méně senzitivní a ruční
redaction by byla friction.

**Vliv na architekturu:** `session-export.ts` má PII field whitelist:
```typescript
const PII_ECOMMERCE_FIELDS = new Set([
  'email', 'user_email', 'billing_email', 'customer_email',
  'phone', 'customer_phone', 'telephone',
  'customer_id',  // pokud v e-commerce kontextu
]);
```
Redakce se aplikuje jen na hodnoty pod `ecommerce.*` cestami. Ostatní klíče
(user_id na root level) zůstávají syrové. V export modalu: tooltip „E-commerce
PII fields auto-redacted for privacy."

**Edge case:** Pokud user chce redactnout i user_id na root level, může to udělat
manuálně před sdílením (copy-paste edit). Nebo budoucnost: pokročilý „Custom
redaction" setting.

---

## Shrnutí vlivu na Roadmapu

| Fáze | Rozhodnutí vliv |
|---|---|
| Phase 1: Session Persistence | Explicit save, file export, auto-redact e-commerce PII |
| Phase 2: Structured Reporting | Opt-in telemetry hookup, Markdown + PII redaction |
| Phase 3: E-commerce Reconciliation | PII whitelist pro items[] |
| Phase 4: Consent Timeline | — (nezávislé) |
| Phase 5: Dual Persona Mode | Filtered view, ne oddělené komponenty |
| Phase 6: Multi-Session Comparison | File import pro comparison |
| Phase 7+: AI Insights | Mimo scope (future) |

---

## Další krok

Po potvrzení těchto rozhodnutí vytvořit detailní implementation plan
`docs/specs/datalayer-service/PLAN-YYYY-MM-DD.md` pro **Phase 1: Session
Persistence Foundation** s přesnými anchors, acceptance criteria a PII
redaction specifikací.
