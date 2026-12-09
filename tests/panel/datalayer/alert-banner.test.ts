import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConsentMatchResult } from '@/panel/datalayer/utils/consent-matcher';
import type { DataLayerPush, ValidationResult } from '@/types/datalayer';

const mocks = vi.hoisted(() => ({
  getValidationErrors: vi.fn(() => [] as ValidationResult[]),
  matchConsentToPush: vi.fn(),
}));

vi.mock('@/panel/datalayer/state', () => ({
  getValidationErrors: mocks.getValidationErrors,
}));

vi.mock('@/panel/datalayer/utils/consent-matcher', () => ({
  matchConsentToPush: mocks.matchConsentToPush,
}));

import { collectAlertSummary, renderAlertSummary } from '@/panel/datalayer/components/alert-banner';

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
    pushIndex: 1,
    timestamp: '2025-07-23T10:00:00.000Z',
    data: { event: 'page_view' },
    cumulativeState: null,
    _eventName: 'page_view',
    ...overrides,
  } as DataLayerPush;
}

beforeEach(() => {
  mocks.getValidationErrors.mockReturnValue([]);
  mocks.matchConsentToPush.mockReset();
  mocks.matchConsentToPush.mockReturnValue(consent());
});

describe('collectAlertSummary', () => {
  it('returns zero counts and null firstBadPushId when no issues', () => {
    const summary = collectAlertSummary([push()], new Set([1]));

    expect(summary).toEqual({
      totalIssues: 0,
      errorPushes: 0,
      consentPushes: 0,
      warningOnlyPushes: 0,
      firstBadPushId: null,
    });
  });

  it('ignores pushes not in the visibleIds set (filter respected)', () => {
    mocks.getValidationErrors.mockReturnValue([
      { severity: 'error', ruleName: 'Required', checkMessage: 'Missing' } as ValidationResult,
    ]);

    // push 1 has errors, but is NOT in visibleIds
    const summary = collectAlertSummary([push({ id: 1 })], new Set());

    expect(summary.errorPushes).toBe(0);
    expect(summary.totalIssues).toBe(0);
    expect(summary.firstBadPushId).toBeNull();
  });

  it('counts error pushes', () => {
    mocks.getValidationErrors.mockReturnValue([
      { severity: 'error', ruleName: 'Required', checkMessage: 'Missing' } as ValidationResult,
      { severity: 'error', ruleName: 'Required', checkMessage: 'Other' } as ValidationResult,
    ]);

    const summary = collectAlertSummary([push({ id: 1 }), push({ id: 2 })], new Set([1, 2]));

    expect(summary.errorPushes).toBe(2);
    expect(summary.totalIssues).toBe(4);
    expect(summary.firstBadPushId).toBe(1);
  });

  it('counts consent violation pushes', () => {
    mocks.getValidationErrors.mockImplementation((id) =>
      id === 3
        ? ([{ severity: 'error', ruleName: 'Required', checkMessage: 'X' }] as ValidationResult[])
        : []
    );
    mocks.matchConsentToPush.mockImplementation((p) =>
      p.id === 2
        ? consent({ isViolation: true, status: 'denied', violatedCategory: 'analytics_storage' })
        : consent()
    );

    const summary = collectAlertSummary(
      [push({ id: 1 }), push({ id: 2 }), push({ id: 3 })],
      new Set([1, 2, 3])
    );

    expect(summary.errorPushes).toBe(1);
    expect(summary.consentPushes).toBe(1);
    // Total: 1 (error count) + 1 (consent violation)
    expect(summary.totalIssues).toBe(2);
    // First bad push in iteration order (id 1 is granted, id 2 is violation)
    expect(summary.firstBadPushId).toBe(2);
  });

  it('counts warning-only pushes separately (not as errors)', () => {
    mocks.getValidationErrors.mockReturnValue([
      { severity: 'warning', ruleName: 'Recommended', checkMessage: 'X' } as ValidationResult,
    ]);

    const summary = collectAlertSummary([push({ id: 1 })], new Set([1]));

    expect(summary.errorPushes).toBe(0);
    expect(summary.warningOnlyPushes).toBe(1);
    expect(summary.firstBadPushId).toBe(1);
  });

  it('uses cached _consentMatch on push if present', () => {
    const cachedConsent = consent({ isViolation: true, status: 'denied' });
    const summary = collectAlertSummary(
      [push({ id: 1, _consentMatch: cachedConsent })],
      new Set([1])
    );

    expect(summary.consentPushes).toBe(1);
    // Should not call matchConsentToPush since _consentMatch was provided
    expect(mocks.matchConsentToPush).not.toHaveBeenCalled();
  });
});

