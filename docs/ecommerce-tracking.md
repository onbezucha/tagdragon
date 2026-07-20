# Ecommerce Tracking Across Vendors

> Reference document. Source of truth is the code in `src/providers/`. This doc
> captures cross-vendor ecommerce serialization patterns for when adding a new
> ecommerce pixel.

Ecommerce events (`purchase`, `add_to_cart`, `view_item`, `begin_checkout`)
share a common shape — a monetary `value`, a `currency`, product identifiers,
and often a transaction/order ID — but each vendor serializes them very
differently. Some use bracket-notation (`cd[...]`), some nest everything inside
a JSON body or JSON string, and the legacy Criteo pixel flattens everything into
top-level params. This page maps the shapes so when a new ecommerce pixel is
added, the implementation pattern is obvious.

## Standard Ecommerce Event Types

Event names differ by vendor. The same business action carries different labels:

| Action | GA4 (`en`) | Meta (`ev`) | Pinterest (`ed.event`) | TikTok (`event`) | Criteo (`e`) |
|--------|------------|-------------|------------------------|------------------|--------------|
| Purchase / order | `purchase` | `Purchase` | `checkout` (via `ed`) | `CompletePayment` | `purchase` (legacy) |
| Begin checkout | `begin_checkout` | `InitiateCheckout` | — | `InitiateCheckout` | — |
| Add to cart | `add_to_cart` | `AddToCart` | `addtocart` | `AddToCart` | `addToCart` |
| View item | `view_item` | `ViewContent` | — | `ViewContent` | `viewItem` |
| Add payment info | `add_payment_info` | `AddPaymentInfo` | — | `AddPaymentInfo` | — |

Casing matters: Meta and TikTok use PascalCase; GA4 and Pinterest use lowercase.

## Vendor Param Mapping

### Value & Currency

| Vendor | Value param | Currency param | Notes |
|--------|-------------|----------------|-------|
| GA4 | `epn.value` (numeric) — also accepted as `ep.value` (string) | `cu` | `epn.*` prefix signals numeric params; `ep.*` signals string |
| Meta Pixel | `cd[value]` | `cd[currency]` | ISO currency code |
| Pinterest | `ed.value` (inside JSON string) | `ed.currency` (inside JSON string) | All ecommerce fields nest under a single `ed` JSON blob |
| TikTok | `properties.value` (JSON body) — fallback `p.value` | `properties.currency` (JSON body) — fallback `p.currency` | Events API POST body; URL params used as fallback |
| Criteo | `price` (top-level GET param) | — (no currency field) | Legacy pixel — currency not transmitted |

### Items / Products

| Vendor | Param | Format | Notes |
|--------|-------|--------|-------|
| GA4 | `ep.items` | URL-encoded JSON array string | `[{"item_id":"X","price":9.99,"quantity":1}]` — forwarded raw by decoder; panel may pretty-print |
| GA4 | `pr1`, `pr1id`, `pr1nm`, `pr1ca`, `pr1pr`, `pr1qt`, ... | Flat product-scoped params | Regex `^pr\w`; legacy enhanced-ecommerce style |
| Meta Pixel | `cd[contents]` | JSON array of objects | `[{id,quantity,item_price}]` — decoder parses + pretty-prints (2-space indent) |
| Meta Pixel | `cd[content_ids]` | JSON array of strings (often comma-joined) | `["ABC","DEF"]` — fallback when full `contents` not sent |
| Meta Pixel | `cd[content_type]` | String | `product` / `product_group` |
| Pinterest | — | — | **No items array.** Single-product events use `ed` fields only |
| TikTok | `properties.content_id` | String (single product) | Singular — TikTok events API sends one content_id per event |
| TikTok | `properties.content_type` | String | `product` / `product_group` |
| TikTok | `properties.content_name` | String | — |
| Criteo | `item` | Comma-separated product IDs | Top-level GET param; no price-per-item (only aggregate `price`) |

### Transaction / Order ID

| Vendor | Param | TagDragon Field | Notes |
|--------|-------|-----------------|-------|
| GA4 | `ep.transaction_id` | forwarded under `ep.transaction_id` | String param, dynamic-prefix passthrough |
| Meta Pixel | — | — | **Meta Pixel has no transaction/order ID at the pixel layer** — deduplication between pixel + CAPI uses `eid` (Event ID) instead |
| Pinterest | `ed.order_id` | `Order ID` | Inside the `ed` JSON blob |
| TikTok | `properties.order_id` | `Order ID` | Inside the JSON POST body |
| Criteo | `id` | `Transaction ID` | Top-level GET param |

## Shared Helpers

`src/shared/ecommerce.ts` is a **DataLayer-side helper only** — it does not
decode any network pixel. It exposes:

- `EcommerceType` union: `'purchase' | 'checkout' | 'impression' | 'promo' | 'refund' | null`
- `detectEcommerceType(data)` — inspects a `window.dataLayer` push and
  classifies it as one of the above. Logic:
  1. Quick top-level scan for `event`, `ecommerce`, `items`, `purchase`,
     `refund` keys (bails early if none).
  2. Event-name-only detection: `purchase` / `refund` / `begin_checkout*` /
     `view_item_list` / `select_promotion`.
  3. Ecommerce-object detection: `ec.purchase` / `ec.refund` / `ec.checkout` /
     `ec.impressions` / `ec.promoView` / `ec.items`.

This helper is shared between the content-script DataLayer bridge and the
panel formatter, so the same classification rules apply on both sides. **It is
not used by network-pixel decoders** — those handle ecommerce fields directly
via `parseParams()`.

## Implementation Notes

- **GA4 forwards `ep.items` as a raw string.** The decoder does not parse it
  (forwarded under the `ep.*` prefix in the dynamic-prefix loop). If the panel
  renders items, it should `JSON.parse` + pretty-print on demand. Numeric values
  use `epn.*` (e.g. `epn.value`); strings use `ep.*`.
- **Meta `cd[contents]` is JSON-parsed and pretty-printed** in the decoder
  (in the `Contents` resolution block): `JSON.parse` then
  `JSON.stringify(parsed, null, 2)`. Invalid JSON falls back to the raw string.
- **Pinterest `ed` is a single JSON string.** All ecommerce fields (value,
  currency, order_id, search_query, lead_type) live inside it; the decoder does
  five separate `JSON.parse` reads with try/catch fallback.
- **TikTok uses the Events API (POST JSON body).** The `properties` object
  carries ecommerce; `context.user` carries identity. A `skipProps` set
  prevents already-decoded fields from being duplicated as pass-through
  `titleCase(key)` entries.
- **Criteo is a legacy pixel** — flat top-level GET params (`item`, `price`,
  `id`, `quantity`, `zip`). `dp.*` pass-through exists but no ecommerce-specific
  decoding. `parsePostBodyJson` is used only for `customer_email`.
- **Meta has no transaction/order ID at pixel layer.** This is a recurring
  surprise for new implementations — dedup between browser pixel and server-side
  CAPI uses `eid` (Event ID), not an order key.
