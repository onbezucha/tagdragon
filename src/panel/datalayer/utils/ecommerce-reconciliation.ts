// ─── ECOMMERCE RECONCILIATION (Phase 3) ────────────────────────────────────
// Detects revenue mismatch (declared value vs sum of items), per-item validation,
// and currency ISO 4217 checks. Pure function — no DOM, no Chrome API.

import type { DataLayerPush } from '@/types/datalayer';

// ─── ISO 4217 CURRENCY CODES (top 50 most common) ──────────────────────────

const ISO_4217_CURRENCIES = new Set([
  'EUR',
  'USD',
  'GBP',
  'JPY',
  'CHF',
  'CAD',
  'AUD',
  'NZD',
  'CNY',
  'HKD',
  'SEK',
  'NOK',
  'DKK',
  'PLN',
  'CZK',
  'HUF',
  'RON',
  'TRY',
  'RUB',
  'INR',
  'BRL',
  'MXN',
  'ARS',
  'CLP',
  'COP',
  'PEN',
  'ZAR',
  'AED',
  'SAR',
  'ILS',
  'SGD',
  'MYR',
  'THB',
  'IDR',
  'PHP',
  'KRW',
  'TWD',
  'VND',
  'EGP',
  'NGN',
  'MAD',
  'TND',
  'KES',
  'GHS',
  'UAH',
  'KZT',
  'BGN',
  'HRK',
  'RSD',
  'ISK',
]);

export interface ItemValidation {
  index: number;
  id: string;
  name: string;
  quantity: number;
  price: number;
  hasId: boolean;
  hasName: boolean;
  issues: string[];
}

export interface EcommerceReconciliation {
  eventName: string;
  currency: string | null;
  currencyValid: boolean;
  declaredValue: number | null;
  itemsTotal: number | null;
  mismatch: boolean;
  mismatchAmount: number | null;
  itemCount: number;
  items: ItemValidation[];
  missingRequired: string[];
  transactionId: string | null;
}

// ─── HELPERS ────────────────────────────────────────────────────────────────

function coerceNumber(value: unknown): number | null {
  if (typeof value === 'number' && !isNaN(value)) return value;
  if (typeof value === 'string') {
    const n = Number(value);
    return isNaN(n) ? null : n;
  }
  return null;
}

function extractItems(data: Record<string, unknown>): unknown[] | null {
  const ec = data['ecommerce'] as Record<string, unknown> | undefined;
  if (!ec) return null;

  // GA4: ecommerce.items
  if (Array.isArray(ec['items'])) return ec['items'];

  // UA legacy: ecommerce.purchase.products
  const purchase = ec['purchase'] as Record<string, unknown> | undefined;
  if (purchase && Array.isArray(purchase['products'])) return purchase['products'];

  // UA legacy: ecommerce.checkout.products
  const checkout = ec['checkout'] as Record<string, unknown> | undefined;
  if (checkout && Array.isArray(checkout['products'])) return checkout['products'];

  return null;
}

function extractTransactionId(data: Record<string, unknown>): string | null {
  const ec = data['ecommerce'] as Record<string, unknown> | undefined;
  if (!ec) return null;
  if (typeof ec['transaction_id'] === 'string') return ec['transaction_id'];
  if (typeof ec['transactionId'] === 'string') return ec['transactionId'];
  const purchase = ec['purchase'] as Record<string, unknown> | undefined;
  if (purchase) {
    const af = purchase['actionField'] as Record<string, unknown> | undefined;
    if (af && typeof af['id'] !== 'undefined') return String(af['id']);
  }
  return null;
}

// ─── MAIN FUNCTION ─────────────────────────────────────────────────────────

const DEFAULT_TOLERANCE = 0.01;

export function reconcileEcommerce(
  push: DataLayerPush,
  tolerance: number = DEFAULT_TOLERANCE
): EcommerceReconciliation | null {
  const data = push.data as Record<string, unknown>;

  // Only e-commerce pushes
  if (!data['ecommerce']) return null;

  const eventName = (push._eventName as string | undefined) ?? '';

  // Currency (GA4: ecommerce.currency)
  const ec = data['ecommerce'] as Record<string, unknown>;
  let currency: string | null = null;
  if (typeof ec['currency'] === 'string') currency = ec['currency'];
  const currencyValid = currency !== null && ISO_4217_CURRENCIES.has(currency);

  // Declared value
  let declaredValue: number | null = coerceNumber(ec['value']);
  if (declaredValue === null) {
    // UA legacy: ecommerce.purchase.actionField.revenue
    const purchase = ec['purchase'] as Record<string, unknown> | undefined;
    if (purchase) {
      const af = purchase['actionField'] as Record<string, unknown> | undefined;
      if (af) declaredValue = coerceNumber(af['revenue']);
    }
  }

  // Items
  const rawItems = extractItems(data);
  const missingRequired: string[] = [];
  let itemsTotal: number | null = null;
  const items: ItemValidation[] = [];

  if (rawItems === null) {
    missingRequired.push('items');
  } else if (rawItems.length === 0) {
    missingRequired.push('items (empty)');
  } else {
    let sum = 0;
    for (let i = 0; i < rawItems.length; i++) {
      const raw = rawItems[i];
      if (!raw || typeof raw !== 'object') {
        missingRequired.push(`items[${i}] (not an object)`);
        continue;
      }
      const item = raw as Record<string, unknown>;
      const id = String(item['item_id'] ?? item['id'] ?? item['sku'] ?? '');
      const name = String(item['item_name'] ?? item['name'] ?? '');
      const quantity = coerceNumber(item['quantity']) ?? 1;
      const price = coerceNumber(item['price']) ?? 0;
      const hasId = id.length > 0;
      const hasName = name.length > 0;

      const issues: string[] = [];
      if (!hasId && !hasName) {
        issues.push('missing both item_id and item_name');
      }
      if (price < 0) {
        issues.push('negative price');
      }
      if (quantity <= 0) {
        issues.push('quantity must be positive');
      }
      if (item['price'] === undefined) {
        issues.push('missing price');
      } else if (coerceNumber(item['price']) === null) {
        issues.push('price is not a number');
      }

      items.push({ index: i, id, name, quantity, price, hasId, hasName, issues });
      sum += price * quantity;
    }
    itemsTotal = Math.round(sum * 100) / 100; // Round to 2 decimals
  }

  // Mismatch
  let mismatch = false;
  let mismatchAmount: number | null = null;
  if (declaredValue !== null && itemsTotal !== null) {
    mismatchAmount = Math.round((declaredValue - itemsTotal) * 100) / 100;
    mismatch = Math.abs(mismatchAmount) > tolerance;
  }

  // Required field detection (GA4 spec for purchase)
  // Note: eventName is from push metadata, not pushed data
  if (currency === null) missingRequired.push('currency');
  if (declaredValue === null) missingRequired.push('value');
  if (!extractTransactionId(data)) missingRequired.push('transaction_id');

  return {
    eventName,
    currency,
    currencyValid,
    declaredValue,
    itemsTotal,
    mismatch,
    mismatchAmount,
    itemCount: items.length,
    items,
    missingRequired,
    transactionId: extractTransactionId(data),
  };
}
