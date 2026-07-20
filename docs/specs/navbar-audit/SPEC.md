# Spec: Navbar Audit & Fixes

> **Stav**: Exploration + confirmed direction → připraveno k implementaci
> **Datum**: 2025-01-XX
> **Rozsah**: Kompletní audit navbaru (Row 1–3) + bugfix specifikace

---

## Problem Statement

Navbar TagDragonu obsahuje několik nefunkčních prvků a nedůsledností, které
degradují UX. Tři hlavní problémové oblasti:

1. **Empty state se ukazuje i když tam jsou hity** — při přepnutí Stream →
   Stack/Pinned/Grouped → Stream se znovu objeví uvítací hláška "Open any page
   with GA4…" i když request list obsahuje rows.
2. **Theme switcher nefunguje** — klik na ikonku slunce/měsíce v navbaru nic
   nedělá, klávesa T taky ne. Funguje pouze checkbox v Settings popoveru.
3. **DataLayer Stream/Tree/Stack switcher je mrtvé UI** — tlačítka v HTML
   existují, vizuálně reagují, ale nemají žádnou JS obsluhu.

---

## Target Users / Stakeholders

- **End users** (marketing analytici, tag managerové) — chtějí spolehlivé
  přepínání view-modes a funkční theme switcher
- **Udržba** — konzistentní architektura view-mode systému usnadňuje přidávání
  nových pohledů

---

## Root Cause Analysis

### BUG 1: Empty state zombie při view-mode přepnutí

**Root cause**: `StreamView` je "pasivní" view mode — nemá žádnou `activate()`
logiku. Ostatní view modes (`PinnedView`, `GroupedView`, `StackView`) ve svém
`deactivate()` nastavují `DOM.empty.style.display = ''` (obnoví empty state
viditelnost). StreamView to ale nikdy nepřepne zpět na `'none'` když už
requesty existují.

**Mechanismus**:
```
[Stream s hity] → flushPendingRequests() nastaví empty.style.display = 'none'
    ↓ uživatel klikne Stack
[Stack] → StackView.activate() → empty.style.display = 'none' (ok)
    ↓ uživatel klikne Stream
[Stream] → StackView.deactivate() → empty.style.display = '' ← ZDE SE OBNOVÍ
    ↓ StreamView.activate() nedělá nic
[Stream s empty statem viditelným přes rows] ← BUG
```

**Affected files** (všechny 3 view modes mají stejný pattern v `deactivate()`):
- `src/panel/views/pinned-view.ts:233` — `if (DOM.empty) DOM.empty.style.display = '';`
- `src/panel/views/grouped-view.ts:88` — `if (DOM.empty) DOM.empty.style.display = '';`
- `src/panel/views/stack-view.ts:81` — `if (DOM.empty) DOM.empty.style.display = '';`

**Proč to nevyjel dřív**: `flushPendingRequests()` a `restorePersistedRequests()`
skrývají empty state pouze když přijdou NOVÉ requesty. Při čistém view-mode
přepnutí žádné nové requesty nepřicházejí, takže empty state zůstane viset.

---

### BUG 2: Theme switcher nefunkční (3 místa, nula napojení)

**Root cause**: `theme.ts:initTheme()` hledá elementy `#theme-dark` a
`#theme-light`, které v `public/panel.html` **neexistují**. V HTML je pouze
`#btn-theme-toggle` (line 86). Na `#btn-theme-toggle` není navázán žádný click
handler.

**3 místa, která se theme snaží ovládat**:

| Místo | Element | Handler? | Stav |
|---|---|---|---|
| `theme.ts:67-75` | `#theme-dark`, `#theme-light` | `addEventListener('click')` | ❌ Elementy neexistují |
| `keyboard-shortcuts.ts:112` | `#btn-theme-toggle` | `.click()` delegace | ❌ Cílový handler chybí |
| `settings-drawer.ts:508` | `#cfg-theme-dark` | `change` event | ✅ Funguje (ale izolovaně) |

**Důsledek**: `toggleTheme()` (exportovaná z `theme.ts:57`) není nikým volána.
Jediné funkční nastavení theme je checkbox v Settings, který navíc nepoužívá
`applyTheme()` z `theme.ts` — nastavuje `data-theme` atribut přímo a
neaktualizuje `currentTheme` modul-level proměnnou v `theme.ts`.

---

