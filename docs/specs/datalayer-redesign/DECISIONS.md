---

## DECISIONS (konsolidováno 2025-07-21)

Tato sekce zaznamenává finální rozhodnutí z diskuse s majitelem. Mění priority a
sequencing oproti původnímu návrhu výše.

### Strategie: Differentiate (Depth Over Breadth)
Nesoutěžíme s EventWatcherem na šířce (500+ providers). Posilujeme hloubku:
multi-source DL depth, consent intelligence, GA4 validace, source-aware insights.
TagDragon = "nejhlubší multi-source dataLayer debugger".

### Priority Differentiators (3)
1. **Consent detekce + violation** — GDPR high-value, EventWatcher headline parity
2. **GA4 schema validace** — JEDINÁ oblast, kde BEATNEŠ EventWatcher (nemá validaci)
3. **Source-specific insights** — vendor-specific intelligence (Segment destinations, GTM container)

### Persona: Progressive Disclosure
Default pohled jednoduchý pro juniora, hloubka na vyžádání pro seniora. 3 úrovně:
Scan (traffic-light badges) → Understand (detail) → Verify (validation/consent).

### Scope: Big Rebuild (multi-sprint)
Fond pro fundamentální redesign. Ne quick-wins, ale strukturované fáze.

### GA4 Rules Severity: Differentiated
- **Required params** (items[], transaction_id, value, currency) = `error` (červený)
- **Recommended params** (item_brand, item_category2) = `warning` (žlutý)

### Web bez CMP: Yellow Warning
Intelligence strip: žlutý badge "No CMP detected". Push row: žádný consent badge
(ticho). Racionále: EEA weby potřebují vědět, že consent chybí. US weby to mohou
ignorovat, ale žlutý badge je mírný, ne agresivní.

### Implementation Sequencing: Validation-First
**Změna oproti původnímu návrhu.** GA4 schema validace jako úplně první showcase
(i před consentem). Racionále: je to jediná oblast, kde BEATNEŠ EventWatcher, takže
marketing-wise nejsilnější jako první release. Consent (Fáze 2) a UX konsolidace
(Fáze 3) následují.

**Resekvenované fáze:**
1. **GA4 Validation + Intelligence strip skeleton** (PLAN hotový: `PLAN-2025-07-21.md`)
2. **Consent Intelligence** (Smart Hybrid, badge, CONSENT kategorie)
3. **UX konsolidace** (5→3 taby, Diff toggle, Network rename)
4. **Depth differentiátory** (consent violation, source insights, onboarding)

### Consent Snapshot Strategie: Smart Hybrid (architect-decide → doporučeno)
**Rozhodnutí architekta** (user delegated via "architect-decide"):

**Smart Hybrid** kombinuje 2 mechanismy:

1. **Event-driven (primární):** Content script hook už zachytává pushy. Když
   detekuje consent signály v pushu (`ad_storage`, `analytics_storage`,
   `ad_user_data`, `ad_personalization`, nebo `consent` objekt), pošle
   `receiveConsentUpdate` message do panelu. Okamžitá aktualizace.

2. **Poll fallback (sekundární):** Panel polluje `GET_CONSENT_DATA_SCRIPT` přes
   `chrome.devtools.inspectedWindow.eval` jednou za **10s** (ne 5s — mírná
   nepřesnost, ale výkonnostně levnější). Pro weby, co consent do dataLayeru
   nedávají.

**Consent Snapshot Service** (nový `src/panel/datalayer/consent-snapshot.ts`):
- Store: timestamped snapshots (`{ snapshot: ConsentSnapshot, ts: number }[]`)
- Query: `getConsentAtTimestamp(ts)` — najde nejbližší předchozí snapshot
- Matching: při renderování pushu se vezme snapshot platný v momentě push timestamp

**Proč ne poll-every (možnost C z otázky):** Eval na každý push by mohl zpomalit
panel při high-traffic stránkách (SPA s mnoha pushy). Hybrid je lepší kompromis.

**Proč ne event-only (možnost B):** Mnoho webů (zejména s Meta Pixel, TikTok)
nedává consent do dataLayeru — tam bychom měli prázdné consent info. Poll fallback
to řeší.

### AI Insights: Budoucnost (BYOK)
EventWatcher má AI insights (BYOK model s Claude/GPT/Gemini). TagDragon to plánuje
jako **budoucí fázi** (mimo tento spec). BYOK = user dodá vlastní API klíč,
privacy-first, data jde přímo do provideru. Hodnota: "vysvětlit mi tento push plain
English". Long-term roadmap item, ne tento redesign.
