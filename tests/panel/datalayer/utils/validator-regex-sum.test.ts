// ─── VALIDATION ENGINE EXTENSION TESTS ──────────────────────────────────────
// Phase 1.1 — regex_match + sum_check types + severity propagation

import { describe, it, expect } from 'vitest';
import { validatePush } from '../../../../src/panel/datalayer/utils/validator';
import type { ValidationCheck, ValidationRule } from '@/types/datalayer';
import type { DataLayerPush } from '@/types/datalayer';

function makePush(data: Record<string, unknown>, eventName?: string): DataLayerPush {
  return {
    id: 1,
    source: 'gtm',
    sourceLabel: 'GTM',
    pushIndex: 0,
    timestamp: new Date().toISOString(),
    data,
    cumulativeState: null,
    _eventName: eventName,
    _ecommerceType: null,
    _ts: Date.now(),
  };
}

function makeRule(checks: ValidationCheck[], scope: ValidationRule['scope'] = {}): ValidationRule {
  return {
    id: 'test-rule',
    name: 'Test rule',
    enabled: true,
    scope,
    checks,
  };
}

// ─── regex_match checks ───────────────────────────────────────────────────

describe('regex_match checks', () => {
  it('flags value that does not match the pattern', () => {
    const push = makePush({ currency: 'eur' });
    const result = validatePush(push, [
      makeRule([
        {
          type: 'regex_match',
          key: 'currency',
          pattern: '^[A-Z]{3}$',
          message: 'must be ISO 4217',
        },
      ]),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].failedKey).toBe('currency');
    expect(result[0].severity).toBe('error');
  });

  it('passes when value matches the pattern', () => {
    const push = makePush({ currency: 'EUR' });
    const result = validatePush(push, [
      makeRule([
        {
          type: 'regex_match',
          key: 'currency',
          pattern: '^[A-Z]{3}$',
          message: 'must be ISO 4217',
        },
      ]),
    ]);
    expect(result).toHaveLength(0);
  });

  it('skips missing keys (does not flag absence as regex failure)', () => {
    const push = makePush({});
    const result = validatePush(push, [
      makeRule([
        {
          type: 'regex_match',
          key: 'currency',
          pattern: '^[A-Z]{3}$',
          message: 'must be ISO 4217',
        },
      ]),
    ]);
    expect(result).toHaveLength(0);
  });

  it('skips non-string values', () => {
    const push = makePush({ currency: 123 });
    const result = validatePush(push, [
      makeRule([
        {
          type: 'regex_match',
          key: 'currency',
          pattern: '^[A-Z]{3}$',
          message: 'must be ISO 4217',
        },
      ]),
    ]);
    expect(result).toHaveLength(0);
  });

  it('handles dot-notation paths', () => {
    const push = makePush({ ecommerce: { currency: 'eur' } });
    const result = validatePush(push, [
      makeRule([
        {
          type: 'regex_match',
          key: 'ecommerce.currency',
          pattern: '^[A-Z]{3}$',
          message: 'must be ISO 4217',
        },
      ]),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].failedKey).toBe('ecommerce.currency');
  });

  it('fails silently on invalid regex pattern (no crash)', () => {
    const push = makePush({ currency: 'EUR' });
    const result = validatePush(push, [
      makeRule([{ type: 'regex_match', key: 'currency', pattern: '[invalid(', message: 'broken' }]),
    ]);
    expect(result).toHaveLength(0);
  });

  it('propagates severity (warning vs error)', () => {
    const push = makePush({ currency: 'eur' });
    const result = validatePush(push, [
      makeRule([
        {
          type: 'regex_match',
          key: 'currency',
          pattern: '^[A-Z]{3}$',
          message: 'must be ISO 4217',
          severity: 'warning',
        },
      ]),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].severity).toBe('warning');
  });
});

// ─── sum_check checks ─────────────────────────────────────────────────────

