// ─── CONSENT MATCHER TESTS (Phase 2) ──────────────────────────────────────

import { describe, it, expect, beforeEach } from 'vitest';
import {
  matchConsentToPush,
  detectViolation,
  type ConsentStatus,
} from '../../../../src/panel/datalayer/utils/consent-matcher';
import {
  recordConsentPending,
  resolveConsentData,
  _resetConsentTimelineForTests,
} from '../../../../src/panel/state/consent-timeline';
import type { DataLayerPush, DataLayerSource } from '@/types/datalayer';
import type { ConsentData } from '@/types/consent';

// ─── HELPERS ───────────────────────────────────────────────────────────────

let pushCounter = 0;
function makePush(
  data: Record<string, unknown>,
  eventName = 'page_view',
  timestamp = '2025-01-15T10:00:00.000Z'
): DataLayerPush {
  pushCounter++;
  return {
    id: pushCounter,
    source: 'gtm' as DataLayerSource,
    sourceLabel: 'GTM',
    pushIndex: 0,
    timestamp,
    data,
    cumulativeState: null,
    _eventName: eventName,
    _ecommerceType: null,
    _ts: new Date(timestamp).getTime(),
  };
}

function allGrantedConsent(overrides: Partial<ConsentData['googleConsentMode']> = {}): ConsentData {
  return {
    cmp: { name: 'OneTrust', type: 'onetrust', isActive: true, hasTCF: false },
    categories: [],
    googleConsentMode: {
      ad_storage: 'granted',
      analytics_storage: 'granted',
      ad_user_data: 'granted',
      ad_personalization: 'granted',
      ...overrides,
    },
    tcf: null,
    timestamp: '2025-01-15T10:00:00.000Z',
    source: 'cookie',
  };
}

function analyticsDeniedConsent(): ConsentData {
  return allGrantedConsent({ analytics_storage: 'denied' });
}

beforeEach(() => {
  _resetConsentTimelineForTests();
  pushCounter = 0;
});

// ─── matchConsentToPush: no snapshot ──────────────────────────────────────

describe('matchConsentToPush — no snapshot', () => {
  it('returns no-snapshot status when no capture exists', () => {
    const push = makePush({ event: 'purchase' });
    const result = matchConsentToPush(push);
    expect(result.status).toBe('no-snapshot');
    expect(result.isViolation).toBe(false);
  });

  it('returns no-snapshot when snapshot is pending (not yet resolved)', () => {
    const ts = '2025-01-15T10:00:00.000Z';
    recordConsentPending('nav1', 'https://example.com', ts);
    resolveConsentData('nav1', null); // failed
    const push = makePush({ event: 'purchase' }, 'purchase', ts);
    const result = matchConsentToPush(push);
    expect(result.status).toBe('no-snapshot');
  });
});

// ─── matchConsentToPush: no consent framework ─────────────────────────────

describe('matchConsentToPush — no consent framework', () => {
  it('returns no-consent when snapshot has neither GCM nor CMP', () => {
    const ts = '2025-01-15T10:00:00.000Z';
    const data: ConsentData = {
      cmp: null,
      categories: [],
      googleConsentMode: null,
      tcf: null,
      timestamp: ts,
      source: 'cookie',
    };
    recordConsentPending('nav1', 'https://example.com', ts);
    resolveConsentData('nav1', data);
    const push = makePush({ event: 'purchase' }, 'purchase', ts);
    const result = matchConsentToPush(push);
    expect(result.status).toBe('no-consent');
    expect(result.isViolation).toBe(false);
  });
});

// ─── matchConsentToPush: status derivation ─────────────────────────────────

