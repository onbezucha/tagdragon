// ─── PROVIDER REGISTRY ───────────────────────────────────────────────────────
// Central registry of all tracking providers.
// To add a new provider: 1) create a file in the appropriate directory,
//                        2) import it here, 3) add it to the PROVIDERS array.

import type { Provider, ProviderRegistry } from '@/types/provider';

// Google
import { ga4 } from './google/ga4';
import { gtm } from './google/gtm';
import { googleAds } from './google/google-ads';

// Adobe (most specific first — see ordering note in PROVIDERS below)
import { aepWebSDK } from './adobe/aep-websdk';
import { adobeTarget } from './adobe/target';
import { adobeECID } from './adobe/ecid';
import { adobeLaunchChina } from './adobe/launch-china';
import { adobeAA } from './adobe/analytics';

// Meta
import { metaPixel } from './meta/pixel';

// Microsoft
import { bingAds } from './microsoft/bing-ads';
import { microsoftClarity } from './microsoft/clarity';
import { microsoftClarityTag } from './microsoft/clarity-tag';

// Analytics
import { amplitude } from './analytics/amplitude';
import { mixpanel } from './analytics/mixpanel';
import { matomo } from './analytics/matomo';
import { piwikProTm } from './tagmanager/piwik-pro-tm';
import { piwikPro } from './analytics/piwik-pro';
import { atInternet } from './analytics/at-internet';
import { parsely } from './analytics/parsely';
import { comscore } from './analytics/comscore';

// Social / Ad pixels
import { tiktokPixel } from './marketing/tiktok';
import { twitterPixel } from './marketing/twitter-pixel';
import { pinterestPixel } from './marketing/pinterest';
import { redditPixel } from './marketing/reddit-pixel';
import { snapchatPixel } from './marketing/snapchat-pixel';
import { spotifyPixel } from './marketing/spotify-pixel';
import { amazonAds } from './marketing/amazon-ads';

// CDP / Event streaming
import { segment } from './tagmanager/segment';
import { rudderstack } from './analytics/rudderstack';
import { mparticle } from './cdp/mparticle';
import { tealiumEventstream } from './cdp/tealium-eventstream';
import { tealium } from './tagmanager/tealium';

// Marketing / DSP
import { theTradeDesk } from './marketing/thetradedesk';
import { adform } from './marketing/adform';
import { doubleclick } from './marketing/doubleclick';
import { criteo } from './marketing/criteo';
import { hubspot } from './marketing/hubspot';
import { outbrain } from './marketing/outbrain';
import { teads } from './marketing/teads';
import { rtbHouse } from './marketing/rtb-house';
import { sojern } from './marketing/sojern';

import { invoca } from './marketing/invoca';
import { brevo } from './marketing/brevo';

// Session Replay / UX
import { hotjar } from './analytics/hotjar';
import { fullstory } from './analytics/fullstory';
import { crazyEgg } from './analytics/crazy-egg';
import { glassbox } from './analytics/glassbox';
import { medallia } from './analytics/medallia';

// A/B Testing / Experimentation
import { optimizely } from './abtesting/optimizely';
import { dynamicYield } from './abtesting/dynamic-yield';
import { omniconvert } from './abtesting/omniconvert';
import { splitIo } from './abtesting/split-io';

// Visitor Identification / ABM
import { linkedin } from './marketing/linkedin';
import { demandbase } from './visitorid/demandbase';
import { sixsense } from './visitorid/sixsense';

// Customer Engagement / CRM
import { braze } from './engagement/braze';
import { lytics } from './engagement/lytics';

// Tag Managers (other)
import { ensighten } from './tagmanager/ensighten';

// Others
import { seznamSklik } from './marketing/seznam-sklik';

/**
 * All registered providers, in matching priority order.
 * Order matters: first match wins.
 * Key ordering rules:
 *   - tealiumEventstream before tealium (collect.tealiumiq.com/event vs collect.tealiumiq.com)
 *   - piwikProTm before piwikPro (different paths on piwik.pro)  *   - aepWebSDK → adobeTarget → adobeECID → adobeLaunchChina → adobeAA
 *     (specific omtrdc/demdex patterns before broad adobeAA)
 *   - comscore handles all scorecardresearch.com endpoints (/b, /p, sb.)
 *   - googleAds before doubleclick
 */
