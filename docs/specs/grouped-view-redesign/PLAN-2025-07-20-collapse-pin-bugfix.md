# Implementation Plan: Grouped View — Collapse + Pin Bugfix

> **Vznik**: 2025-07-20 — regresní bugy odhalené při manuálním testování po dokončení SPEC.md Fáze 1–4
> **Scope**: 2 bugy, 2-řádkové fixy + regresní testy
> **Agent**: code-implementer

---

## Scope

Dva bugy v Grouped view odhalené po dokončení implementace `docs/specs/grouped-view-redesign/SPEC.md`:

1. **Collapse neskrývá children** — moje regrese z Phase 2 (metadata panel rozbil CSS adjacent sibling combinator)
2. **Pin nefunguje v Grouped view** — pre-existující bug, projevil se až když Grouped view začal zobrazovat řádky (po Phase 1 fixu)

---

## Files Affected

| File | Change | New/Modified |
|---|---|---|
| `styles/panel/views/grouped.css` | CSS selektor `+` → `~` + přidat metadata panel do collapse pravidla | Modified |
| `src/panel/views/pinned-view.ts` | Přesunout pin click handler z `DOM.list` na `DOM.list?.parentElement` (`#list-pane`) | Modified |
| `tests/panel/views/grouped-view.test.ts` | +1 regresní test: DOM struktura pro CSS sibling combinator | Modified |
| `tests/panel/views/pinned-view.test.ts` | +1 regresní test: pin klik z grouped kontejneru projde handlerem | Modified |

---

## BUG 1: Collapse neskrývá children (regrese Phase 2)

### Root Cause

CSS pravidlo v `styles/panel/views/grouped.css:213` používá **adjacent sibling combinator** (`+`):

```css
.group-header.collapsed + .group-children {
  display: none;
}
```

Tento selektor vyžaduje, aby `.group-children` bylo **bezprostředním dalším sourozencem** `.group-header`. V Phase 2 (`grouped-view.ts:430-435`) jsem mezi ně vložil metadata panel:

```js
wrap.appendChild(header);           // .group-header
wrap.appendChild(panel);            // .group-metadata-panel  ← PRVEK MEZI NIMI
wrap.appendChild(children);          // .group-children        ← už NENÍ adjacent
```

Výsledná DOM struktura:

```
.group-wrap
  ├── .group-header          ← .collapsed třída
  ├── .group-metadata-panel  ← ruší adjacenci
  └── .group-children        ← + selektor nic nematchuje
```

### Fix

**Anchor**: `styles/panel/views/grouped.css:211-214`

Nahradit adjacent sibling combinator (`+`) za general sibling combinator (`~`) a přidat metadata panel do skrývaných elementů:

```css
/* PŮVODNÍ (řádek 211-214): */
/* Sibling combinator: the children block is the next sibling of the header.
   When the header has .collapsed, hide the children block entirely. */
.group-header.collapsed + .group-children {
  display: none;
}

/* NOVÉ: */
/* General sibling combinator: when the header has .collapsed, hide both
   the children block AND the metadata panel. The `~` selector matches any
   sibling after .group-header (not just the immediately-adjacent one),
   which is required because .group-metadata-panel sits between header and
   children in the DOM (added in Phase 2). */
.group-header.collapsed ~ .group-children,
.group-header.collapsed ~ .group-metadata-panel {
  display: none;
}
```

### Acceptance Criteria

- [ ] Klik na group header skryje `.group-children` (rows zmizí)
- [ ] Klik na group header skryje `.group-metadata-panel` (i když byl otevřený)
- [ ] "Expand all" tlačítko obnoví viditelnost všech children + metadata panelů
- [ ] "Collapse all" tlačítko skryje všechny children + metadata panely

### Edge Cases

