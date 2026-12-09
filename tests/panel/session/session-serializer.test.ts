import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock dlState BEFORE importing the serializer
const mockGetAllDlEntries = vi.fn(() => []);
const mockGetDlSources = vi.fn(() => new Set());
const mockGetDlSourceLabels = vi.fn(() => new Map());
const mockGetCorrelationWindow = vi.fn(() => 2000);
const mockGetValidationErrors = vi.fn(() => []);

vi.mock('@/panel/datalayer/state', () => ({
  getAllDlEntries: () => mockGetAllDlEntries(),
  getDlSources: () => mockGetDlSources(),
  getDlSourceLabels: () => mockGetDlSourceLabels(),
  getCorrelationWindow: () => mockGetCorrelationWindow(),
  getValidationErrors: (id: number) => mockGetValidationErrors(id) ?? [],
}));

vi.mock('@/panel/state/consent-timeline', () => ({
  getAllConsentSnapshots: () => [],
}));

vi.mock('@/panel/state', () => ({
  getAllRequests: () => [],
}));

vi.mock('@/panel/datalayer/utils/correlation', () => ({
  findCorrelatedRequests: () => [],
}));

vi.mock('@/panel/datalayer/utils/consent-matcher', () => ({
  matchConsentToPush: () => ({
    status: 'no-snapshot',
    snapshotTimestamp: null,
    cmpName: null,
    deniedCategories: [],
    googleConsentMode: null,
    isViolation: false,
    violatedCategory: null,
  }),
}));

import { serializeSession } from '@/panel/session/session-serializer';
import { PII_ECOMMERCE_FIELDS } from '@/shared/constants';

beforeEach(() => {
  mockGetAllDlEntries.mockReturnValue([]);
  mockGetDlSources.mockReturnValue(new Set());
  mockGetDlSourceLabels.mockReturnValue(new Map());
  mockGetValidationErrors.mockReturnValue([]);
});