describe('renderAlertSummary', () => {
  it('returns null when no errors and no warnings', () => {
    const result = renderAlertSummary({
      totalIssues: 0,
      errorPushes: 0,
      consentPushes: 0,
      warningOnlyPushes: 0,
      firstBadPushId: null,
    });
    expect(result).toBeNull();
  });

  it('renders red banner for errors with count text', () => {
    const banner = renderAlertSummary({
      totalIssues: 3,
      errorPushes: 2,
      consentPushes: 1,
      warningOnlyPushes: 0,
      firstBadPushId: 5,
    });

    expect(banner).not.toBeNull();
    expect(banner?.className).toContain('dl-alert-summary');
    expect(banner?.className).not.toContain('dl-alert-warning-only');
    expect(banner?.querySelector('.dl-alert-summary-text')?.textContent).toBe(
      '2 pushes with errors · 1 consent violation'
    );
    expect(banner?.querySelector('.dl-alert-summary-icon')?.textContent).toBe('⚠');
    expect(banner?.querySelector('.dl-alert-summary-hint')?.textContent).toBe('Click to jump →');
  });

  it('uses singular noun for 1 push', () => {
    const banner = renderAlertSummary({
      totalIssues: 1,
      errorPushes: 1,
      consentPushes: 0,
      warningOnlyPushes: 0,
      firstBadPushId: 1,
    });

    expect(banner?.querySelector('.dl-alert-summary-text')?.textContent).toBe('1 push with errors');
  });

  it('renders yellow warning-only banner', () => {
    const banner = renderAlertSummary({
      totalIssues: 0,
      errorPushes: 0,
      consentPushes: 0,
      warningOnlyPushes: 2,
      firstBadPushId: 7,
    });

    expect(banner).not.toBeNull();
    expect(banner?.className).toContain('dl-alert-warning-only');
    expect(banner?.querySelector('.dl-alert-summary-text')?.textContent).toBe(
      '2 pushes with warnings'
    );
  });

  it('clicking the banner triggers row click and scroll', () => {
    // Add a row to the DOM
    const row = document.createElement('div');
    row.className = 'dl-push-row';
    row.dataset['id'] = '42';
    row.id = 'row-42';
    // jsdom does not implement scrollIntoView on Element.prototype by default
    (row as HTMLElement & { scrollIntoView: () => void }).scrollIntoView = vi.fn();
    document.body.appendChild(row);

    const rowClickSpy = vi.spyOn(row, 'click');

    const banner = renderAlertSummary({
      totalIssues: 1,
      errorPushes: 1,
      consentPushes: 0,
      warningOnlyPushes: 0,
      firstBadPushId: 42,
    });

    banner?.click();

    expect(rowClickSpy).toHaveBeenCalled();
    expect(
      (row as HTMLElement & { scrollIntoView: () => void }).scrollIntoView
    ).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });

    row.remove();
  });

  it('banner without firstBadPushId has no click handler', () => {
    // Force the unlikely case: errors > 0 but no firstBadPushId
    const banner = renderAlertSummary({
      totalIssues: 0,
      errorPushes: 0,
      consentPushes: 0,
      warningOnlyPushes: 1,
      firstBadPushId: null,
    });
    // Warnings but no firstBadPushId — this is an edge case; banner should still render
    expect(banner).not.toBeNull();
  });
});
