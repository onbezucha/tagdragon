import { describe, it, expect } from 'vitest';
import { googleAds } from '@/providers/google/google-ads';
import { adform } from '@/providers/marketing/adform';
import { safeParseParams } from '@/providers/safe-parse';

describe('values containing a literal % do not break parsers', () => {
  it('google ads', () => {
    const r = googleAds.parseParams(
      'https://googleads.g.doubleclick.net/pagead/viewthroughconversion/1/?tiba=100%25%20off&url=https%3A%2F%2Fx.cz%2F%3Fa%3D100%2525',
      null
    );
    expect(r['Page Title']).toBe('100% off');
    expect(r['Page URL']).toBe('https://x.cz/?a=100%25');
  });
  it('adform', () => {
    const r = adform.parseParams(
      'https://track.adform.net/Serving/TrackPoint/?ADFPageName=100%25%20off',
      null
    );
    expect(r['Page Name']).toBe('100% off');
  });
});

describe('safeParseParams', () => {
  it('returns {} instead of throwing', () => {
    const bad = {
      name: 'Bad',
      parseParams: () => {
        throw new Error('x');
      },
    };
    expect(safeParseParams(bad, 'https://x', null)).toEqual({});
  });
});