describe('matchConsentToPush — status derivation', () => {
  function withConsent(data: ConsentData) {
    const ts = '2025-01-15T10:00:00.000Z';
    recordConsentPending('nav1', 'https://example.com', ts);
    resolveConsentData('nav1', data);
    return ts;
  }

  it('returns granted when all 4 categories granted', () => {
    const ts = withConsent(allGrantedConsent());
    const push = makePush({ event: 'purchase' }, 'purchase', ts);
    expect(matchConsentToPush(push).status).toBe('granted');
  });

  it('returns partial when analytics_storage denied', () => {
    const ts = withConsent(analyticsDeniedConsent());
    const push = makePush({ event: 'page_view' }, 'page_view', ts);
    expect(matchConsentToPush(push).status).toBe('partial');
  });

  it('returns denied when all 4 categories denied', () => {
    const ts = withConsent(
      allGrantedConsent({
        ad_storage: 'denied',
        analytics_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      })
    );
    const push = makePush({ event: 'page_view' }, 'page_view', ts);
    expect(matchConsentToPush(push).status).toBe('denied');
  });

  it('captures denied categories in result', () => {
    const ts = withConsent(
      allGrantedConsent({ analytics_storage: 'denied', ad_storage: 'denied' })
    );
    const push = makePush({ event: 'page_view' }, 'page_view', ts);
    const result = matchConsentToPush(push);
    expect(result.deniedCategories).toContain('analytics_storage');
    expect(result.deniedCategories).toContain('ad_storage');
    expect(result.deniedCategories.length).toBe(2);
  });

  it('captures CMP name when present', () => {
    const ts = withConsent(allGrantedConsent());
    const push = makePush({ event: 'purchase' }, 'purchase', ts);
    expect(matchConsentToPush(push).cmpName).toBe('OneTrust');
  });
});

// ─── Violation detection (GDPR) ────────────────────────────────────────────

describe('detectViolation (GDPR)', () => {
  function withConsent(data: ConsentData) {
    const ts = '2025-01-15T10:00:00.000Z';
    recordConsentPending('nav1', 'https://example.com', ts);
    resolveConsentData('nav1', data);
    return ts;
  }

  // ─── Analytics-storage-gated events ─────────────────────────────────────

  it('flags purchase + analytics_storage=denied as VIOLATION', () => {
    const ts = withConsent(analyticsDeniedConsent());
    const push = makePush(
      { event: 'purchase', ecommerce: { transaction_id: 'T-1' } },
      'purchase',
      ts
    );
    const result = matchConsentToPush(push);
    expect(result.isViolation).toBe(true);
    expect(result.violatedCategory).toBe('analytics_storage');
  });

  it('flags begin_checkout + analytics_storage=denied as VIOLATION', () => {
    const ts = withConsent(analyticsDeniedConsent());
    const push = makePush({ event: 'begin_checkout' }, 'begin_checkout', ts);
    expect(matchConsentToPush(push).isViolation).toBe(true);
  });

  it('flags sign_up + analytics_storage=denied as VIOLATION', () => {
    const ts = withConsent(analyticsDeniedConsent());
    const push = makePush({ event: 'sign_up' }, 'sign_up', ts);
    expect(matchConsentToPush(push).isViolation).toBe(true);
  });

  it('flags generate_lead + analytics_storage=denied as VIOLATION', () => {
    const ts = withConsent(analyticsDeniedConsent());
    const push = makePush({ event: 'generate_lead' }, 'generate_lead', ts);
    expect(matchConsentToPush(push).isViolation).toBe(true);
  });

  it('does NOT flag page_view (not in analytics-required list)', () => {
    const ts = withConsent(analyticsDeniedConsent());
    const push = makePush({ event: 'page_view' }, 'page_view', ts);
    expect(matchConsentToPush(push).isViolation).toBe(false);
  });

  it('does NOT flag purchase when analytics_storage=granted', () => {
    const ts = withConsent(allGrantedConsent());
    const push = makePush({ event: 'purchase' }, 'purchase', ts);
    expect(matchConsentToPush(push).isViolation).toBe(false);
  });

  // ─── Ads-storage-gated events ──────────────────────────────────────────

  it('flags view_item + ad_storage=denied as VIOLATION', () => {
    const ts = withConsent(allGrantedConsent({ ad_storage: 'denied' }));
    const push = makePush({ event: 'view_item' }, 'view_item', ts);
    const result = matchConsentToPush(push);
    expect(result.isViolation).toBe(true);
    expect(result.violatedCategory).toBe('ad_storage');
  });

  it('flags select_item + ad_storage=denied as VIOLATION', () => {
    const ts = withConsent(allGrantedConsent({ ad_storage: 'denied' }));
    const push = makePush({ event: 'select_item' }, 'select_item', ts);
    expect(matchConsentToPush(push).isViolation).toBe(true);
  });

  it('does NOT flag select_item + analytics_storage=denied (uses ad_storage, not analytics)', () => {
    const ts = withConsent(analyticsDeniedConsent());
    const push = makePush({ event: 'select_item' }, 'select_item', ts);
    // analytics_storage denial doesn't trigger violation for ads-event
    expect(matchConsentToPush(push).isViolation).toBe(false);
  });
});

