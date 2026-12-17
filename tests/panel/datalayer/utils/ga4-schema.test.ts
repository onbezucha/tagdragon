// ─── GA4 SCHEMA RULES TESTS ────────────────────────────────────────────────
// Phase 1.2 — Coverage of all 19 GA4 rules.

import { describe, it, expect } from 'vitest';
import { GA4_SCHEMA_RULES } from '../../../../src/panel/datalayer/utils/ga4-schema';
import { PRESET_RULES, validatePush } from '../../../../src/panel/datalayer/utils/validator';
import type { DataLayerPush } from '@/types/datalayer';

function makePush(
  data: Record<string, unknown>,
  eventName?: string,
  ecommerceType?: string
): DataLayerPush {
  return {
    id: 1,
    source: 'gtm',
    sourceLabel: 'GTM',
    pushIndex: 0,
    timestamp: new Date().toISOString(),
    data,
    cumulativeState: null,
    _eventName: eventName,
    _ecommerceType: ecommerceType as DataLayerPush['_ecommerceType'],
    _ts: Date.now(),
  };
}

// ─── GA4_SCHEMA_RULES coverage ──────────────────────────────────────────────

describe('GA4_SCHEMA_RULES', () => {
  it('exports an array of ValidationRule objects', () => {
    expect(Array.isArray(GA4_SCHEMA_RULES)).toBe(true);
    expect(GA4_SCHEMA_RULES.length).toBeGreaterThanOrEqual(15);
  });

  it('every GA4 rule has a unique id', () => {
    const ids = GA4_SCHEMA_RULES.map((r) => r.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it('every GA4 rule has at least one check with severity set', () => {
    for (const rule of GA4_SCHEMA_RULES) {
      expect(rule.checks.length).toBeGreaterThan(0);
      for (const check of rule.checks) {
        expect(['error', 'warning']).toContain(check.severity);
      }
    }
  });

  it('is included in PRESET_RULES', () => {
    const ga4Ids = GA4_SCHEMA_RULES.map((r) => r.id);
    const presetIds = PRESET_RULES.map((r) => r.id);
    for (const id of ga4Ids) {
      expect(presetIds).toContain(id);
    }
  });
});

// ─── purchase validation ───────────────────────────────────────────────────

describe('GA4 purchase', () => {
  // Both ecommerce.transaction_id AND legacy transaction_id kept (consistent with legacy preset)
  const validPurchase = {
    event: 'purchase',
    transaction_id: 'T-123',
    ecommerce: {
      transaction_id: 'T-123',
      value: 128,
      currency: 'EUR',
      items: [{ item_id: 'SKU1', item_name: 'T-Shirt', price: 64, quantity: 2 }],
    },
  };

  it('passes when all required fields are present', () => {
    const push = makePush(validPurchase, 'purchase');
    // Use only the GA4 rules (not legacy) for this test
    const errors = validatePush(push, GA4_SCHEMA_RULES).filter(
      (e) => e.ruleId.startsWith('ga4-purchase') && e.severity === 'error'
    );
    expect(errors).toHaveLength(0);
  });

  it('flags missing ecommerce.transaction_id', () => {
    const data = {
      ...validPurchase,
      ecommerce: { ...validPurchase.ecommerce, transaction_id: undefined },
    };
    delete (data.ecommerce as Record<string, unknown>).transaction_id;
    // either location satisfies the rule, so the legacy top-level id must be absent too
    delete (data as Record<string, unknown>).transaction_id;
    const push = makePush(data, 'purchase');
    const errors = validatePush(push, GA4_SCHEMA_RULES).filter(
      (e) => e.ruleId.startsWith('ga4-purchase') && e.checkMessage.includes('transaction_id')
    );
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].severity).toBe('error');
  });

  it('flags currency that is not ISO 4217 (lowercase)', () => {
    const data = structuredClone(validPurchase);
    (data.ecommerce as Record<string, unknown>).currency = 'eur';
    const push = makePush(data, 'purchase');
    const errors = validatePush(push, GA4_SCHEMA_RULES).filter((e) =>
      e.checkMessage.includes('ISO 4217')
    );
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].severity).toBe('error');
  });

  it('passes when currency is ISO 4217', () => {
    const data = structuredClone(validPurchase);
    (data.ecommerce as Record<string, unknown>).currency = 'USD';
    const push = makePush(data, 'purchase');
    const errors = validatePush(push, GA4_SCHEMA_RULES).filter((e) =>
      e.checkMessage.includes('ISO 4217')
    );
    expect(errors).toHaveLength(0);
  });

  it('flags missing ecommerce.items[]', () => {
    const data = structuredClone(validPurchase);
    delete (data.ecommerce as Record<string, unknown>).items;
    const push = makePush(data, 'purchase');
    const errors = validatePush(push, GA4_SCHEMA_RULES).filter((e) =>
      e.checkMessage.includes('items[]')
    );
    expect(errors.length).toBeGreaterThan(0);
  });
});

// ─── view_item, add_to_cart ────────────────────────────────────────────────

