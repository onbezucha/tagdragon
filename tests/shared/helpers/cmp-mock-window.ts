// ─── CMP MOCK WINDOW FACTORY ──────────────────────────────────────────────────
//
// Test helpers for evaluating cmp-detection.ts scripts in jsdom. The scripts
// in cmp-detection.ts are JS source strings (not importable functions) — they
// run inside the inspected page via chrome.devtools.inspectedWindow.eval().
//
// Each helper here builds a mock `window` / `document` / `localStorage` for a
// specific CMP scenario so the eval'd script can produce realistic output.
//
// Usage:
//   const win = mockOneTrustWindow({ activeGroups: ',C0001,C0002,' });
//   const json = evalInWindow(GET_CONSENT_DATA_SCRIPT, win);
//   const result = JSON.parse(json);
//   expect(result.cmp.name).toBe('OneTrust');

// ─── Base mock window ────────────────────────────────────────────────────────

export interface MockEnv {
  window: Record<string, unknown>;
  document: {
    cookie: string;
    querySelector: (selector: string) => unknown;
  };
  localStorage: Record<string, string>;
}

/**
 * Build a base mock environment with no CMP, no cookies, empty storage.
 */
export function emptyMockEnv(): MockEnv {
  return {
    window: {},
    document: {
      cookie: '',
      querySelector: (_selector: string): unknown => null,
    },
    localStorage: {},
  };
}

// ─── OneTrust ────────────────────────────────────────────────────────────────

export interface OneTrustOpts {
  /** Comma-delimited active groups, e.g. ",C0001,C0002," */
  activeGroups?: string;
  /** If provided, OneTrust.GetDomainData() returns this object */
  domainData?: {
    Groups?: Array<{
      CustomGroupId: string;
      GroupName?: string;
      GroupDescription?: string;
      Status?: string;
      IsConsentOptIn?: boolean;
    }>;
  };
}

/**
 * Build a mock env where OneTrust is detected and optionally has active groups.
 */
export function mockOneTrustEnv(opts: OneTrustOpts = {}): MockEnv {
  const env = emptyMockEnv();
  env.window.OneTrust = {
    GetDomainData: opts.domainData ? (): typeof opts.domainData => opts.domainData : undefined,
    AllowAll: vi_fn('AllowAll'),
    acceptAllCookies: vi_fn('acceptAllCookies'),
    RejectAll: vi_fn('RejectAll'),
    rejectAllCookies: vi_fn('rejectAllCookies'),
  };
  env.window.OnetrustActiveGroups = opts.activeGroups ?? ',C0001,C0002,C0003,C0004,';
  return env;
}

// ─── UserCentrics ────────────────────────────────────────────────────────────

/**
 * Build a mock env where UserCentrics is detected via UC_UI API.
 */
export function mockUserCentricsApiEnv(consents: Record<string, boolean>): MockEnv {
  const env = emptyMockEnv();
  env.window.UC_UI = {
    getConsents: vi_returning(consents),
    acceptAll: vi_fn('acceptAll'),
    acceptAllConsents: vi_fn('acceptAllConsents'),
    rejectAll: vi_fn('rejectAll'),
    denyAllConsents: vi_fn('denyAllConsents'),
  };
  return env;
}

/**
 * Build a mock env where UserCentrics consent is stored in localStorage.
 */
export function mockUserCentricsStorageEnv(
  key: string,
  payload: {
    categories?: Array<{ id?: string; slug?: string; label?: string; consent?: boolean }>;
  }
): MockEnv {
  const env = emptyMockEnv();
  env.localStorage[key] = JSON.stringify(payload);
  return env;
}

// ─── Cookiebot ───────────────────────────────────────────────────────────────

/**
 * Build a mock env where Cookiebot is detected via the CookieConsent cookie.
 */