// ─── Direct detectViolation function ──────────────────────────────────────

describe('detectViolation', () => {
  it('returns true for purchase + denied analytics', () => {
    expect(
      detectViolation('purchase', {
        ad_storage: 'granted',
        analytics_storage: 'denied',
        ad_user_data: 'granted',
        ad_personalization: 'granted',
      })
    ).toBe(true);
  });

  it('returns false for page_view + denied analytics (not analytics-required)', () => {
    expect(
      detectViolation('page_view', {
        ad_storage: 'granted',
        analytics_storage: 'denied',
        ad_user_data: 'granted',
        ad_personalization: 'granted',
      })
    ).toBe(false);
  });

  it('returns false when GCM is null (no consent framework)', () => {
    expect(detectViolation('purchase', null)).toBe(false);
  });

  it('returns true for view_item + denied ad_storage', () => {
    expect(
      detectViolation('view_item', {
        ad_storage: 'denied',
        analytics_storage: 'granted',
        ad_user_data: 'granted',
        ad_personalization: 'granted',
      })
    ).toBe(true);
  });
});

// ─── Snapshot lookup timing ────────────────────────────────────────────────

describe('Snapshot lookup timing', () => {
  it('finds snapshot taken at exact push timestamp (≤)', () => {
    const ts = '2025-01-15T10:00:00.000Z';
    recordConsentPending('nav1', 'https://example.com', ts);
    resolveConsentData('nav1', allGrantedConsent());
    const push = makePush({ event: 'purchase' }, 'purchase', ts);
    expect(matchConsentToPush(push).status).toBe('granted');
  });

  it('finds snapshot taken AFTER push timestamp (skipped — uses prior)', () => {
    const snapTime = '2025-01-15T10:01:00.000Z';
    recordConsentPending('nav1', 'https://example.com', snapTime);
    resolveConsentData('nav1', allGrantedConsent());
    const pushTime = '2025-01-15T10:00:00.000Z'; // earlier than snapshot
    const push = makePush({ event: 'page_view' }, 'page_view', pushTime);
    expect(matchConsentToPush(push).status).toBe('no-snapshot'); // no prior snap
  });

  it('uses latest snapshot ≤ push timestamp', () => {
    // Older snapshot: granted
    recordConsentPending('nav1', 'https://example.com/a', '2025-01-15T09:00:00.000Z');
    resolveConsentData('nav1', allGrantedConsent());
    // Newer snapshot: denied
    recordConsentPending('nav2', 'https://example.com/b', '2025-01-15T10:00:00.000Z');
    resolveConsentData('nav2', analyticsDeniedConsent());

    // push at 09:30 → granted
    const push1 = makePush({ event: 'purchase' }, 'purchase', '2025-01-15T09:30:00.000Z');
    expect(matchConsentToPush(push1).status).toBe('granted');

    // push at 10:30 → denied (uses nav2 snapshot)
    const push2 = makePush({ event: 'purchase' }, 'purchase', '2025-01-15T10:30:00.000Z');
    const result = matchConsentToPush(push2);
    expect(result.status).toBe('partial');
    expect(result.isViolation).toBe(true); // purchase + analytics denied
  });
});
