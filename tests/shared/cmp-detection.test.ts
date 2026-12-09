// ─── CMP DETECTION TESTS ──────────────────────────────────────────────────────
// Tests for src/shared/cmp-detection.ts.
//
// These scripts are NOT importable functions — they are eval'd as JS source
// strings inside the inspected page via chrome.devtools.inspectedWindow.eval().
// We test them by building mock window/document/localStorage environments
// (via tests/shared/helpers/cmp-mock-window.ts) and evaluating the scripts
// against them.

import { describe, it, expect } from 'vitest';
import {
  GET_CONSENT_DATA_SCRIPT,
  ACCEPT_ALL_SCRIPT,
  REJECT_ALL_SCRIPT,
} from '@/shared/cmp-detection';
import {
  emptyMockEnv,
  mockOneTrustEnv,
  mockUserCentricsApiEnv,
  mockCookiebotEnv,
  mockCookieYesEnv,
  mockTcfEnv,
  mockGoogleConsentModeEnv,
  evalCmpScript,
} from './helpers/cmp-mock-window';

// ─── Result type ─────────────────────────────────────────────────────────────

interface ConsentResult {
  cmp: { name: string; type: string; isActive: boolean; hasTCF: boolean } | null;
  categories: Array<{
    type: string;
    label: string;
    description?: string;
    granted: boolean;
    readonly: boolean;
  }>;
  googleConsentMode: {
    ad_storage: string;
    analytics_storage: string;
    ad_user_data: string;
    ad_personalization: string;
  } | null;
  tcf: { tcString: string; purposesConsent: never[]; vendorConsents: never[] } | null;
  timestamp: string;
  source: string;
}

function parseResult(json: string): ConsentResult {
  return JSON.parse(json) as ConsentResult;
}

// ─── GET_CONSENT_DATA_SCRIPT — no CMP detected ───────────────────────────────

describe('GET_CONSENT_DATA_SCRIPT — no CMP', () => {
  it('returns null cmp and empty categories when no CMP is detected', () => {
    const env = emptyMockEnv();
    const result = parseResult(evalCmpScript(GET_CONSENT_DATA_SCRIPT, env));

    expect(result.cmp).toBeNull();
    expect(result.categories).toEqual([]);
  });

  it('emits a valid ISO timestamp', () => {
    const env = emptyMockEnv();
    const result = parseResult(evalCmpScript(GET_CONSENT_DATA_SCRIPT, env));

    expect(() => new Date(result.timestamp).toISOString()).not.toThrow();
    expect(new Date(result.timestamp).toISOString()).toBe(result.timestamp);
  });

  it('returns source="cookie" when no CMP detected', () => {
    const env = emptyMockEnv();
    const result = parseResult(evalCmpScript(GET_CONSENT_DATA_SCRIPT, env));

    expect(result.source).toBe('cookie');
  });
});

// ─── OneTrust ────────────────────────────────────────────────────────────────

describe('GET_CONSENT_DATA_SCRIPT — OneTrust', () => {
  it('detects OneTrust with all 4 standard groups active', () => {
    const env = mockOneTrustEnv({ activeGroups: ',C0001,C0002,C0003,C0004,' });
    const result = parseResult(evalCmpScript(GET_CONSENT_DATA_SCRIPT, env));

    expect(result.cmp?.name).toBe('OneTrust');
    expect(result.cmp?.type).toBe('onetrust');
    expect(result.cmp?.isActive).toBe(true);

    const types = result.categories.map((c) => c.type);
    expect(types).toContain('necessary');
    expect(types).toContain('performance');
    expect(types).toContain('functional');
    expect(types).toContain('marketing');
  });

  it('marks only active groups as granted', () => {
    const env = mockOneTrustEnv({ activeGroups: ',C0001,C0002,' });
    const result = parseResult(evalCmpScript(GET_CONSENT_DATA_SCRIPT, env));

    const byType = new Map(result.categories.map((c) => [c.type, c.granted]));
    expect(byType.get('necessary')).toBe(true);
    expect(byType.get('performance')).toBe(true);
    expect(byType.get('functional')).toBe(false);
    expect(byType.get('marketing')).toBe(false);
  });

  it('marks necessary (C0001) as readonly', () => {
    const env = mockOneTrustEnv();
    const result = parseResult(evalCmpScript(GET_CONSENT_DATA_SCRIPT, env));

    const necessary = result.categories.find((c) => c.type === 'necessary');
    expect(necessary?.readonly).toBe(true);

    const marketing = result.categories.find((c) => c.type === 'marketing');
    expect(marketing?.readonly).toBe(false);
  });
});

