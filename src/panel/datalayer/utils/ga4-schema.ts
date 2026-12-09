// ─── GA4 E-COMMERCE SCHEMA ──────────────────────────────────────────────────
// GA4 recommended events validation rules (30+). Sources:
// - GA4 official recommended events spec
// - docs/ecommerce-tracking.md (vendor-by-vendor reference in repo)
// - docs/consent-modes.md (for Google Consent Mode category context)
//
// Severity model (per DECISIONS.md):
//   error   = GA4 spec requires this for a valid/joined event
//   warning = GA4 spec recommends this — missing = suboptimal but functional

import type { ValidationRule } from '@/types/datalayer';

// Common helpers — ISO 4217 currency pattern (3 uppercase letters)
const ISO_4217 = '^[A-Z]{3}$';

// ─── EVENT-LEVEL RULES ──────────────────────────────────────────────────────

export const GA4_SCHEMA_RULES: ValidationRule[] = [
  // ─── purchase ───────────────────────────────────────────────────────────
  {
    id: 'ga4-purchase-transaction-id',
    name: 'GA4 purchase requires transaction_id',
    enabled: true,
    scope: { eventName: 'purchase' },
    checks: [
      {
        type: 'required_key',
        key: 'ecommerce.transaction_id',
        message: 'Missing ecommerce.transaction_id on purchase (GA4 requires for joins)',
        severity: 'error',
      },
      {
        type: 'required_key',
        key: 'transaction_id',
        message: 'Missing top-level transaction_id on purchase (legacy/UA fallback)',
        severity: 'error',
      },
    ],
  },
  {
    id: 'ga4-purchase-value',
    name: 'GA4 purchase requires numeric value',
    enabled: true,
    scope: { eventName: 'purchase' },
    checks: [
      {
        type: 'required_key',
        key: 'ecommerce.value',
        message: 'Missing ecommerce.value on purchase (GA4 requires revenue)',
        severity: 'error',
      },
      {
        type: 'key_type',
        key: 'ecommerce.value',
        valueType: 'number',
        message: 'ecommerce.value must be a number on purchase',
        severity: 'error',
      },
    ],
  },
  {
    id: 'ga4-purchase-currency',
    name: 'GA4 purchase requires ISO 4217 currency',
    enabled: true,
    scope: { eventName: 'purchase' },
    checks: [
      {
        type: 'required_key',
        key: 'ecommerce.currency',
        message: 'Missing ecommerce.currency on purchase (GA4 requires ISO 4217 code)',
        severity: 'error',
      },
      {
        type: 'regex_match',
        key: 'ecommerce.currency',
        pattern: ISO_4217,
        message: 'ecommerce.currency must be 3 uppercase letters (ISO 4217 — e.g. USD, EUR, GBP)',
        severity: 'error',
      },
    ],
  },
  {
    id: 'ga4-purchase-items',
    name: 'GA4 purchase requires non-empty items[]',
    enabled: true,
    scope: { eventName: 'purchase' },
    checks: [
      {
        type: 'required_key',
        key: 'ecommerce.items',
        message: 'Missing ecommerce.items[] on purchase (GA4 requires at least one item)',
        severity: 'error',
      },
    ],
  },
  {
    id: 'ga4-purchase-affiliation',
    name: 'GA4 purchase recommends affiliation',
    enabled: false, // OFF by default — recommended, not required
    scope: { eventName: 'purchase' },
    checks: [
      {
        type: 'required_key',
        key: 'ecommerce.affiliation',
        message: 'Missing ecommerce.affiliation (recommended — store/partner ID)',
        severity: 'warning',
      },
    ],
  },

  // ─── refund ─────────────────────────────────────────────────────────────
  {
    id: 'ga4-refund-transaction-id',
    name: 'GA4 refund requires transaction_id',
    enabled: true,
    scope: { eventName: 'refund' },
    checks: [
      {
        type: 'required_key',
        key: 'ecommerce.transaction_id',
        message: 'Missing ecommerce.transaction_id on refund (required to identify refund)',
        severity: 'error',
      },
    ],
  },
  {
    id: 'ga4-refund-value-currency',
    name: 'GA4 refund recommends value + currency',
    enabled: false,
    scope: { eventName: 'refund' },
    checks: [
      {
        type: 'required_key',
        key: 'ecommerce.value',
        message: 'Missing ecommerce.value on refund (recommended for partial refunds)',
        severity: 'warning',
      },
      {
        type: 'required_key',
        key: 'ecommerce.currency',
        message: 'Missing ecommerce.currency on refund',
        severity: 'warning',
      },
    ],
  },

  // ─── view_item ──────────────────────────────────────────────────────────
  {
    id: 'ga4-view-item',
    name: 'GA4 view_item requires items[] + value + currency',
    enabled: true,
    scope: { eventName: 'view_item' },
    checks: [
      {
        type: 'required_key',
        key: 'ecommerce.currency',
        message: 'Missing ecommerce.currency on view_item',
        severity: 'error',
      },
      {
        type: 'required_key',
        key: 'ecommerce.value',
        message: 'Missing ecommerce.value on view_item',
        severity: 'error',
      },
      {
        type: 'required_key',
        key: 'ecommerce.items',
        message: 'Missing ecommerce.items[] on view_item',
        severity: 'error',
      },
    ],
  },

  // ─── add_to_cart ────────────────────────────────────────────────────────
  {
    id: 'ga4-add-to-cart',
    name: 'GA4 add_to_cart requires items[] + value + currency',
    enabled: true,
    scope: { eventName: 'add_to_cart' },
    checks: [
      {
        type: 'required_key',
        key: 'ecommerce.currency',
        message: 'Missing ecommerce.currency on add_to_cart',
        severity: 'error',
      },
      {
        type: 'required_key',
        key: 'ecommerce.value',
        message: 'Missing ecommerce.value on add_to_cart',
        severity: 'error',
      },
      {
        type: 'required_key',
        key: 'ecommerce.items',
        message: 'Missing ecommerce.items[] on add_to_cart',
        severity: 'error',
      },
    ],
  },

  // ─── view_cart ──────────────────────────────────────────────────────────
  {
    id: 'ga4-view-cart',
    name: 'GA4 view_cart requires items[] + value + currency',
    enabled: true,
    scope: { eventName: 'view_cart' },
    checks: [
      {
        type: 'required_key',
        key: 'ecommerce.currency',
        message: 'Missing ecommerce.currency on view_cart',
        severity: 'error',
      },
      {
        type: 'required_key',
        key: 'ecommerce.value',
        message: 'Missing ecommerce.value on view_cart',
        severity: 'error',
      },
      {
        type: 'required_key',
        key: 'ecommerce.items',
        message: 'Missing ecommerce.items[] on view_cart (recommended)',
        severity: 'warning',
      },
    ],
  },

  // ─── remove_from_cart ───────────────────────────────────────────────────
  {
    id: 'ga4-remove-from-cart',
    name: 'GA4 remove_from_cart requires items[] + value + currency',
    enabled: true,
    scope: { eventName: 'remove_from_cart' },
    checks: [
      {
        type: 'required_key',
        key: 'ecommerce.currency',
        message: 'Missing ecommerce.currency on remove_from_cart',
        severity: 'error',
      },
      {
        type: 'required_key',
        key: 'ecommerce.value',
        message: 'Missing ecommerce.value on remove_from_cart',
        severity: 'error',
      },
      {
        type: 'required_key',
        key: 'ecommerce.items',
        message: 'Missing ecommerce.items[] on remove_from_cart',
        severity: 'error',
      },
    ],
  },

  // ─── begin_checkout ─────────────────────────────────────────────────────
  {
    id: 'ga4-begin-checkout',
    name: 'GA4 begin_checkout requires items[] + value + currency',
    enabled: true,
    scope: { eventName: 'begin_checkout' },
    checks: [
      {
        type: 'required_key',
        key: 'ecommerce.currency',
        message: 'Missing ecommerce.currency on begin_checkout',
        severity: 'error',
      },
      {
        type: 'required_key',
        key: 'ecommerce.value',
        message: 'Missing ecommerce.value on begin_checkout',
        severity: 'error',
      },
      {
        type: 'required_key',
        key: 'ecommerce.items',
        message: 'Missing ecommerce.items[] on begin_checkout (recommended)',
        severity: 'warning',
      },
      {
        type: 'required_key',
        key: 'ecommerce.coupon',
        message: 'Missing ecommerce.coupon on begin_checkout (recommended)',
        severity: 'warning',
      },
    ],
  },

  // ─── select_item ────────────────────────────────────────────────────────
  {
    id: 'ga4-select-item',
    name: 'GA4 select_item requires items[]',
    enabled: false,
    scope: { eventName: 'select_item' },
    checks: [
      {
        type: 'required_key',
        key: 'ecommerce.items',
        message: 'Missing ecommerce.items[] on select_item',
        severity: 'warning',
      },
    ],
  },

  // ─── view_item_list ─────────────────────────────────────────────────────
  {
    id: 'ga4-view-item-list',
    name: 'GA4 view_item_list requires items[] + list context',
    enabled: false,
    scope: { eventName: 'view_item_list' },
    checks: [
      {
        type: 'required_key',
        key: 'ecommerce.items',
        message: 'Missing ecommerce.items[] on view_item_list',
        severity: 'warning',
      },
      {
        type: 'required_key',
        key: 'ecommerce.item_list_id',
        message: 'Missing ecommerce.item_list_id (recommended)',
        severity: 'warning',
      },
      {
        type: 'required_key',
        key: 'ecommerce.item_list_name',
        message: 'Missing ecommerce.item_list_name (recommended)',
        severity: 'warning',
      },
    ],
  },

  // ─── sign_up ────────────────────────────────────────────────────────────
  {
    id: 'ga4-sign-up-method',
    name: 'GA4 sign_up recommends method',
    enabled: false,
    scope: { eventName: 'sign_up' },
    checks: [
      {
        type: 'required_key',
        key: 'method',
        message: 'Missing method on sign_up (recommended — e.g. Google, email)',
        severity: 'warning',
      },
    ],
  },

  // ─── login ──────────────────────────────────────────────────────────────
  {
    id: 'ga4-login-method',
    name: 'GA4 login recommends method',
    enabled: false,
    scope: { eventName: 'login' },
    checks: [
      {
        type: 'required_key',
        key: 'method',
        message: 'Missing method on login (recommended)',
        severity: 'warning',
      },
    ],
  },

  // ─── generate_lead ──────────────────────────────────────────────────────
  {
    id: 'ga4-generate-lead-value',
    name: 'GA4 generate_lead recommends value + currency',
    enabled: false,
    scope: { eventName: 'generate_lead' },
    checks: [
      {
        type: 'required_key',
        key: 'value',
        message: 'Missing value on generate_lead (recommended)',
        severity: 'warning',
      },
      {
        type: 'required_key',
        key: 'currency',
        message: 'Missing currency on generate_lead (recommended)',
        severity: 'warning',
      },
    ],
  },

  // ─── CROSS-EVENT VALUE/RULES ────────────────────────────────────────────

  // Items[] array type — applies to all e-commerce events with items
  {
    id: 'ga4-ecommerce-items-array',
    name: 'GA4 ecommerce.items must be an array',
    enabled: true,
    scope: {
      eventName: [
        'purchase',
        'view_item',
        'add_to_cart',
        'view_cart',
        'remove_from_cart',
        'begin_checkout',
        'select_item',
        'view_item_list',
      ],
    },
    checks: [
      {
        type: 'key_type',
        key: 'ecommerce.items',
        valueType: 'array',
        message: 'ecommerce.items must be an array',
        severity: 'error',
      },
    ],
  },

  // No undefined values — applies to all e-commerce events (fallback to custom check)
  {
    id: 'ga4-no-undefined',
    name: 'GA4 e-commerce events have no undefined values',
    enabled: false,
    scope: {
      eventName: [
        'purchase',
        'view_item',
        'add_to_cart',
        'view_cart',
        'remove_from_cart',
        'begin_checkout',
        'refund',
      ],
    },
    checks: [
      {
        type: 'custom',
        message: 'Contains undefined values (not serializable to GA4 Measurement Protocol)',
        severity: 'warning',
      },
    ],
  },
];
