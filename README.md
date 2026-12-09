<p align="center">
  <img src="assets/logo/logo-512.png" alt="TagDragon" width="128">
</p>

<h1 align="center">TagDragon</h1>

<p align="center">
  <strong>The dragon that sees every tag.</strong><br>
  Debug marketing &amp; analytics tracking requests — right inside Chrome DevTools.
</p>

<p align="center">
  <a href="https://github.com/onbezucha/tagdragon/releases/latest"><img src="https://img.shields.io/github/v/release/onbezucha/tagdragon?style=flat-square&color=blue&label=version" alt="Latest Release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/onbezucha/tagdragon?style=flat-square" alt="License: ISC"></a>
  <a href="https://www.google.com/chrome/"><img src="https://img.shields.io/badge/chrome-102%2B-brightgreen?style=flat-square" alt="Chrome 102+"></a>
  <a href="https://github.com/onbezucha/tagdragon/stargazers"><img src="https://img.shields.io/github/stars/onbezucha/tagdragon?style=flat-square" alt="Stars"></a>
</p>

<p align="center">
  <a href="https://github.com/onbezucha/tagdragon/releases/latest"><b>Install — Free</b></a> ·
  <a href="https://www.tagdragon.net"><b>Website</b></a> ·
  <a href="https://www.tagdragon.net/docs/getting-started"><b>Docs</b></a> ·
  <a href="CHANGELOG.md"><b>Changelog</b></a>
</p>

<p align="center">
  <em>59 providers · DataLayer Inspector · Consent Panel · 100% local — no data leaves your browser</em>
</p>

<p align="center">
  <img src="assets/screenshots/overview.png" alt="TagDragon Network tab: providers drawer, request stream and decoded GA4 hit" width="920">
</p>

---

## Stop guessing what your tags are doing

Every page you ship fires dozens of tracking calls — analytics, ads, pixels, tag managers, replay tools. When a number looks wrong in a report, the cause is buried in a wall of raw network requests with cryptic parameters like `gcs=G111` or `pr1=idSKU-1042~nm…`.

**TagDragon puts a decoder in your DevTools.** It recognises **59 marketing and analytics providers**, turns every request into labelled, grouped, human-readable parameters, and lines it up with the dataLayer pushes that caused it. No proxy, no account, no setup. Open DevTools and see exactly what leaves the page.

---

## ✨ What you get

### 🔍 Every tracking request, decoded
Real-time capture from 59 providers — GA4, Google Ads, Meta, TikTok, LinkedIn, Adobe, Hotjar, Clarity and many more. Parameters are grouped into meaningful sections (Hit Info, Measurement, Consent, E-commerce…), with one-click **Copy URL / cURL / params**.

### 🗂️ A providers drawer that scales
See at a glance which vendors fire and how often. Search, filter by HTTP status and method, and toggle whole categories or single providers. Collapse it to a slim icon rail when you need the room — your choice is remembered.

<p align="center">
  <img src="assets/screenshots/rail.png" alt="Compact layout with the providers drawer collapsed to an icon rail" width="720">
</p>

### 🧠 DataLayer Inspector
Capture pushes from GTM, Tealium, Adobe, Segment and W3C `digitalData`. See what changed with every push, browse the cumulative state, jump to the network requests a push triggered, and validate events against built-in and custom rules.

**E-commerce reconciliation** checks that declared value matches the sum of items, that currency is valid ISO 4217 and that purchases carry a transaction ID — before your revenue report does it for you.

<p align="center">
  <img src="assets/screenshots/datalayer.png" alt="DataLayer tab with GTM pushes, e-commerce reconciliation and validation" width="920">
</p>

### 🔐 Consent you can test
Inspect the live consent state of your CMP (OneTrust, Cookiebot, Usercentrics, Didomi, TCF…), override it, and watch which tags respond. A consent pill in the status bar keeps the current state visible while you work.