// ─── UserCentrics ────────────────────────────────────────────────────────────

describe('GET_CONSENT_DATA_SCRIPT — UserCentrics', () => {
  it('detects UserCentrics via UC_UI.getConsents()', () => {
    const env = mockUserCentricsApiEnv({
      essential: true,
      functional: true,
      marketing: false,
      analytics: false,
    });
    const result = parseResult(evalCmpScript(GET_CONSENT_DATA_SCRIPT, env));

    expect(result.cmp?.name).toBe('UserCentrics');
    expect(result.cmp?.type).toBe('usercentrics');

    const types = result.categories.map((c) => c.type);
    expect(types).toContain('necessary');
    expect(types).toContain('functional');
    expect(types).toContain('marketing');
    expect(types).toContain('performance');
  });

  it('maps UserCentrics consents correctly', () => {
    const env = mockUserCentricsApiEnv({
      essential: true,
      marketing: true,
      analytics: false,
    });
    const result = parseResult(evalCmpScript(GET_CONSENT_DATA_SCRIPT, env));

    const byType = new Map(result.categories.map((c) => [c.type, c.granted]));
    expect(byType.get('necessary')).toBe(true);
    expect(byType.get('marketing')).toBe(true);
    expect(byType.get('performance')).toBe(false);
  });
});

// ─── Cookiebot ───────────────────────────────────────────────────────────────

describe('GET_CONSENT_DATA_SCRIPT — Cookiebot', () => {
  it('detects Cookiebot and reads CookieConsent cookie', () => {
    const env = mockCookiebotEnv({
      necessary: true,
      preferences: false,
      statistics: true,
      marketing: false,
    });
    const result = parseResult(evalCmpScript(GET_CONSENT_DATA_SCRIPT, env));

    expect(result.cmp?.name).toBe('Cookiebot');
    expect(result.cmp?.type).toBe('cookiebot');

    const byType = new Map(result.categories.map((c) => [c.type, c.granted]));
    expect(byType.get('necessary')).toBe(true);
    expect(byType.get('functional')).toBe(false);
    expect(byType.get('performance')).toBe(true);
    expect(byType.get('marketing')).toBe(false);
  });
});

// ─── CookieYes ───────────────────────────────────────────────────────────────

describe('GET_CONSENT_DATA_SCRIPT — CookieYes', () => {
  it('detects CookieYes and parses cookieyes-consent cookie', () => {
    const env = mockCookieYesEnv({
      necessary: 'yes',
      functional: 'no',
      analytics: 'yes',
      advertisement: 'no',
    });
    const result = parseResult(evalCmpScript(GET_CONSENT_DATA_SCRIPT, env));

    expect(result.cmp?.name).toBe('CookieYes');

    const byType = new Map(result.categories.map((c) => [c.type, c.granted]));
    expect(byType.get('necessary')).toBe(true);
    expect(byType.get('functional')).toBe(false);
    expect(byType.get('performance')).toBe(true);
    expect(byType.get('marketing')).toBe(false);
  });
});

// ─── TCF ─────────────────────────────────────────────────────────────────────

describe('GET_CONSENT_DATA_SCRIPT — TCF', () => {
  it('detects generic TCF CMP via __tcfapi', () => {
    const env = mockTcfEnv('CO-tcfstring');
    const result = parseResult(evalCmpScript(GET_CONSENT_DATA_SCRIPT, env));

    expect(result.cmp?.type).toBe('tcf');
    expect(result.cmp?.hasTCF).toBe(true);
    expect(result.tcf?.tcString).toBe('CO-tcfstring');
  });

  it('returns null tcf when no euconsent-v2 cookie is present', () => {
    const env = emptyMockEnv();
    env.window.__tcfapi = (): void => {};
    const result = parseResult(evalCmpScript(GET_CONSENT_DATA_SCRIPT, env));

    expect(result.cmp?.type).toBe('tcf');
    expect(result.tcf).toBeNull();
  });
});

// ─── Google Consent Mode ────────────────────────────────────────────────────