export function mockCookiebotEnv(consent: {
  necessary?: boolean;
  preferences?: boolean;
  statistics?: boolean;
  marketing?: boolean;
}): MockEnv {
  const env = emptyMockEnv();
  env.window.Cookiebot = {
    submitConsent: vi_fn('submitConsent'),
    withdrawConsent: vi_fn('withdrawConsent'),
  };
  // Cookiebot stores consent in a CookieConsent cookie with key:value pairs
  const cookieStr = Object.entries(consent)
    .map(([k, v]) => `${k}:${v}`)
    .join(',');
  env.document.cookie = `CookieConsent=${encodeURIComponent(cookieStr)}`;
  return env;
}

// ─── CookieYes ───────────────────────────────────────────────────────────────

/**
 * Build a mock env where CookieYes is detected via cookieyes-consent cookie.
 */
export function mockCookieYesEnv(consent: {
  necessary?: 'yes' | 'no';
  functional?: 'yes' | 'no';
  analytics?: 'yes' | 'no';
  advertisement?: 'yes' | 'no';
}): MockEnv {
  const env = emptyMockEnv();
  env.window.ckyApi = {
    acceptAll: vi_fn('acceptAll'),
    rejectAll: vi_fn('rejectAll'),
  };
  const cookieStr = Object.entries(consent)
    .map(([k, v]) => `${k}:${v}`)
    .join('|');
  env.document.cookie = `cookieyes-consent=${encodeURIComponent(cookieStr)}`;
  return env;
}

// ─── Didomi ──────────────────────────────────────────────────────────────────

export function mockDidomiEnv(): MockEnv {
  const env = emptyMockEnv();
  env.window.Didomi = {
    setUserAgreeToAll: vi_fn('setUserAgreeToAll'),
    setUserDisagreeToAll: vi_fn('setUserDisagreeToAll'),
  };
  return env;
}

// ─── TCF ─────────────────────────────────────────────────────────────────────

export function mockTcfEnv(tcString = 'CO-tcfconsent-v2-string'): MockEnv {
  const env = emptyMockEnv();
  env.window.__tcfapi = vi_fn('__tcfapi');
  env.document.cookie = `euconsent-v2=${tcString}`;
  return env;
}

// ─── Google Consent Mode ────────────────────────────────────────────────────

export interface GoogleConsentOpts {
  ad_storage?: 'granted' | 'denied';
  analytics_storage?: 'granted' | 'denied';
  ad_user_data?: 'granted' | 'denied';
  ad_personalization?: 'granted' | 'denied';
}

/**
 * Build a mock env where Google Consent Mode data is present.
 * No CMP detected (returns null cmp), but googleConsentMode is populated.
 */
export function mockGoogleConsentModeEnv(opts: GoogleConsentOpts): MockEnv {
  const env = emptyMockEnv();
  env.window.google_tag_data = {
    ics: {
      entries: {
        ad_storage: { update: opts.ad_storage ?? 'denied' },
        analytics_storage: { update: opts.analytics_storage ?? 'denied' },
        ad_user_data: { update: opts.ad_user_data ?? 'denied' },
        ad_personalization: { update: opts.ad_personalization ?? 'denied' },
      },
    },
  };
  return env;
}

// ─── Eval helper ────────────────────────────────────────────────────────────

/**
 * Evaluate a CMP detection script string against a mock environment.
 * Returns the JSON string that the script produces (parse with JSON.parse).
 *
 * Implementation note: The scripts reference `window`, `document`, and
 * `localStorage` as bare globals. We use `new Function('window', 'document',
 * 'localStorage', script)` and invoke it with the mock env so the script
 * sees our mocks.
 */
export function evalCmpScript(script: string, env: MockEnv): string {
  // The CMP scripts are IIFEs: `(function() { ... })()` — they call themselves
  // but do not have an explicit `return`. `new Function` evaluates the body
  // but does not auto-return IIFE results, so we wrap the script in `return (...)()`.
  const fn = new Function('window', 'document', 'localStorage', `return (${script});`);
  return fn(env.window, env.document, env.localStorage);
}

// ─── Tiny vi-free stubs (no vitest dependency in helper file) ───────────────

function vi_fn(name: string): (...args: unknown[]) => unknown {
  return function (..._args: unknown[]): unknown {
    return name;
  };
}

function vi_returning<T>(value: T): () => T {
  return function (..._args: unknown[]): T {
    return value;
  };
}