- Metadata panel je otevřený (`.metadata-open`) a uživatel klikne na header → panel se musí skrýt taky (je '~ sibling)
- Group je violation (`.group-violation`) → border-left zůstává viditelný i při collapse (to je správně — border je na `.group-wrap`, ne na children)

### Proč to testy nechytily

JSDOM nepočítá CSS layout — `display: none` přes CSS selektory není v JSDOM testovatelné. Test `header click toggles .collapsed class` ověřuje jen přítomnost třídy na elementu, ne vizuální efekt.

### Regresní test

JSDOM nemůže testovat CSS aplikaci, ale může testovat **DOM strukturu** — že `.group-children` a `.group-metadata-panel` jsou siblings `.group-header` uvnitř `.group-wrap` (což je precondition pro `~` selektor):

```typescript
// tests/panel/views/grouped-view.test.ts
it('group-header, group-metadata-panel, and group-children are siblings inside group-wrap', async () => {
  // This test guards against regressions where an intermediary element
  // breaks the CSS general-sibling (~) collapse rule. JSDOM can't compute
  // CSS display:none, but it CAN verify the DOM order that the selector
  // depends on.
  const { GroupedView } = await loadGroupedView();
  mockState.allRequests.push(makeRequest({ provider: 'GA4' }));
  mockState.filteredIds = new Set(mockState.allRequests.map((r) => String(r.id)));

  const view = new GroupedView();
  view.activate();

  const wrap = document.querySelector<HTMLElement>('.group-wrap');
  expect(wrap).not.toBeNull();

  const children = wrap!.children;
  // Expected order: [0]=.group-header, [1]=.group-metadata-panel, [2]=.group-children
  expect(children[0].classList.contains('group-header')).toBe(true);
  expect(children[1].classList.contains('group-metadata-panel')).toBe(true);
  expect(children[2].classList.contains('group-children')).toBe(true);

  // All three must be DIRECT children of .group-wrap (siblings of each other)
  // for the ~ combinator to work.
  expect(children.length).toBe(3);
});
```

---

## BUG 2: Pin nefunguje v Grouped view (pre-existující)

### Root Cause

Pin click handler je navázán na `DOM.list` (= `#request-list`) v `src/panel/views/pinned-view.ts:319`:

```js
DOM.list?.addEventListener('click', _onPinButtonClick, true);
```

V Grouped view jsou řádky v `#grouped-list-container`, ne v `#request-list`. Klik na `.pin-btn` v grouped kontejneru probublá přes `#grouped-list-container` → `#list-pane`, ale **nikdy neprojde přes `#request-list`**. Handler se nevolá.

DOM hierarchie:

```
#list-pane
  ├── #request-list              ← PIN HANDLER ZDE (capture phase)
  │   └── (skryté when Grouped active)
  ├── #grouped-list-container    ← ŘÁDKY ZDE — handler nezachytí
  │   └── .group-children
  │       └── .req-row
  │           └── .pin-btn       ← klik sem → handler se NEspustí
  └── #pinned-list               ← Pinned rows zde
```

### Fix

**Anchor**: `src/panel/views/pinned-view.ts:319`

Přesunout handler z `DOM.list` na `DOM.list?.parentElement` (`#list-pane`), který je společným rodičem všech view kontejnerů:

```typescript
// PŮVODNÍ (řádek 319):
DOM.list?.addEventListener('click', _onPinButtonClick, true);

// NOVÉ:
// Attach to #list-pane (parent of #request-list, #grouped-list-container,
// #pinned-list) so pin clicks are caught from ALL view modes, not just
// Stream. The handler uses capture phase + stopPropagation() to preempt
// the bubble-phase row-selection handler — this works regardless of which
// child container the click originated from, as long as #list-pane is an
// ancestor (which it is for every view mode).
const listPane = DOM.list?.parentElement;
listPane?.addEventListener('click', _onPinButtonClick, true);
```

### Acceptance Criteria

- [ ] Klik na `.pin-btn` v Grouped view pinuje request do Pinned store
- [ ] Klik na `.pin-btn` v Grouped view přidá `.is-pinned` třídu na row
- [ ] Klik na `.pin-btn` v Grouped view updatuje `#pinned-badge` v navbaru
- [ ] Klik na `.pin-btn` v Stream view stále funguje (žádná regrese)
- [ ] Klik na `.pin-btn` v Pinned view (na už pinovaném řádku) odpinuje
- [ ] Po přepnutí do Pinned view je pinovaný request viditelný

### Edge Cases

- Stack view nemá `.pin-btn` (renderuje `.stack-node`, ne `.req-row`) — handler je safe, `closest('.pin-btn')` vrátí null
- `#list-pane` nemusí existovat (null check přes `?.`)
- Handler používá capture phase + `e.stopPropagation()` — to zabrání row-selection handleru (bubble phase) nezávisle na tom, na jakém container je navázán, protože `#list-pane` je ancestor všech view containerů

### Proč to funguje

`_onPinButtonClick` v capture fázi:
1. `closest('.pin-btn')` — najde pin button bez ohledu na to, ve kterém view containeru je
2. `e.stopPropagation()` — zablokuje row-selection handler (bubble fáze v `toolbar-controller.ts`)
3. `state.getRequest(id)` — najde request data bez ohledu na view

Jediný důvod, proč to nefungovalo, je že handler byl na špatném DOM elementu.

### Regresní test

```typescript
// tests/panel/views/pinned-view.test.ts
// Přidat do existujícího describe('PinnedView', ...) bloku.
// Test simuluje full DOM hierarchii: #list-pane > {#request-list, #grouped-list-container}
// a ověřuje, že pin klik z grouped kontejneru projde handlerem.

it('pin button click from Grouped view container reaches the handler', async () => {
  // Setup: #list-pane as the common parent (matches production DOM)
  document.body.innerHTML = `
    <div id="list-pane">
      <div id="request-list"></div>
    </div>
  `;
  // ... setup pinnedStore mock, inject a request into state ...
  // ... create a .req-row with .pin-btn INSIDE a #grouped-list-container
  //     (NOT inside #request-list) ...
  // ... click the .pin-btn ...
  // ... assert pinnedStore.pin() was called ...
});
```

**Poznámka pro implementera**: Tento test vyžaduje mock `pinnedStore` a `state.getRequest()`. Podívej se na existující test infrastrukturu v `pinned-view.test.ts` — funkce `injectStore()` a `setupPanelDOM()`. Pokud je mockování příliš složité, alternativou je integration test, který ověří že po kliku na `.pin-btn` v `#grouped-list-container` se `#pinned-badge` updatuje.

---

## Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| `~` selektor skryje i jiné siblings, které nechceme skrýt | Low | Low | `.group-wrap` obsahuje jen 3 děti: header, panel, children. Žádné jiné siblings. Ověřeno v testu. |
| Přesun handleru na `#list-pane` zachytí i kliky z Pinned view | Low | None | `_onPinButtonClick` kontroluje `.is-pinned` třídu — na už pinovaném řádku odpinuje. To je správné chování. |
| Přesun handleru zachytí kliky ze Stack view | Low | None | Stack view renderuje `.stack-node`, ne `.req-row`. `closest('.pin-btn')` vrátí null. |
| `DOM.list?.parentElement` je null při testu | Low | Low | Volitelné řetězení (`?.`) — handler se nezaregistruje, ale nekleskne. |

---

## Handoff to Implementation

- **Agent**: code-implementer
- **Plan path**: `docs/specs/grouped-view-redesign/PLAN-2025-07-20-collapse-pin-bugfix.md` (tento soubor)
- **Pre-conditions**: SPEC.md Fáze 1–4 implementovány (Grouped view zobrazuje řádky)
- **Post-conditions**: Collapse skrývá children + metadata panel; Pin funguje ze všech view modes
- **Verification**:
  1. `npm run test` — všech 129+ test files zelených včetně 2 nových regresních
  2. `npm run lint` — čistý
  3. Manuální test v Chrome DevTools:
     - Otevři Grouped view → klikni pin na libovolném řádku → přepni na Pinned view → řádek tam je
     - Otevři Grouped view → klikni na group header → children zmizí
     - Otevři Grouped view → otevři metadata panel (ⓘ) → klikni na group header → metadata i children zmizí

---

## Quality Checklist (spec-quality-checklist)

**Q1 (Anchor clarity)**: ✅ `grouped.css:213`, `pinned-view.ts:319`. Konkrétní selektory a řádky.

**Q2 (Pattern completeness)**: ✅ Audited:
- CSS: Jediné místo s `+ .group-children` je řádek 213. Žádné jiné adjacent combinatory pro collapse v grouped.css.
- Pin handler: Jediná registrace je `pinned-view.ts:319`. Stack view nemá `.pin-btn` (ověřeno — renderuje `.stack-node`).

**Q3 (Reality check)**: ✅ Obě root causes verifikovány čtením kódu:
- `grouped.css:213` skutečně obsahuje `+` (adjacent), ne `~`
- `pinned-view.ts:319` skutečně cílí na `DOM.list` (= `#request-list`)
- `DOM.list` je definován v `dom.ts:219-221` jako `$('request-list')`

**Q4 (Implementability)**: ✅ Každý bug fix má: root cause, přesnou změnu, acceptance criteria, edge cases, regresní test návrh.