describe('sum_check checks', () => {
  it('flags when target != sum within tolerance', () => {
    const push = makePush({
      value: 200,
      items: [
        { price: 50, quantity: 2 },
        { price: 30, quantity: 2 },
      ], // sum=160, target=200
    });
    const result = validatePush(push, [
      makeRule([
        {
          type: 'sum_check',
          sumKeys: ['items.0.price', 'items.1.price'], // simple — just 50+30=80 vs 200
          sumTargetKey: 'value',
          tolerance: 0.01,
          message: 'value mismatch',
        },
      ]),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].failedKey).toBe('value');
  });

  it('passes when target equals sum within tolerance', () => {
    const push = makePush({
      value: 130,
      items: [{ price: 50 }, { price: 80 }], // sum=130, target=130
    });
    const result = validatePush(push, [
      makeRule([
        {
          type: 'sum_check',
          sumKeys: ['items.0.price', 'items.1.price'],
          sumTargetKey: 'value',
          tolerance: 0.01,
          message: 'value mismatch',
        },
      ]),
    ]);
    expect(result).toHaveLength(0);
  });

  it('passes when difference is within tolerance', () => {
    const push = makePush({
      value: 100.005,
      items: [{ price: 100 }], // sum=100, target=100.005, diff=0.005 < 0.01
    });
    const result = validatePush(push, [
      makeRule([
        {
          type: 'sum_check',
          sumKeys: ['items.0.price'],
          sumTargetKey: 'value',
          tolerance: 0.01,
          message: 'value mismatch',
        },
      ]),
    ]);
    expect(result).toHaveLength(0);
  });

  it('skips missing target key', () => {
    const push = makePush({ items: [{ price: 50 }] });
    const result = validatePush(push, [
      makeRule([
        {
          type: 'sum_check',
          sumKeys: ['items.0.price'],
          sumTargetKey: 'value',
          tolerance: 0.01,
          message: 'value mismatch',
        },
      ]),
    ]);
    expect(result).toHaveLength(0);
  });

  it('skips when target is not numeric', () => {
    const push = makePush({ items: [{ price: 50 }], value: 'not a number' });
    const result = validatePush(push, [
      makeRule([
        {
          type: 'sum_check',
          sumKeys: ['items.0.price'],
          sumTargetKey: 'value',
          tolerance: 0.01,
          message: 'value mismatch',
        },
      ]),
    ]);
    expect(result).toHaveLength(0);
  });

  it('skips when no sumKey contributes a valid number', () => {
    const push = makePush({ items: [{ name: 'foo' }], value: 100 });
    const result = validatePush(push, [
      makeRule([
        {
          type: 'sum_check',
          sumKeys: ['items.0.price'],
          sumTargetKey: 'value',
          tolerance: 0.01,
          message: 'value mismatch',
        },
      ]),
    ]);
    expect(result).toHaveLength(0);
  });

  it('mixed numeric and non-numeric sumKeys — sum only counts valid numbers', () => {
    const push = makePush({
      value: 130,
      items: [{ price: 50 }, { description: 'shipping' }, { price: 80 }], // 50 + 80 = 130 ✓
    });
    const result = validatePush(push, [
      makeRule([
        {
          type: 'sum_check',
          sumKeys: ['items.0.price', 'items.1.price', 'items.2.price'],
          sumTargetKey: 'value',
          tolerance: 0.01,
          message: 'value mismatch',
        },
      ]),
    ]);
    expect(result).toHaveLength(0);
  });

  it('uses default tolerance of 0.01 when not specified', () => {
    const push = makePush({
      value: 100.005,
      items: [{ price: 100 }], // diff=0.005 < 0.01 default
    });
    const result = validatePush(push, [
      makeRule([
        {
          type: 'sum_check',
          sumKeys: ['items.0.price'],
          sumTargetKey: 'value',
          message: 'value mismatch',
        },
      ]),
    ]);
    expect(result).toHaveLength(0);
  });
});

// ─── severity propagation on existing check types ─────────────────────────

describe('severity field on existing check types', () => {
  it('required_key defaults to error when severity omitted', () => {
    const push = makePush({});
    const result = validatePush(push, [
      makeRule([{ type: 'required_key', key: 'transaction_id', message: 'missing' }]),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].severity).toBe('error');
  });

  it('required_key can be downgraded to warning', () => {
    const push = makePush({});
    const result = validatePush(push, [
      makeRule([
        {
          type: 'required_key',
          key: 'affiliation',
          message: 'recommended',
          severity: 'warning',
        },
      ]),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].severity).toBe('warning');
  });
});
