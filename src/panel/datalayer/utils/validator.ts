// ─── VALIDATOR ENGINE ──────────────────────────────────────────────────────
// Rule-based validation for DataLayer pushes.

import { getNestedValue } from './nested-value';
import { GA4_SCHEMA_RULES } from './ga4-schema';

import type { DataLayerPush } from '@/types/datalayer';
import type { ValidationRule, ValidationResult, ValidationCheck } from '@/types/datalayer';

// ─── PRIVATE HELPERS ───────────────────────────────────────────────────────

// ─── STORAGE ────────────────────────────────────────────────────────────────

const STORAGE_KEY = 'rt_dl_validation_rules';

// ─── PRESET RULES ──────────────────────────────────────────────────────────

export const PRESET_RULES: ValidationRule[] = [
  // === LEGACY PRESETS (kept for backward compatibility — IDs persistované v chrome.storage) ===
  {
    id: 'preset-purchase-txid',
    name: 'Purchase requires transaction_id',
    enabled: true,
    scope: { eventName: 'purchase' },
    checks: [
      {
        // GA4 uses ecommerce.transaction_id, legacy/gtag pushes a top-level transaction_id —
        // either one is valid (requiring both flagged every correct purchase).
        type: 'required_key',
        key: 'ecommerce.transaction_id',
        anyOfKeys: ['ecommerce.transaction_id', 'transaction_id'],
        message: 'Missing transaction_id on purchase event',
      },
    ],
  },
  {
    id: 'preset-ecommerce-currency',
    name: 'E-commerce requires currency',
    enabled: true,
    scope: { ecommerceType: 'purchase' },
    checks: [
      { type: 'required_key', key: 'ecommerce.currency', message: 'Missing ecommerce.currency' },
    ],
  },
  {
    id: 'preset-pageview-location',
    name: 'Page view requires page_location',
    enabled: false,
    scope: { eventName: 'page_view' },
    checks: [
      { type: 'required_key', key: 'page_location', message: 'Missing page_location on page_view' },
    ],
  },
  {
    id: 'preset-ecommerce-items-array',
    name: 'E-commerce items must be array',
    enabled: false,
    scope: { ecommerceType: 'purchase' },
    checks: [
      {
        type: 'key_type',
        key: 'ecommerce.items',
        valueType: 'array',
        message: 'ecommerce.items must be an array',
      },
    ],
  },
  {
    id: 'preset-no-undefined',
    name: 'No undefined values',
    enabled: false,
    scope: {},
    checks: [{ type: 'custom', message: 'Contains undefined values' }],
  },

  // === GA4 E-COMMERCE SCHEMA (Phase 1.2 — PLAN-2025-07-21.md) ===
  // Note: Rules with severity='error' duplicate the legacy presets above
  // (per-eventName scope vs per-ecommerceType scope). We keep both so
  // backward-compatible tests pass, but GA4 rules are richer (currency regex,
  // sum checks, recommended/warning tiers).
  ...GA4_SCHEMA_RULES,
];

// ─── VALIDATE ──────────────────────────────────────────────────────────────

/**
 * Validate a DataLayer push against enabled rules.
 * @returns Array of validation errors (empty if all passed).
 */
export function validatePush(push: DataLayerPush, rules: ValidationRule[]): ValidationResult[] {
  const errors: ValidationResult[] = [];

  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (!matchesScope(push, rule.scope)) continue;

    for (const check of rule.checks) {
      const result = runCheck(push.data, check);
      if (result) {
        errors.push({
          ruleId: rule.id,
          ruleName: rule.name,
          checkMessage: result.message,
          failedKey: result.key,
          severity: check.severity ?? 'error',
        });
      }
    }
  }

  return errors;
}

// ─── RULE MANAGEMENT ───────────────────────────────────────────────────────

/**
 * Load validation rules from chrome.storage.local.
 * Merges persisted custom rules with preset rules.
 */
export async function loadValidationRules(): Promise<ValidationRule[]> {
  let persisted: Partial<Record<string, ValidationRule>> = {};
  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    persisted = (stored[STORAGE_KEY] as typeof persisted) ?? {};
  } catch {
    /* fallback to defaults */
  }

  // Build rules list: presets (with persisted enabled state) + custom rules
  const rules: ValidationRule[] = [];

  for (const preset of PRESET_RULES) {
    const saved = persisted[preset.id];
    if (saved) {
      // Merge persisted enabled state
      rules.push({ ...preset, enabled: saved.enabled ?? preset.enabled });
    } else {
      rules.push({ ...preset });
    }
  }

  // Add custom rules (IDs that don't match any preset)
  for (const [id, rule] of Object.entries(persisted)) {
    if (id.startsWith('custom-') && rule) {
      rules.push(rule);
    }
  }

  return rules;
}

/**
 * Save validation rules to chrome.storage.local.
 */
