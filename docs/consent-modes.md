# Consent Modes Across Vendors

> Reference document. Source of truth is the code in `src/providers/`. This doc
> captures cross-vendor consent patterns for when adding a new pixel that handles
> consent state.

Each vendor encodes consent differently — Google uses compact query-string flags
(`gcs`, `gcd`, `npa`, `dma`, `dma_cps`), Meta uses a generic data layer + flag
pair (`cdl`, `cf`), and Microsoft Clarity emits a structured `Consent` analytics
event with a source code. This page maps those formats so TagDragon decoders
surface consent state consistently across vendors.

## Vendor Comparison

| Vendor | Param(s) | Format | Example | TagDragon Field |
|--------|----------|--------|---------|-----------------|
| GA4 | `gcs` | G-code (Google consent string) | `G1` | "Consent State" |
| GA4 | `gcd` | 13-char consent code (base36) | `13A` | "Consent Defaults" |
| GA4 | `npa` | flag (`1` = NPA on) | `1` | "Non-personalized Ads" |
| GA4 | `dma` | flag (`1` = DMA region) | `1` | "DMA Compliance" |
| GA4 | `dma_cps` | DMA consent prompt state | `granted` | "DMA Consent" |
| Meta Pixel | `cdl` | string (consent data layer payload) | `consent_data` | "Consent Data Layer" |
| Meta Pixel | `cf` | string (consent flag value, e.g. category) | `marketing` | "Consent Flag" |
| Microsoft Clarity | `a[]` event 47 (`Consent`) | `[source, ad_storage, analytics_storage]` per-event row | `source=API, ad_storage=Granted, analytics_storage=Denied` | "Consent [N]" |
| TikTok Pixel | — | none surfaced | — | (gap — see below) |

## Vendor-by-vendor notes

**Google (GA4)** — Consent is encoded inline as 5 short query params on every
`/g/collect` hit. The decoder surfaces each under a human-readable label; no
decoding is applied to the G-code or 13-char consent code itself.

**Meta (Pixel)** — Pixel uses a generic two-param pair (`cdl` / `cf`) without
per-purpose semantics. `cf` is treated as an opaque category string by the
decoder. No TCF or GCM values are surfaced — Meta's Conversions API carries
those server-side, not in the browser pixel payload.

**Microsoft (Clarity)** — Consent is a first-class analytics event (event-type
code `47`) inside the `a[]` array. Each event row emits
`source=<name>, ad_storage=<Granted|Denied>, analytics_storage=<Granted|Denied>`.
The `source` numeric code is mapped via `CLARITY_CONSENT_SOURCES` (e.g.
`1`→`API`, `2`→`GCM`, `3`→`TCF`, `6`→`Cookie`, `7`→`Default`,
`100`→`Shopify Pixel`, `150`→`MyAgilePrivacy`, `151`→`UserCentrics`,
`152`→`Cookiebot`, `154`→`Cookiehub`, `155`→`CookieYes`).

**TikTok Pixel** — The current TagDragon decoder (`src/providers/tiktok.ts`)
does **not** surface any explicit consent params from the Events API POST body
or URL params. Consent for TikTok is typically conveyed via the `context.user`
block (e.g. `user.external_id` is only sent when consent is granted), but no
dedicated consent field is decoded. **Gap**: TikTok consent state is not
surfaced as a top-level field; if the value is meaningful in a future payload,
it would need to be added to `parseParams`.

## CMP Detection (TagDragon)

TagDragon does not infer consent from each individual network request. Instead,
it runs a separate inspector-side script (`src/shared/cmp-detection.ts`,
exported as `GET_CONSENT_DATA_SCRIPT`) that is evaluated in the inspected page's
main world via `chrome.devtools.inspectedWindow.eval()`. The script:

1. **Detects the CMP** — `detectCMP()` checks for known Consent Management
   Platform globals in order: OneTrust (`window.OneTrust` / `window.Optanon`),
   UserCentrics (`window.UC_UI`), Cookiebot (`window.Cookiebot`), CookieYes
   (`window.ckyApi`), Didomi (`window.Didomi`), iubenda (`window._iub`), then
   any generic TCF API (`window.__tcfapi`). DOM fallbacks (`#onetrust-*`,
   `#usercentrics-root`, `#CybotCookiebotDialog`, `#didomi-host`,
   `#iubenda-cs-banner`, `.cky-consent-container`) are used when globals are
   missing.
2. **Reads per-CMP consent state** — `readConsentCategories()` walks OneTrust's
   `OnetrustActiveGroups` (live state) → `OneTrust.GetDomainData().Groups`
   (definitions) → `OptanonConsent` cookie (fallback); UserCentrics via
   localStorage (`uc_user_preference`, `ucData`, etc.) then `UC_UI.getConsents()`;
   CookieYes via `cookieyes-consent` cookie; Cookiebot via `CookieConsent`
   cookie. Each category is normalised to one of `necessary` / `performance` /
   `functional` / `marketing`.
3. **Reads Google Consent Mode v2** — `readGoogleConsentMode()` inspects
   `window.google_tag_data.ics.entries` and returns
   `{ ad_storage, analytics_storage, ad_user_data, ad_personalization }` as
   `granted` / `denied`.
4. **Reads the TCF string** — `readTCFString()` returns the `euconsent-v2`
   cookie value if present.
5. **Returns a JSON bundle** — `{ cmp, categories, googleConsentMode, tcf,
   timestamp, source }`. The `source` field is `'api'` when the CMP was
   detected, `'cookie'` otherwise.

Companion scripts `ACCEPT_ALL_SCRIPT` and `REJECT_ALL_SCRIPT` (same file)
trigger CMP-native accept/reject methods for testing (`OneTrust.AllowAll` /
`Optanon.AllowAll` / `UC_UI.acceptAll` / `Cookiebot.submitConsent` /
`ckyApi.acceptAll` / `Didomi.setUserAgreeToAll` and their reject counterparts).
They are not used to enforce consent — they are diagnostic helpers.

## Implementation Notes

- **GA4 `gcs`** — Google consent string ("G-code"). Format documented by
  Google; TagDragon surfaces the raw value without decoding it. Common values
  seen in the wild include `G100` and `G101` for granted/denied (two-digit
  purpose pair) but newer G-codes (e.g. `G1`, `G3`) exist for the v2 consent
  mode.
- **GA4 `gcd`** — 13-character base36-style code encoding per-purpose consent
  defaults. Surfaced raw; not decoded.
- **GA4 `npa` / `dma` / `dma_cps`** — Simple flag params; the decoder passes
  them through verbatim.
- **Meta `cdl` / `cf`** — Both surfaced as opaque strings. Meta does not
  publish a stable schema for `cf` values; treat them as labels rather than
  machine-readable consent.
- **Clarity Consent event (47)** — The decoder iterates `a[]` and emits one
  `Consent [N]` row per event, with `ad_storage` and `analytics_storage`
  mapped to `Granted`/`Denied` (1→Granted, otherwise Denied). Source name
  comes from the `CLARITY_CONSENT_SOURCES` lookup table.
- **Consent state is read-only surfaced.** TagDragon does not enforce consent
  or block requests. Each per-request decoder shows what the vendor received,
  independent of CMP state.
- **CMP detection is page-scoped, not request-scoped.** The CMP inspector runs
  once per page and the result is correlated with all requests on that tab;
  consent params found in request payloads (like GA4's `gcs`) are surfaced
  independently and may differ from the live CMP state if the page set consent
  before the CMP loaded.