describe('serializeSession', () => {
  it('produces empty session when no pushes exist', () => {
    const session = serializeSession();
    expect(session.schemaVersion).toBe(1);
    expect(session.id).toMatch(/^[0-9a-f-]{36}$/); // UUID
    expect(session.entries).toEqual([]);
    expect(session.metadata.totalPushes).toBe(0);
    expect(session.metadata.ecommerceEvents).toBe(0);
    expect(session.metadata.consentViolations).toBe(0);
    expect(session.metadata.validationErrors).toBe(0);
    expect(session.metadata.duration).toBe(0);
  });

  it('snapshot is atomic — all reads happen synchronously', () => {
    let callCount = 0;
    mockGetAllDlEntries.mockImplementation(() => {
      callCount++;
      return [];
    });
    serializeSession();
    expect(callCount).toBe(1); // Called exactly once (single tick)
  });

  it('redacts PII fields under ecommerce.* paths', () => {
    mockGetAllDlEntries.mockReturnValue([
      {
        id: 1,
        source: 'gtm',
        sourceLabel: 'GTM',
        pushIndex: 0,
        timestamp: '2025-07-28T14:32:00.000Z',
        data: {
          event: 'purchase',
          ecommerce: {
            transaction_id: 'TXN-001',
            value: 100,
            currency: 'EUR',
            customer_email: 'john@example.com',
            customer_phone: '+420123456789',
            customer_id: 'CUST-12345',
            items: [{ item_id: 'A', price: 50 }],
          },
        },
        cumulativeState: null,
        _eventName: 'purchase',
        _ecommerceType: 'purchase',
        _consentMatch: undefined, // transient cache — must be excluded
        _searchIndex: undefined,
        _ts: undefined,
      } as any,
    ]);

    const session = serializeSession();
    const data = session.entries[0].data as any;
    expect(data.ecommerce.transaction_id).toBe('TXN-001'); // non-PII: untouched
    expect(data.ecommerce.value).toBe(100); // non-PII: untouched
    expect(data.ecommerce.currency).toBe('EUR'); // non-PII: untouched
    expect(data.ecommerce.customer_email).toBe('[REDACTED]'); // PII: redacted
    expect(data.ecommerce.customer_phone).toBe('[REDACTED]'); // PII: redacted
    expect(data.ecommerce.customer_id).toBe('[REDACTED]'); // PII: redacted
    // Items array must remain untouched (no PII inside)
    expect(data.ecommerce.items[0].item_id).toBe('A');
  });

  it('does NOT redact PII fields outside ecommerce.* paths', () => {
    mockGetAllDlEntries.mockReturnValue([
      {
        id: 1,
        source: 'gtm',
        sourceLabel: 'GTM',
        pushIndex: 0,
        timestamp: '2025-07-28T14:32:00.000Z',
        data: {
          event: 'login',
          user_id: 'usr_12345', // NOT in ecommerce — must remain
          user_email: 'alice@example.com', // NOT in ecommerce — must remain
        },
        cumulativeState: null,
        _eventName: 'login',
        _ecommerceType: null,
      } as any,
    ]);

    const session = serializeSession();
    const data = session.entries[0].data as any;
    expect(data.user_id).toBe('usr_12345');
    expect(data.user_email).toBe('alice@example.com');
  });

  it('redacts nested e-commerce paths (ecommerce.purchase.actionField.email)', () => {
    mockGetAllDlEntries.mockReturnValue([
      {
        id: 1,
        source: 'gtm',
        sourceLabel: 'GTM',
        pushIndex: 0,
        timestamp: '2025-07-28T14:32:00.000Z',
        data: {
          event: 'purchase',
          ecommerce: {
            purchase: {
              actionField: {
                id: 'TXN-001',
                email: 'nested@example.com', // PII deep in ecommerce
              },
            },
          },
        },
        cumulativeState: null,
        _eventName: 'purchase',
        _ecommerceType: 'purchase',
      } as any,
    ]);

    const session = serializeSession();
    const data = session.entries[0].data as any;
    expect(data.ecommerce.purchase.actionField.email).toBe('[REDACTED]');
    expect(data.ecommerce.purchase.actionField.id).toBe('TXN-001'); // non-PII
  });

  it('excludes transient caches (_consentMatch, _searchIndex, _ts, cumulativeState)', () => {
    mockGetAllDlEntries.mockReturnValue([
      {
        id: 1,
        source: 'gtm',
        sourceLabel: 'GTM',
        pushIndex: 0,
        timestamp: '2025-07-28T14:32:00.000Z',
        data: { event: 'purchase' },
        cumulativeState: {
          /* large */
        },
        _eventName: 'purchase',
        _consentMatch: {
          /* large object */
        } as any,
        _searchIndex: 'cached string',
        _ts: 12345,
      } as any,
    ]);

    const session = serializeSession();
    const stored = session.entries[0] as any;
    // Transient fields should NOT appear in serialized form
    expect(stored._consentMatch).toBeUndefined();
    expect(stored._searchIndex).toBeUndefined();
    expect(stored._ts).toBeUndefined();
    expect(stored.cumulativeState).toBeUndefined();
  });

  it('correctly counts metadata for multiple pushes with ecommerce + validation', () => {
    mockGetAllDlEntries.mockReturnValue([
      pushEntry(1, 'purchase', 'purchase'),
      pushEntry(2, 'view_item', 'view_item'),
      pushEntry(3, 'page_view', null),
    ] as any[]);

    // 2 errors on push 1, 1 error on push 2
    mockGetValidationErrors.mockImplementation((id: number) => {
      if (id === 1) return [{ severity: 'error', ruleId: 'r1', ruleName: 'n1', checkMessage: 'm' }];
      if (id === 2) return [{ severity: 'error', ruleId: 'r2', ruleName: 'n2', checkMessage: 'm' }];
      return [];
    });

    const session = serializeSession();
    expect(session.metadata.totalPushes).toBe(3);
    expect(session.metadata.ecommerceEvents).toBe(2); // purchase + view_item
    expect(session.metadata.validationErrors).toBe(2);
  });

  it('PII_ECOMMERCE_FIELDS set contains expected fields (sanity check)', () => {
    // Guard against accidental removal from shared/constants.ts
    expect(PII_ECOMMERCE_FIELDS.has('email')).toBe(true);
    expect(PII_ECOMMERCE_FIELDS.has('customer_email')).toBe(true);
    expect(PII_ECOMMERCE_FIELDS.has('phone')).toBe(true);
    expect(PII_ECOMMERCE_FIELDS.has('customer_id')).toBe(true);
    // Non-PII should not be in the set
    expect(PII_ECOMMERCE_FIELDS.has('transaction_id')).toBe(false);
    expect(PII_ECOMMERCE_FIELDS.has('value')).toBe(false);
  });
});

function pushEntry(id: number, eventName: string, ecType: string | null): unknown {
  return {
    id,
    source: 'gtm',
    sourceLabel: 'GTM',
    pushIndex: id - 1,
    timestamp: `2025-07-28T14:32:0${id}.000Z`,
    data: { event: eventName, ...(ecType ? { ecommerce: { transaction_id: `T${id}` } } : {}) },
    cumulativeState: null,
    _eventName: eventName,
    _ecommerceType: ecType,
  };
}