export async function saveValidationRules(rules: ValidationRule[]): Promise<void> {
  try {
    const toStore: Partial<Record<string, ValidationRule>> = {};
    for (const rule of rules) {
      toStore[rule.id] = rule;
    }
    await chrome.storage.local.set({ [STORAGE_KEY]: toStore });
  } catch {
    console.warn('TagDragon: Validation rules save failed');
  }
}

// ─── INTERNAL ──────────────────────────────────────────────────────────────

function matchesScope(push: DataLayerPush, scope: ValidationRule['scope']): boolean {
  // Source filter
  if (scope.source && push.source !== scope.source) return false;

  // Event name filter
  if (scope.eventName) {
    const pushEvent = push._eventName ?? '';
    const scopeEvents = Array.isArray(scope.eventName) ? scope.eventName : [scope.eventName];
    if (!scopeEvents.some((e) => pushEvent === e)) return false;
  }

  // E-commerce type filter
  if (scope.ecommerceType) {
    const ecType = push._ecommerceType;
    if (ecType !== scope.ecommerceType) return false;
  }

  return true;
}

/**
 * Value lookup with gtag awareness: a gtag() event is normalized to a flat object
 * (`{event:'purchase', value, items}`), so `ecommerce.x` rules also accept top-level `x`.
 */
function lookup(data: Record<string, unknown>, key: string): unknown {
  const nested = key.includes('.') ? getNestedValue(data, key) : data[key];
  if (nested === undefined && key.startsWith('ecommerce.') && data['_gtag']) {
    return data[key.slice('ecommerce.'.length)];
  }
  return nested;
}

function runCheck(
  data: Record<string, unknown>,
  check: ValidationCheck
): { message: string; key?: string } | null {
  switch (check.type) {
    case 'required_key': {
      const candidates = check.anyOfKeys?.length ? check.anyOfKeys : check.key ? [check.key] : [];
      if (candidates.length === 0) return null;
      const hasKey = candidates.some((k) =>
        k.includes('.') || k.startsWith('ecommerce.') ? lookup(data, k) !== undefined : k in data
      );
      return hasKey ? null : { message: check.message, key: check.key ?? candidates[0] };
    }

    case 'key_type': {
      if (!check.key || !check.valueType) return null;
      const val = lookup(data, check.key);
      if (val === undefined) return null; // Don't flag missing keys as type error
      const actualType = Array.isArray(val) ? 'array' : typeof val;
      if (actualType !== check.valueType) {
        return { message: check.message, key: check.key };
      }
      return null;
    }

    case 'forbidden_key': {
      if (!check.key) return null;
      const hasKey = check.key.includes('.')
        ? getNestedValue(data, check.key) !== undefined
        : check.key in data;
      return hasKey ? { message: check.message, key: check.key } : null;
    }

    case 'custom': {
      // Scan for undefined values
      if (hasUndefinedValues(data)) {
        return { message: check.message };
      }
      return null;
    }

    case 'regex_match': {
      if (!check.key || !check.pattern) return null;
      const val = lookup(data, check.key);
      if (val === undefined || val === null) return null; // Skip missing keys
      if (typeof val !== 'string') return null; // Only strings can match regex
      try {
        const re = new RegExp(check.pattern);
        return re.test(val) ? null : { message: check.message, key: check.key };
      } catch {
        // Invalid regex pattern — fail silently rather than breaking validation
        return null;
      }
    }

    case 'sum_check': {
      if (!check.sumKeys || !check.sumTargetKey) return null;
      // Get target value (the expected sum)
      const targetVal = check.sumTargetKey.includes('.')
        ? getNestedValue(data, check.sumTargetKey)
        : data[check.sumTargetKey];
      if (typeof targetVal !== 'number') return null;
      // Sum all the sumKeys values (only valid numbers contribute; rest are skipped)
      let sum = 0;
      let validCount = 0;
      for (const k of check.sumKeys) {
        const v = k.includes('.') ? getNestedValue(data, k) : data[k];
        if (typeof v === 'number') {
          sum += v;
          validCount++;
        }
      }
      if (validCount === 0) return null;
      const tolerance = check.tolerance ?? 0.01;
      const diff = Math.abs(sum - targetVal);
      return diff <= tolerance ? null : { message: check.message, key: check.sumTargetKey };
    }

    default:
      return null;
  }
}

function hasUndefinedValues(obj: unknown, depth = 0): boolean {
  if (depth > 5) return false; // Prevent infinite recursion
  if (obj === undefined) return true;
  if (obj === null || typeof obj !== 'object') return false;
  if (Array.isArray(obj)) {
    return obj.some((v) => hasUndefinedValues(v, depth + 1));
  }
  return Object.values(obj as Record<string, unknown>).some((v) =>
    hasUndefinedValues(v, depth + 1)
  );
}