export const PROVIDERS: ProviderRegistry = [
  // Google
  ga4,
  gtm,
  googleAds,

  // Social / Ad pixels
  metaPixel,
  tiktokPixel,
  twitterPixel,
  pinterestPixel,
  redditPixel,
  snapchatPixel,
  spotifyPixel,
  amazonAds,

  // CDP / Event streaming
  segment,
  rudderstack,
  mparticle,
  tealiumEventstream, // before tealium — collect.tealiumiq.com/event is more specific
  tealium,

  // Analytics
  amplitude,
  mixpanel,
  matomo,
  piwikProTm, // before piwikPro
  piwikPro,
  atInternet,
  parsely,
  comscore, // handles all scorecardresearch.com endpoints (/b, /p, sb.)

  // Session Replay / UX
  hotjar,
  microsoftClarityTag,
  microsoftClarity,
  fullstory,
  crazyEgg,
  glassbox,
  medallia,

  // A/B Testing / Experimentation
  optimizely,
  dynamicYield,
  omniconvert,
  splitIo,

  // Adobe (specific → broad)
  aepWebSDK,
  adobeTarget, // tt.omtrdc.net
  adobeECID, // demdex.net/id
  adobeLaunchChina,
  adobeAA, // broadest Adobe pattern — last

  // Marketing / DSP
  bingAds,
  theTradeDesk,
  adform,
  doubleclick,
  criteo,
  outbrain,
  teads,
  rtbHouse,
  sojern,
  invoca,
  brevo,
  hubspot,

  // Visitor Identification / ABM
  linkedin,
  demandbase,
  sixsense,

  // Customer Engagement / CRM
  braze,
  lytics,

  // Tag Managers (other)
  ensighten,

  // Others
  seznamSklik,
] as const;

// ─── DOMAIN INDEX ────────────────────────────────────────────────────────────
// Pre-built index: hostname → provider indices for fast first-pass lookup.
// Providers whose pattern doesn't start with a specific domain are indexed
// under a special generic list for full-scan fallback.

const domainIndex = new Map<string, number[]>();
const genericIndices: number[] = [];

/**
 * Builds a hostname → provider-index map at module load time so the hot-path
 * matcher avoids calling `new URL()` on every captured request.
 *
 * For each registered provider, the regex `source` is scanned for a hostname-shaped
 * substring via `pattern.match(/([a-z0-9][-a-z0-9]*\.)+[a-z]{2,}/)`. The last 2–3
 * parts become the index key — so `tt.omtrdc.net` and `sc.omtrdc.net` both index
 * under the same `omtrdc.net` bucket.
 *
 * Providers whose regex embeds no hostname (path-only / wildcard patterns like
 * `/(piwik|matomo)\.php/`) are treated as **generic** and their indices go into
 * `genericIndices` for the full-scan fallback stage.
 *
 * Because providers are pushed in `PROVIDERS` array order, priority is preserved
 * inside each bucket (e.g. `omtrdc.net` → `[target, ecid, aa]`).
 *
 * Edge cases:
 * - Regex `g` flag is stateful in JS: every `.test()` below resets `lastIndex`
 *   before matching (see `matchProvider`).
 * - Index regex is lowercase-only; mixed-case patterns silently fall to
 *   `genericIndices`.
 */
function buildDomainIndex(): void {
  PROVIDERS.forEach((provider, idx) => {
    const pattern = provider.pattern.source;

    // Try to extract a hostname from the regex pattern
    // Patterns like: /google-analytics\.com\/g/collect/
    const domainMatch = pattern.match(/([a-z0-9][-a-z0-9]*\.)+[a-z]{2,}/);

    if (domainMatch) {
      const fullDomain = domainMatch[0];
      const parts = fullDomain.split('.');
      // Use last 2-3 parts as key (e.g. "google-analytics.com")
      const key = parts.length >= 3 && parts[0] !== 'www' ? parts.slice(1).join('.') : fullDomain;

      if (!domainIndex.has(key)) {
        domainIndex.set(key, []);
      }
      domainIndex.get(key)!.push(idx);
    } else {
      genericIndices.push(idx);
    }
  });
}