### 🐉 Adobe environment switcher
Flip Adobe Launch between **DEV / ACC / PROD** with network-level redirects — no code changes, persists across navigations.

### ⌨️ Fast, keyboard-first, tidy
One compact toolbar, a keyboard-navigable ⋯ menu for everything else, light and dark themes, and a layout that stays usable even in a narrow docked DevTools panel.

<table>
<tr>
<td width="50%"><img src="assets/screenshots/menu.png" alt="The overflow menu: export, consent, Adobe environment, cookies, theme, settings"></td>
<td width="50%"><img src="assets/screenshots/light.png" alt="TagDragon light theme"></td>
</tr>
<tr>
<td align="center"><sub>Everything in one ⋯ menu</sub></td>
<td align="center"><sub>Light theme, readable provider names</sub></td>
</tr>
</table>

---

## 🔒 Private by design

TagDragon runs entirely in your browser. It makes **no external network calls**, has no analytics of its own, and never uploads what it captures. Sessions and exports stay on your machine.

---

## 🚀 Quick Start

1. **Download** the latest ZIP from [GitHub Releases](https://github.com/onbezucha/tagdragon/releases/latest)
2. Open `chrome://extensions/`, enable **Developer mode**, click **Load unpacked**, and select the unzipped folder
3. Open DevTools on any page → find the **TagDragon** tab

That's it. No configuration needed — tracking requests appear automatically.

### From Source

> Requires [Node.js](https://nodejs.org/) 18+ and Chrome 102+

```bash
git clone https://github.com/onbezucha/tagdragon.git
cd tagdragon
npm install
npm run build
```

For development with live reload:
```bash
npm run dev    # Watches CSS + JS for live changes
```

---

## 📊 Supported Providers

59 providers across 9 categories + ungrouped.

| Category | Count | Providers |
|----------|-------|-----------|
| 📊 Analytics | 12 | GA4, Adobe Client-Side, Adobe Server-Side (AEP WebSDK), Amplitude, Mixpanel, Matomo, Piwik PRO, AT Internet, Comscore, Parse.ly, Medallia DXA, RudderStack |
| 🏷️ Tag Managers | 5 | Google Tag Manager, Tealium, Segment, Ensighten, Piwik PRO TM |
| 📢 Marketing & Advertising | 22 | Google Ads, Meta Pixel, Bing Ads, Adform, DoubleClick, Criteo, Seznam Sklik, TikTok, X, Pinterest, The Trade Desk, Reddit, Snapchat, Spotify, Amazon Ads, Outbrain, Teads, RTB House, Sojern, Brevo, Invoca, HubSpot |
| 🎥 Session Replay | 6 | Hotjar, Microsoft Clarity, Microsoft Clarity Tag, FullStory, Crazy Egg, Glassbox |
| 🧪 A/B Testing | 4 | Optimizely, Dynamic Yield, Split, Omniconvert |
| 👤 Visitor Identification | 3 | LinkedIn, Demandbase, 6Sense |
| 💬 Customer Engagement | 2 | Braze, Lytics |
| 🗄️ CDP | 2 | mParticle, Tealium EventStream |
| 🍂 Adobe Stack | 3 | Adobe Target, ECID, Launch (CN) |
| 🔧 Other | 2 | Microsoft Clarity Tag, Seznam Sklik |

> **Note:** Some providers appear in multiple contexts. Microsoft Clarity Tag (library load detection) is separate from Microsoft Clarity (event tracking) and is listed under Session Replay but is ungrouped in the provider filter. Seznam Sklik appears in both Marketing and Other.

👉 Full provider reference with URL patterns: [tagdragon.net/docs/providers](https://www.tagdragon.net/docs/providers)

---

## 🛠️ Built For Your Workflow

| Use Case | How TagDragon Helps |
|----------|-------------------|
| **QA & Implementation** | Verify tags fire correctly. Catch broken events, missing parameters, and misconfigured pixels before deployment. |
| **Privacy & Compliance** | See exactly what data leaves the browser. Audit payloads for GDPR/CCPA. Use the Consent Panel to test consent mode behavior. |
| **Performance Review** | Identify redundant tracking calls and oversized payloads. Auto-pruning keeps things fast on high-traffic sites. |
| **Adobe Stack Debugging** | Switch DEV/ACC/PROD environments at the network level. Debug Launch, Analytics, and Target in one panel. |
| **DataLayer Validation** | Define custom validation rules for data layer pushes. Watch specific paths, detect missing keys, and validate e-commerce events. |

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `/` | Focus the filter field |
| `Space` | Pause / resume capture |
| `Backspace` | Clear captured data |
| `↑ / ↓` | Move through requests or pushes |
| `Home / End` | Jump to first / last item |
| `1`–`5` | Switch view modes |
| `E` | Export as JSON |
| `T` | Toggle light / dark theme |
| `Ctrl+,` | Open Settings |
| `Esc` | Close menu, panel or popover |

👉 Full shortcut reference: [tagdragon.net/docs/keyboard-shortcuts](https://www.tagdragon.net/docs/keyboard-shortcuts)

---

## 🧪 Development

| Command | Description |
|---------|-------------|
| `npm run dev` | Watch mode — rebuilds CSS + JS on changes |
| `npm run build` | Production build (minified) |
| `npm run lint` | ESLint check |
| `npm run format` | Prettier auto-format |
| `npm run format:check` | Prettier check (CI) |
| `npm run test` | Vitest run all tests (150+ test files) |
| `npm run test:watch` | Vitest watch mode |
| `npm run test:coverage` | Vitest with coverage report |
| `npm run analyze` | Build with bundle visualizer → `dist/stats.html` |
| `npm run generate-icons` | Regenerate extension icons |
| `npm run generate-provider-icons` | Regenerate provider icons |

Pre-commit hooks (Husky + lint-staged) auto-lint and format staged `.ts` files.

CI runs on every push/PR to master: lint → format check → type-check → test → build.

---

## 📖 Documentation

Full documentation available at [tagdragon.net/docs](https://www.tagdragon.net/docs/getting-started).

| Page | Description |
|------|-------------|
| [Getting Started](https://www.tagdragon.net/docs/getting-started) | Installation and first steps |
| [Features](https://www.tagdragon.net/docs/features) | Complete feature overview |
| [DataLayer Tab](https://www.tagdragon.net/docs/datalayer) | DataLayer inspector guide |
| [Consent Panel](https://www.tagdragon.net/docs/consent-panel) | Consent testing guide |
| [Provider Reference](https://www.tagdragon.net/docs/providers) | All 59 providers |
| [Adobe Env Switcher](https://www.tagdragon.net/docs/adobe-env-switcher) | Adobe environment switching |
| [Toolbar Reference](https://www.tagdragon.net/docs/toolbar-reference) | Complete UI reference |
| [FAQ](https://www.tagdragon.net/docs/faq) | Frequently asked questions |

---

## 🤝 Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for setup instructions, code style, and how to add a new provider.

---

## 🔒 Security

See [SECURITY.md](SECURITY.md) for vulnerability reporting policy. Key points:

- All user-visible strings are HTML-escaped
- No external network calls — data stays in your browser
- Adobe redirect URLs are validated against an allowlist
- Cookie access only via explicit user interaction

---

## 📄 License

[ISC](LICENSE) © [Ondřej Bezucha](https://github.com/onbezucha)

---

<p align="center">
  <strong><a href="https://www.tagdragon.net">Website</a></strong> ·
  <strong><a href="https://www.tagdragon.net/docs/getting-started">Docs</a></strong> ·
  <strong><a href="https://github.com/onbezucha/tagdragon/releases">Releases</a></strong> ·
  <strong><a href="https://github.com/onbezucha/tagdragon/issues">Issues</a></strong>
</p>
