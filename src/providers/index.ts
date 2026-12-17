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

// ─── MATCHING ────────────────────────────────────────────────────────────────

/**
 * Find the first provider whose pattern matches the given URL.
 *
 * Providers are tested in `PROVIDERS` array order, so first-match-wins semantics
 * (e.g. `googleAds` before `doubleclick`, `adobeECID` before the broad `adobeAA`)
 * are exactly what the ordering note above says.
 *
 * (A hostname → provider index used to live here, but it extracted hostnames from
 * `regex.source` where dots are escaped (`\.`), so it never indexed a single provider
 * and every lookup was this same linear scan. It was removed as dead code.)
 */
export function matchProvider(url: string): Provider | null {
  for (const provider of PROVIDERS) {
    const pattern = provider.pattern;
    // Regex `g` flag is stateful in JS — reset before every test.
    if (pattern.flags.includes('g')) pattern.lastIndex = 0;
    if (pattern.test(url)) return provider;
  }
  return null;
}