### BUG 3: Dead DataLayer Stream/Tree/Stack switcher

**Root cause**: `public/panel.html:161-174` definuje
`#dl-view-mode-switcher` se 3 tlačítky (`stream`, `tree`, `stack`), ale
v `src/panel/` neexistuje žádný kód, který by tento switcher obsluhoval
(potvrzeno grepem: 0 matches pro `dl-view-mode-switcher`).

**Problém**: Tlačítka jsou vizuálně funkční (CSS `:active` state), ale klik
nedělá nic. Uživatel může jen tušit, co Tree/Stack pohledy dělaly nebo měly
dělat.

---

## Additional Findings (z auditu)

### Finding A: `deactivate()` logika je duplikovaná a nekonzistentní

Tři view modes mají kopírováno-přilepeno téměř identickou `deactivate()` logiku:
```ts
if (DOM.list) DOM.list.style.display = '';
if (DOM.empty) DOM.empty.style.display = '';
if (this.container) this.container.style.display = 'none';
```
To je 3× stejný kód bez sdíleného helperu. Riziko divergence je vysoké.

### Finding B: Pinned badge se neaktualizuje při live capture

`updatePinnedBadge()` (v `pinned-view.ts:61`) se volá jen při:
- `initPinnedView()` (jednorázově)
- `_onPinButtonClick()` (při manuálním pin/unpin)

Pokud přijde nový request, který je už pinovaný (např. stejná URL), badge se
neaktualizuje. Není to kritické (počet pinů se nemění), ale poslouží jako
kontrolní bod.

### Finding C: View-mode persistence jen do session storage

`view-mode-switcher.ts:13` ukládá aktivní mode do `chrome.storage.session`
(klíč `tagdragon_view_mode`). To znamená, že po zavření DevTools a znovuotevření
se view mode resetuje na `stream`. To je pravděpodobně záměr (session storage
neperzistuje napříč prohlížeč restarty), ale stojí za to ověřit, že to není
bug — uživatel by mohl očekávat perzistenci.

### Finding D: `theme.ts` dark/light logika používá removeAttribute vs setAttribute

```ts
// theme.ts:33-37
if (theme === 'light') {
  document.documentElement.setAttribute('data-theme', 'light');
} else {
  document.documentElement.removeAttribute('data-theme');  // dark = default
}
```
Dark mode = odstranění atributu (CSS `:root` definuje dark defaults).
Light mode = `data-theme="light"`.

To je konzistentní s CSS (`styles/input.css` `[data-theme='light']`), ALE
`settings-drawer.ts:512` nastavuje `data-theme` na `'dark'` explicitně:
```ts
document.documentElement.setAttribute('data-theme', 'dark');
```
To **není** ekvivalentní `removeAttribute('data-theme')` — CSS selektor
`[data-theme='light']` by neseděl (ok), ale `[data-theme]` by ano. Zatím to
funguje jen proto, že žádné CSS pravidlo nespoléhá na `[data-theme]` bez
hodnoty. Je to latentní bug.

---

## Approaches Explored

### Approach A: Minimal Patch (bugfix-only)

- **Popis**: Opravit jen 3 hlášené bugy s minimálním zásahem.
- **Bug 1 fix**: V `StreamView.activate()` přidat kontrolu — pokud
  `state.getAllRequests().length > 0`, nastavit `DOM.empty.style.display = 'none'`.
- **Bug 2 fix**: V `theme.ts:initTheme()` změnit selektory z `theme-dark`/
  `theme-light` na `btn-theme-toggle` a napojit na `toggleTheme()`.
- **Bug 3 fix**: Odstranit `#dl-view-mode-switcher` z HTML (mrtvé UI).
- **Business**: Rychlé (½ dne), nízké riziko. Neřeší duplikaci a konzistenci.
- **Technical**: 3 soubory, ~15 řádků změn.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 5/5 | 3/5 | 5/5 | 3/5 |

---

### Approach B: Consolidated Refactor + DL views implementace

- **Popis**: Opravit bugy + refaktorovat view-mode deactivate logiku do
  sdíleného helperu + implementovat funkční DataLayer Tree/Stack views.
- **Bug 1 fix**: Sdílený `restoreStreamVisibility()` helper, který všechny
  view modes volají v `deactivate()`. Helper inteligentně rozhodne empty state
  viditelnost podle skutečného počtu requestů.
