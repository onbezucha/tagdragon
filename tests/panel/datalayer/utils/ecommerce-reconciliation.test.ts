import { describe, it, expect } from 'vitest';
import { reconcileEcommerce } from '@/panel/datalayer/utils/ecommerce-reconciliation';
import type { DataLayerPush } from '@/types/datalayer';

function makePush(overrides: Partial<DataLayerPush> = {}): DataLayerPush {
  return {
    id: 1,
    source: 'gtm',
    sourceLabel: 'GTM',
    pushIndex: 0,
    timestamp: '2025-07-28T14:32:00.000Z',
    data: {},
    cumulativeState: null,
    _eventName: 'purchase',
    _ecommerceType: 'purchase',
    ...overrides,
  };
}

describe('reconcileEcommerce', () => {
  it('returns null for non-e-commerce pushes', () => {
    const push = makePush({
      data: { event: 'page_view' },
      _eventName: 'page_view',
      _ecommerceType: null,
    });
    expect(reconcileEcommerce(push)).toBeNull();
  });

  it('detects revenue mismatch when declared value differs from items sum', () => {
    const push = makePush({
      data: {
        event: 'purchase',
        ecommerce: {
          transaction_id: 'TXN-001',
          value: 130,
          currency: 'EUR',
          items: [
            { item_id: 'SKU1', item_name: 'T-Shirt', price: 49, quantity: 2 },
            { item_id: 'SKU2', item_name: 'Hoodie', price: 28, quantity: 1 },
          ],
        },
      },
    });
    const result = reconcileEcommerce(push)!;
    expect(result.mismatch).toBe(true);
    expect(result.mismatchAmount).toBeCloseTo(4, 1); // 130 - 126 = 4
    expect(result.itemsTotal).toBeCloseTo(126, 1);
  });

  it('does NOT flag mismatch within tolerance', () => {
    const push = makePush({
      data: {
        ecommerce: {
          transaction_id: 'TXN-002',
          value: 100.005,
          currency: 'USD',
          items: [{ item_id: 'A', price: 100, quantity: 1 }],
        },
      },
    });
    const result = reconcileEcommerce(push)!;
    expect(result.mismatch).toBe(false);
  });

  it('validates currency against ISO 4217', () => {
    const validPush = makePush({
      data: {
        ecommerce: { currency: 'EUR', value: 10, items: [] },
      },
    });
    expect(reconcileEcommerce(validPush)!.currencyValid).toBe(true);

    const invalidPush = makePush({
      data: {
        ecommerce: { currency: 'eur', value: 10, items: [] },
      },
    });
    expect(reconcileEcommerce(invalidPush)!.currencyValid).toBe(false);
  });

  it('flags missing required fields for purchase', () => {
    const push = makePush({
      data: {
        ecommerce: {
          // missing transaction_id, value, currency
          items: [{ item_id: 'A' }],
        },
      },
    });
    const result = reconcileEcommerce(push)!;
    expect(result.missingRequired).toContain('currency');
    expect(result.missingRequired).toContain('value');
    expect(result.missingRequired).toContain('transaction_id');
  });

  it('flags empty items array', () => {
    const push = makePush({
      data: {
        ecommerce: {
          transaction_id: 'X',
          value: 100,
          currency: 'EUR',
          items: [],
        },
      },
    });
    const result = reconcileEcommerce(push)!;
    expect(result.missingRequired).toContain('items (empty)');
  });

  it('flags missing items[].price', () => {
    const push = makePush({
      data: {
        ecommerce: {
          transaction_id: 'X',
          value: 100,
          currency: 'EUR',
          items: [{ item_id: 'A', item_name: 'Item' }],
        },
      },
    });
    const result = reconcileEcommerce(push)!;
    expect(result.items[0].issues).toContain('missing price');
  });

  it('flags items missing both item_id and item_name', () => {
    const push = makePush({
      data: {
        ecommerce: {
          transaction_id: 'X',
          value: 10,
          currency: 'EUR',
          items: [{ price: 10, quantity: 1 }],
        },
      },
    });
    const result = reconcileEcommerce(push)!;
    expect(result.items[0].issues).toContain('missing both item_id and item_name');
  });

  it('coerces string price to number', () => {
    const push = makePush({
      data: {
        ecommerce: {
          transaction_id: 'X',
          value: 49,
          currency: 'EUR',
          items: [{ item_id: 'A', price: '49.00', quantity: 1 }],
        },
      },
    });
    const result = reconcileEcommerce(push)!;
    expect(result.items[0].price).toBe(49);
    expect(result.itemsTotal).toBe(49);
    expect(result.mismatch).toBe(false);
  });

  it('extracts transaction_id from UA legacy structure', () => {
    const push = makePush({
      data: {
        ecommerce: {
          purchase: {
            actionField: { id: 'TXN-UA-001', revenue: 50 },
          },
          items: [{ item_id: 'A', price: 50, quantity: 1 }],
        },
      },
    });
    const result = reconcileEcommerce(push)!;
    expect(result.transactionId).toBe('TXN-UA-001');
    expect(result.declaredValue).toBe(50);
  });

  it('extracts items from UA legacy ecommerce.purchase.products', () => {
    const push = makePush({
      data: {
        ecommerce: {
          value: 100,
          currency: 'USD',
          purchase: {
            actionField: { id: 'TXN-UA' },
            products: [{ id: 'P1', price: 100, quantity: 1 }],
          },
        },
      },
    });
    const result = reconcileEcommerce(push)!;
    expect(result.itemCount).toBe(1);
    expect(result.items[0].id).toBe('P1');
  });

  it('detects negative price', () => {
    const push = makePush({
      data: {
        ecommerce: {
          transaction_id: 'X',
          value: -10,
          currency: 'EUR',
          items: [{ item_id: 'A', price: -10, quantity: 1 }],
        },
      },
    });
    const result = reconcileEcommerce(push)!;
    expect(result.items[0].issues).toContain('negative price');
  });

  it('flags non-positive quantity', () => {
    const push = makePush({
      data: {
        ecommerce: {
          transaction_id: 'X',
          value: 0,
          currency: 'EUR',
          items: [{ item_id: 'A', price: 10, quantity: 0 }],
        },
      },
    });
    const result = reconcileEcommerce(push)!;
    expect(result.items[0].issues).toContain('quantity must be positive');
  });
});
