import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConsentMatchResult } from '@/panel/datalayer/utils/consent-matcher';
import type { DataLayerPush, ValidationResult } from '@/types/datalayer';

const mocks = vi.hoisted(() => ({
  getAllDlPushes: vi.fn(() => [] as DataLayerPush[]),
  getValidationErrors: vi.fn(() => [] as ValidationResult[]),
  matchConsentToPush: vi.fn(),
}));

vi.mock('@/panel/datalayer/state', () => ({
  getAllDlPushes: mocks.getAllDlPushes,
  getDlFilteredIds: vi.fn(() => new Set<number>()),
  getDlSelectedId: vi.fn(() => null),
  getDlPushById: vi.fn(() => undefined),
  getValidationErrors: mocks.getValidationErrors,
  getDlSortField: vi.fn(() => 'time'),
  getDlSortOrder: vi.fn(() => 'asc'),
  getAllDlEntries: vi.fn(() => []),
  getDlNavMarkers: vi.fn(() => []),
}));

vi.mock('@/panel/state', () => ({
  getConfig: vi.fn(() => ({ timestampFormat: 'absolute' })),
}));

vi.mock('@/panel/datalayer/utils/consent-matcher', () => ({
  matchConsentToPush: mocks.matchConsentToPush,
}));

vi.mock('@/panel/utils/dom', () => ({ DOM: {} }));
vi.mock('@/panel/components/status-bar', () => ({ updateDlStatusBar: vi.fn() }));
vi.mock('@/panel/utils/export', () => ({ downloadJson: vi.fn() }));
vi.mock('@/panel/utils/nav-divider', () => ({ createNavDivider: vi.fn() }));

import { createDlPushRow } from '@/panel/datalayer/components/push-list';

function consent(overrides: Partial<ConsentMatchResult> = {}): ConsentMatchResult {
  return {
    status: 'granted',
    snapshotTimestamp: null,
    cmpName: null,
    deniedCategories: [],
    googleConsentMode: null,
    isViolation: false,
    violatedCategory: null,
    ...overrides,
  };
}

function push(overrides: Partial<DataLayerPush> = {}): DataLayerPush {
  return {
    id: 1,
    source: 'gtm',
    sourceLabel: 'GTM',
    pushIndex: 5,
    timestamp: '2025-07-22T14:32:01.000Z',
    data: { event: 'purchase' },
    cumulativeState: null,
    _eventName: 'purchase',
    ...overrides,
  } as DataLayerPush;
}

beforeEach(() => {
  mocks.getAllDlPushes.mockReturnValue([]);
  mocks.getValidationErrors.mockReturnValue([]);
  mocks.matchConsentToPush.mockReturnValue(consent());
});

describe('createDlPushRow redesign', () => {
  it('renders a source stripe, header, and metadata row without the legacy preview', () => {
    const row = createDlPushRow(push(), true, vi.fn());

    expect(row.dataset['source']).toBe('gtm');
    expect(row.querySelector('.dl-push-stripe')).not.toBeNull();
    expect(row.querySelector('.dl-push-header')?.textContent).toContain('purchase');
    expect(row.querySelector('.dl-push-header')?.textContent).toContain('#5');
    expect(row.querySelector('.dl-push-meta')).not.toBeNull();
    expect(row.querySelector('.dl-push-preview')).toBeNull();
    expect(row.querySelector('.dl-push-primary')).toBeNull();
  });

  it('renders structured ecommerce, correlation, diff, and validation metadata', () => {
    mocks.getValidationErrors.mockReturnValue([
      { severity: 'error', ruleName: 'Required', checkMessage: 'Missing value' },
      { severity: 'warning', ruleName: 'Recommended', checkMessage: 'Missing coupon' },
    ] as ValidationResult[]);
    const row = createDlPushRow(
      push({
        data: {
          event: 'purchase',
          ecommerce: {
            currency: 'EUR',
            value: 128,
            transaction_id: '#8843',
            items: [{ item_id: '1' }, { item_id: '2' }, { item_id: '3' }],
          },
        },
        _correlatedCount: 3,
        _diffCount: 2,
      }),
      true,
      vi.fn()
    );

    expect(row.querySelector('.dl-meta-ec')?.textContent).toBe('EUR 128 · 3 items');
    expect((row.querySelector('.dl-meta-ec') as HTMLElement)?.title).toContain('tx:#8843');
    expect(row.querySelector('.dl-meta-corr')?.textContent).toBe('→3');
    expect(row.querySelector('.dl-meta-diff')?.textContent).toBe('±2');
    expect(row.querySelector('.dl-meta-valid-error')?.textContent).toBe('✗ 1 error');
    expect(row.querySelector('.dl-meta-valid-warn')?.textContent).toBe('⚠ 1 warning');
  });

  it('renders consent violation metadata from the cached match', () => {
    const row = createDlPushRow(
      push({
        _consentMatch: consent({
          status: 'partial',
          deniedCategories: ['analytics_storage'],
          isViolation: true,
          violatedCategory: 'analytics_storage',
        }),
      }),
      true,
      vi.fn()
    );

    expect(row.querySelector('.dl-meta-consent-violation')?.textContent).toBe(
      '🔴 analytics_storage denied'
    );
  });

  it('omits ecommerce and validation metadata when they are not present', () => {
    const row = createDlPushRow(push({ data: { event: 'page_view' } }), true, vi.fn());

    expect(row.querySelector('.dl-meta-ec')).toBeNull();
    expect(row.querySelector('.dl-meta-valid-error')).toBeNull();
    expect(row.querySelector('.dl-meta-valid-warn')).toBeNull();
  });
});
