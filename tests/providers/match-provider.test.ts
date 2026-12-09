import { describe, it, expect } from 'vitest';
import { matchProvider, PROVIDERS } from '../../src/providers/index';

describe('matchProvider', () => {
  // ═══ Basic matching ══════════════════════════════════════════════════════

  describe('basic matching', () => {
    it('matches GA4', () => {
      const provider = matchProvider('https://www.google-analytics.com/g/collect?v=2&tid=G-ABC');
      expect(provider?.name).toBe('GA4');
    });

    it('matches Meta Pixel', () => {
      const provider = matchProvider('https://www.facebook.com/tr?id=123456&ev=PageView');
      expect(provider?.name).toBe('Meta Pixel');
    });

    it('matches Meta Pixel with trailing slash', () => {
      const provider = matchProvider('https://www.facebook.com/tr/?id=123456&ev=PageView');
      expect(provider?.name).toBe('Meta Pixel');
    });

    it('returns null for unknown URL', () => {
      const result = matchProvider('https://www.example.com/page.html');
      expect(result).toBeNull();
    });

    it('returns null for empty string', () => {
      const result = matchProvider('');
      expect(result).toBeNull();
    });

    it('returns null for malformed URL', () => {
      const result = matchProvider('not-a-url');
      expect(result).toBeNull();
    });
  });

  // ═══ Ordering conflicts ══════════════════════════════════════════════════

  describe('ordering conflicts', () => {
    it('resolves: Tealium EventStream before Tealium', () => {
      const eventStream = matchProvider('https://collect.tealiumiq.com/event/tealium_event');
      expect(eventStream?.name).toBe('Tealium EventStream');
    });

    it('resolves: Tealium matches its own URL patterns', () => {
      const regular = matchProvider('https://collect.tealiumiq.com/data/i.gif');
      expect(regular?.name).toBe('Tealium');
    });

    it('resolves: Comscore matches /b path', () => {
      const cs = matchProvider('https://sb.scorecardresearch.com/b?c1=2&c2=123456');
      expect(cs?.name).toBe('Comscore');
    });

    it('resolves: Comscore matches /p path (merged Scorecard)', () => {
      const sc = matchProvider('https://scorecardresearch.com/p?c1=2&c2=123456');
      expect(sc?.name).toBe('Comscore');
    });

    it('resolves: Piwik PRO TM matches library-load URL (pair from AGENTS.md)', () => {
      const tm = matchProvider(
        'https://foo.piwik.pro/abcdef01-2345-6789-abcd-ef0123456789/123456.js'
      );
      expect(tm?.name).toBe('Piwik PRO TM');
    });

    it('resolves: Piwik PRO matches ppms.php endpoint (pair from AGENTS.md)', () => {
      const pp = matchProvider('https://foo.piwik.pro/ppms.php?action_name=PV&idsite=1');
      expect(pp?.name).toBe('Piwik PRO');
    });

    it('resolves: Adobe Server-Side (aepWebSDK) wins on adobedc.net before adobeAA chain', () => {
      const aep = matchProvider('https://edge.adobedc.net/ee/v2/interact?requestId=x');
      expect(aep?.name).toBe('Adobe Server-Side');
    });

    it('resolves: Adobe ECID wins on demdex id? before broad adobeAA demdex pattern (real overlap)', () => {
      const ecid = matchProvider('https://dpm.demdex.net/id?d_mid=123&d_orgid=ABC');
      expect(ecid?.name).toBe('Adobe ECID');
    });

    it('resolves: Adobe Client-Side matches its own omtrdc collection URL', () => {
      const aa = matchProvider(
        'https://metrics.example.sc.omtrdc.net/b/ss/prodrsid/1/JS-2.0.0/s123?pageURL=https%3A%2F%2Fexample.com%2F'
      );
      expect(aa?.name).toBe('Adobe Client-Side');
    });

    it('resolves: Google Ads wins on pagead conversion before DoubleClick', () => {
      const ads = matchProvider(
        'https://googleads.g.doubleclick.net/pagead/viewthroughconversion/987654321/?value=1.00'
      );
      expect(ads?.name).toBe('Google Ads');
    });

    it('resolves: DoubleClick matches Floodlight activity URL', () => {
      const dc = matchProvider('https://ad.doubleclick.net/activity;src=123456;type=x;cat=y');
      expect(dc?.name).toBe('DoubleClick');
    });
  });

  // ═══ Registry integrity ══════════════════════════════════════════════════

  describe('registry integrity', () => {
    it('every provider has a unique name', () => {
      const names = PROVIDERS.map((p) => p.name);
      const unique = new Set(names);
      expect(unique.size).toBe(names.length);
    });

    it('every provider has a non-empty pattern', () => {
      for (const p of PROVIDERS) {
        expect(p.pattern.source.length).toBeGreaterThan(0);
      }
    });

    it('every provider has a parseParams function', () => {
      for (const p of PROVIDERS) {
        expect(typeof p.parseParams).toBe('function');
      }
    });

    it('every provider has a color starting with #', () => {
      for (const p of PROVIDERS) {
        expect(p.color.startsWith('#')).toBe(true);
      }
    });

    it('has at least 59 providers registered', () => {
      expect(PROVIDERS.length).toBeGreaterThanOrEqual(59);
    });
  });
});