describe('GA4 view_item / add_to_cart / remove_from_cart', () => {
  const validEcommerce = {
    event: 'view_item',
    ecommerce: {
      currency: 'USD',
      value: 49,
      items: [{ item_id: 'A1', price: 49, quantity: 1 }],
    },
  };

  it('passes for valid view_item', () => {
    const push = makePush(validEcommerce, 'view_item');
    const errors = validatePush(push, GA4_SCHEMA_RULES).filter((e) => e.ruleId === 'ga4-view-item');
    expect(errors).toHaveLength(0);
  });

  it('flags view_item missing items[]', () => {
    const data = { ...validEcommerce, ecommerce: { ...validEcommerce.ecommerce } };
    delete (data.ecommerce as Record<string, unknown>).items;
    const push = makePush(data, 'view_item');
    const errors = validatePush(push, GA4_SCHEMA_RULES).filter((e) => e.ruleId === 'ga4-view-item');
    expect(errors.length).toBeGreaterThan(0);
  });

  it('passes for valid add_to_cart', () => {
    const push = makePush({ ...validEcommerce, event: 'add_to_cart' }, 'add_to_cart');
    const errors = validatePush(push, GA4_SCHEMA_RULES).filter(
      (e) => e.ruleId === 'ga4-add-to-cart'
    );
    expect(errors).toHaveLength(0);
  });

  it('flags ecommerce.items not being array when set to {}', () => {
    const data = {
      event: 'view_item',
      ecommerce: { currency: 'USD', value: 49, items: {} },
    };
    const push = makePush(data, 'view_item');
    const errors = validatePush(push, GA4_SCHEMA_RULES).filter((e) =>
      e.checkMessage.includes('must be an array')
    );
    expect(errors.length).toBeGreaterThan(0);
  });
});

// ─── refund, begin_checkout, view_cart ─────────────────────────────────────

describe('GA4 refund / begin_checkout / view_cart', () => {
  it('passes for valid refund', () => {
    const push = makePush(
      {
        event: 'refund',
        ecommerce: {
          transaction_id: 'T-456',
        },
      },
      'refund'
    );
    const errors = validatePush(push, GA4_SCHEMA_RULES).filter((e) =>
      e.ruleId.startsWith('ga4-refund')
    );
    expect(errors).toHaveLength(0);
  });

  it('flags refund without transaction_id', () => {
    const push = makePush({ event: 'refund' }, 'refund');
    const errors = validatePush(push, GA4_SCHEMA_RULES).filter(
      (e) => e.ruleId === 'ga4-refund-transaction-id'
    );
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].severity).toBe('error');
  });

  it('passes for valid begin_checkout (errors + warnings both)', () => {
    // Items is a recommendation = warning, not error
    const push = makePush(
      {
        event: 'begin_checkout',
        ecommerce: { currency: 'USD', value: 99 },
      },
      'begin_checkout'
    );
    const errors = validatePush(push, GA4_SCHEMA_RULES).filter(
      (e) => e.ruleId === 'ga4-begin-checkout' && e.severity === 'error'
    );
    expect(errors).toHaveLength(0);
    // But warnings should fire for missing items + coupon
    const warnings = validatePush(push, GA4_SCHEMA_RULES).filter(
      (e) => e.ruleId === 'ga4-begin-checkout' && e.severity === 'warning'
    );
    expect(warnings.length).toBeGreaterThan(0);
  });
});

// ─── Disabled rules (off by default) ───────────────────────────────────────

describe('GA4 disabled rules', () => {
  it('sign_up rule is disabled by default', () => {
    const rule = GA4_SCHEMA_RULES.find((r) => r.id === 'ga4-sign-up-method');
    expect(rule?.enabled).toBe(false);
  });

  it('affiliation recommendation is warning (recommended, not required)', () => {
    const rule = GA4_SCHEMA_RULES.find((r) => r.id === 'ga4-purchase-affiliation');
    expect(rule?.enabled).toBe(false); // Off by default
    const check = rule?.checks[0];
    expect(check?.severity).toBe('warning');
  });
});

// ─── Severity differentiation ──────────────────────────────────────────────

describe('GA4 severity differentiation', () => {
  it('required purchase field errors are severity=error', () => {
    const push = makePush({ event: 'purchase' }, 'purchase');
    const errors = validatePush(push, GA4_SCHEMA_RULES);
    // All purchase checks without data should fire as errors
    const purchaseErrors = errors.filter((e) => e.ruleId.startsWith('ga4-purchase'));
    expect(purchaseErrors.every((e) => e.severity === 'error')).toBe(true);
  });

  it('view_item_list warnings (recommended) are severity=warning', () => {
    // Enable the rule first (it's disabled by default)
    const rules = GA4_SCHEMA_RULES.map((r) =>
      r.id === 'ga4-view-item-list' ? { ...r, enabled: true } : r
    );
    const push = makePush({ event: 'view_item_list' }, 'view_item_list');
    const errors = validatePush(push, rules);
    const warnings = errors.filter((e) => e.ruleId === 'ga4-view-item-list');
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.every((e) => e.severity === 'warning')).toBe(true);
  });
});