// Build once at module load
buildDomainIndex();

/**
 * Lightweight hostname extractor — avoids allocating a full URL object.
 * Used in the hot path where `new URL().hostname` is called for every request.
 */
function extractHostname(url: string): string {
  // Fast path: skip protocol
  let start = url.indexOf('//');
  if (start === -1) start = 0;
  else start += 2;
  // Skip auth (user:pass@)
  const atPos = url.indexOf('@', start);
  if (atPos !== -1 && atPos < url.indexOf('/', start)) start = atPos + 1;
  // Find end of host
  const pathStart = url.indexOf('/', start);
  const portStart = url.indexOf(':', start);
  let end = pathStart === -1 ? url.length : pathStart;
  if (portStart !== -1 && portStart < end) end = portStart;
  // Handle [ipv6]
  if (url[start] === '[') {
    const bracketEnd = url.indexOf(']', start);
    return url.substring(start + 1, bracketEnd === -1 ? end : bracketEnd);
  }
  return url.substring(start, end);
}

/**
 * Find the first provider whose pattern matches the given URL.
 *
 * Runs a 5-stage lookup cascade, short-circuiting on the first hit:
 *
 *   1. Exact hostname — `domainIndex.get(hostname)` and test candidates in order.
 *   2. Parent domain — strip the leftmost label and retry (e.g. `tt.omtrdc.net` → `omtrdc.net`).
 *   3. `www.`-stripped — if hostname starts with `www.`, retry with the prefix removed.
 *   4. Generic providers — iterate `genericIndices` for path-only / wildcard patterns.
 *   5. Full scan fallback — last resort; only reached if no stage above matched.
 *
 * Within each stage, candidate indices are tested in `PROVIDERS` array order, so
 * first-match-wins semantics are preserved even for co-hosted domains.
 *
 * Wrapped in `try/catch` because `extractHostname()` is defensive against malformed
 * URLs (it currently never throws, but the safety net remains cheap).
 */
export function matchProvider(url: string): Provider | null {
  try {
    const hostname = extractHostname(url);

    // Test exact hostname matches first (most likely match)
    const exact = domainIndex.get(hostname);
    if (exact) {
      for (const idx of exact) {
        const p = PROVIDERS[idx].pattern;
        if (p.flags.includes('g')) p.lastIndex = 0;
        if (p.test(url)) return PROVIDERS[idx];
      }
    }

    // Test parent domain matches
    const dotIdx = hostname.indexOf('.');
    if (dotIdx > 0) {
      const parent = hostname.slice(dotIdx + 1);
      const parentMatch = domainIndex.get(parent);
      if (parentMatch) {
        for (const idx of parentMatch) {
          const p = PROVIDERS[idx].pattern;
          if (p.flags.includes('g')) p.lastIndex = 0;
          if (p.test(url)) return PROVIDERS[idx];
        }
      }
    }

    // Test www.-stripped matches
    if (hostname.startsWith('www.')) {
      const withoutWww = hostname.slice(4);
      const wwwMatch = domainIndex.get(withoutWww);
      if (wwwMatch) {
        for (const idx of wwwMatch) {
          const p = PROVIDERS[idx].pattern;
          if (p.flags.includes('g')) p.lastIndex = 0;
          if (p.test(url)) return PROVIDERS[idx];
        }
      }
    }

    // Then test generic providers
    for (const idx of genericIndices) {
      const p = PROVIDERS[idx].pattern;
      if (p.flags.includes('g')) p.lastIndex = 0;
      if (p.test(url)) return PROVIDERS[idx];
    }
  } catch {
    // URL parsing failed, fall through to full scan
  }

  // Fallback: full scan (should rarely be reached)
  return (
    PROVIDERS.find((p) => {
      if (p.pattern.flags.includes('g')) p.pattern.lastIndex = 0;
      return p.pattern.test(url);
    }) ?? null
  );
}