- **Bug 2 fix**: Plné sjednocení theme — `toggleTheme()` jako single source of
  truth, všechny 3 vstupní body (btn, klávesa, settings checkbox) volají stejnou
  funkci. `settings-drawer.ts` přestane nastavovat `data-theme` natvrdo.
- **Bug 3 fix**: Vybudovat `DlViewModeManager` (obdoba Network view-mode
  systému) se Stream (existující), Tree (nový — kumulativní strom), Stack (nový
  — přehled DL zdrojů).
- **Business**: Větší práce (3–4 dny), vyšší dopad. Řeší technický dluh.
- **Technical**: ~8 souborů, nová abstrakce. Vyšší riziko regrese.

| Feasibility | 3/5 | Impact 5/5 | Risk 2/5 | Strategic Fit 5/5 |
|---|---|---|---|---|

---

### Approach C: Phased Rollout (doporučeno)

- **Popis**: Rozdělit do 2 fází. **Fáze 1** = kritické bugy + konzistence
  (Approach A + deactivate refaktor + theme sjednocení). **Fáze 2** = DL views
  (oddlžené, neblokuje fix).
- **Business**: Bugy hotové za ½–1 den. DL views jako follow-up.
- **Technical**: Fáze 1 je nízko-riziková. Fáze 2 otestuje novou abstrakci.

| Feasibility | Impact | Risk | Strategic Fit |
|---|---|---|---|
| 4/5 | 4/5 | 4/5 | 5/5 |

---

## Recommendation

**Approach C: Phased Rollout.**

**Odůvodnění**:
1. BUG 1 (empty state) a BUG 2 (theme) jsou vysokofrekvenční UX bugy — uživatel
   narazí na ně při prvním přepnutí view-mode nebo pokusu o změnu theme.
   Musí být fixnuté okamžitě.
2. BUG 3 (DL views) je feature gap, ne regression. Odstranění mrtvého UI v
   Fázi 1 + implementace v Fázi 2 dává uživateli jasný progress.
3. Refaktor `deactivate()` do sdíleného helperu (Finding A) přímo souvisí s
   BUG 1 — dělá se v rámci fixu organicky.
4. Theme sjednocení (Finding D) je malá práce, ale předchází latentnímu bugu.

**Předpoklady (assumptions k potvrzení)**:
- DL Tree view má zobrazit kumulativní stav DataLayer (jako Live tab v detail
  pane) na úrovni seznamu — nikoliv per-push.
- DL Stack view má zobrazit přehled zdrojů (GTM, Tealium, Segment) s počty
  pushes — obdoba Network Stack view ale pro DL sources.
- View-mode persistence do session storage (Finding C) je záměr, ne bug.

---

## Open Questions

1. **DL Tree view**: Má zobrazovat kumulativní stav (jako Live inspector) nebo
   hierarchii pushů (parent/child podle `ecommerce.items`)? → předpokládám
   kumulativní, ale potvrdit.
2. **DL Stack view**: Má být obdobou Network Stack (provider tree) nebo spíš
   přehled kartiček zdrojů? → předpokládám tree podle DL source.
3. **Theme persistence**: Může uživatel očekávat, že theme přežije restart
   prohlížeče? Aktuálně `chrome.storage.local` (perzistuje) — chceme zachovat.
4. **Session storage pro view-mode**: Je záměrné, že se view-mode resetuje po
   zavření DevTools? (Finding C) — předpokládám ano.

---

## Phase Breakdown (pro PLAN dokument)

### Phase 1: Kritické bugy + konzistence (implementation-ready)

Viz `docs/specs/navbar-audit/PLAN-2025-01-XX.md` (vytvoří se po potvrzení
tohoto SPEC).

- **BUG 1**: Empty state visibility fix + sdílený `restoreStreamVisibility()`
- **BUG 2**: Theme switcher sjednocení přes `toggleTheme()`
- **BUG 3 (partial)**: Odstranění mrtvého `#dl-view-mode-switcher` z HTML
- **Finding A**: Refaktor `deactivate()` do shared helperu
- **Finding D**: Sjednocení dark-mode atributové logiky

### Phase 2: DataLayer view modes (follow-up)

- Implementace `DlViewModeManager` obdoby
- `DlStreamView` (wrap existujícího chování)
- `DlTreeView` (kumulativí strom)
- `DlStackView` (source tree)
- Napojení na obnovený `#dl-view-mode-switcher`