describe('GET_CONSENT_DATA_SCRIPT — Google Consent Mode', () => {
  it('reads Google Consent Mode data when present (granted)', () => {
    const env = mockGoogleConsentModeEnv({
      ad_storage: 'granted',
      analytics_storage: 'granted',
      ad_user_data: 'granted',
      ad_personalization: 'granted',
    });
    const result = parseResult(evalCmpScript(GET_CONSENT_DATA_SCRIPT, env));

    expect(result.googleConsentMode?.ad_storage).toBe('granted');
    expect(result.googleConsentMode?.analytics_storage).toBe('granted');
    expect(result.googleConsentMode?.ad_user_data).toBe('granted');
    expect(result.googleConsentMode?.ad_personalization).toBe('granted');
  });

  it('reads Google Consent Mode data when present (denied)', () => {
    const env = mockGoogleConsentModeEnv({
      ad_storage: 'denied',
      analytics_storage: 'denied',
    });
    const result = parseResult(evalCmpScript(GET_CONSENT_DATA_SCRIPT, env));

    expect(result.googleConsentMode?.ad_storage).toBe('denied');
    expect(result.googleConsentMode?.analytics_storage).toBe('denied');
  });

  it('returns null googleConsentMode when no google_tag_data present', () => {
    const env = emptyMockEnv();
    const result = parseResult(evalCmpScript(GET_CONSENT_DATA_SCRIPT, env));

    expect(result.googleConsentMode).toBeNull();
  });
});

// ─── ACCEPT_ALL_SCRIPT ──────────────────────────────────────────────────────

describe('ACCEPT_ALL_SCRIPT', () => {
  it('calls OneTrust.AllowAll and returns tag', () => {
    const env = mockOneTrustEnv();
    const result = evalCmpScript(ACCEPT_ALL_SCRIPT, env);

    expect(result).toBe('onetrust:AllowAll');
  });

  it('falls back to acceptAllCookies when AllowAll is not a function', () => {
    const env = mockOneTrustEnv();
    // Override: remove AllowAll, keep acceptAllCookies
    (env.window.OneTrust as Record<string, unknown>).AllowAll = undefined;
    const result = evalCmpScript(ACCEPT_ALL_SCRIPT, env);

    expect(result).toBe('onetrust:acceptAllCookies');
  });

  it('calls UC_UI.acceptAllConsents when UC_UI is present', () => {
    const env = mockUserCentricsApiEnv({});
    // Override: remove acceptAll, keep acceptAllConsents
    const ucUi = env.window.UC_UI as Record<string, unknown>;
    ucUi.acceptAll = undefined;
    const result = evalCmpScript(ACCEPT_ALL_SCRIPT, env);

    expect(result).toBe('uc:acceptAllConsents');
  });

  it('calls Cookiebot.submitConsent', () => {
    const env = mockCookiebotEnv({});
    const result = evalCmpScript(ACCEPT_ALL_SCRIPT, env);

    expect(result).toBe('cookiebot:submitConsent');
  });

  it('calls Didomi.setUserAgreeToAll', () => {
    const env = emptyMockEnv();
    env.window.Didomi = { setUserAgreeToAll: (): string => 'didomi:agreeToAll' };
    const result = evalCmpScript(ACCEPT_ALL_SCRIPT, env);

    expect(result).toBe('didomi:agreeToAll');
  });

  it('returns false when no CMP is present', () => {
    const env = emptyMockEnv();
    const result = evalCmpScript(ACCEPT_ALL_SCRIPT, env);

    expect(result).toBe(false);
  });
});

// ─── REJECT_ALL_SCRIPT ──────────────────────────────────────────────────────

describe('REJECT_ALL_SCRIPT', () => {
  it('calls OneTrust.RejectAll and returns tag', () => {
    const env = mockOneTrustEnv();
    const result = evalCmpScript(REJECT_ALL_SCRIPT, env);

    expect(result).toBe('onetrust:RejectAll');
  });

  it('falls back to rejectAllCookies when RejectAll is not a function', () => {
    const env = mockOneTrustEnv();
    (env.window.OneTrust as Record<string, unknown>).RejectAll = undefined;
    const result = evalCmpScript(REJECT_ALL_SCRIPT, env);

    expect(result).toBe('onetrust:rejectAllCookies');
  });

  it('calls UC_UI.rejectAll', () => {
    const env = mockUserCentricsApiEnv({});
    const result = evalCmpScript(REJECT_ALL_SCRIPT, env);

    expect(result).toBe('uc:rejectAll');
  });

  it('calls Cookiebot.withdrawConsent', () => {
    const env = mockCookiebotEnv({});
    const result = evalCmpScript(REJECT_ALL_SCRIPT, env);

    expect(result).toBe('cookiebot:withdrawConsent');
  });

  it('returns false when no CMP is present', () => {
    const env = emptyMockEnv();
    const result = evalCmpScript(REJECT_ALL_SCRIPT, env);

    expect(result).toBe(false);
  });
});
