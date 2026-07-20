// ─── PROVIDER BRAND COLORS ────────────────────────────────────────────────────
// Deterministic, brand-faithful color lookups for analytics/marketing providers.
// Used by the redesigned UI to give each provider a consistent visual identity
// across the panel (rows, badges, pills, request detail headers, etc.).
//
// All functions are pure and safe for any input string (including empty / unknown).
// Lookups are case-insensitive and whitespace-normalized.

/** Normalized name -> hex brand color for known providers. */
const PROVIDER_BRAND_COLORS: Record<string, string> = {
  // Google
  ga4: '#E37400',
  'google analytics': '#E37400',
  'google ads': '#4285F4',

  // Meta
  'meta pixel': '#0866FF',
  meta: '#0866FF',
  'facebook pixel': '#0866FF',

  // Adobe
  'adobe analytics': '#FA0F00',
  'adobe ecid': '#4B21A8',
  'adobe target': '#2B6AC6',
  'aep web sdk': '#FA0F00',

  // TikTok (uses red dot #FE2C55 per spec)
  tiktok: '#FE2C55',

  // LinkedIn
  linkedin: '#0A66C2',

  // X (Twitter)
  x: '#1D9BF0',
  twitter: '#1D9BF0',

  // Pinterest
  pinterest: '#E60023',

  // Microsoft
  'bing ads': '#008373',
  clarity: '#0078D4',

  // Hotjar
  hotjar: '#FD3A5C',

  // Product analytics
  mixpanel: '#7856FF',
  amplitude: '#1E61F0',

  // CDP
  segment: '#52BD95',

  // Ads
  criteo: '#F2682A',
  doubleclick: '#4285F4',

  // Tag managers
  tealium: '#00B5AB',
  matomo: '#3152A5',
  'piwik pro': '#2CC8FF',
};

// ─── NORMALIZATION ───────────────────────────────────────────────────────────

/** Trim + collapse internal whitespace + lowercase. Used for case-insensitive lookups. */
function normalize(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

// ─── HASH-BASED FALLBACK ──────────────────────────────────────────────────────

/** Convert HSL components (h: 0-360, s: 0-100, l: 0-100) to a `#RRGGBB` hex string. */
function hslToHex(h: number, s: number, l: number): string {
  const sNorm = s / 100;
  const lNorm = l / 100;
  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp >= 0 && hp < 1) {
    r = c;
    g = x;
  } else if (hp < 2) {
    r = x;
    g = c;
  } else if (hp < 3) {
    g = c;
    b = x;
  } else if (hp < 4) {
    g = x;
    b = c;
  } else if (hp < 5) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const m = lNorm - c / 2;
  const to255 = (v: number): string => {
    const n = Math.max(0, Math.min(255, Math.round((v + m) * 255)));
    return n.toString(16).padStart(2, '0');
  };
  return `#${to255(r)}${to255(g)}${to255(b)}`;
}

/**
 * Deterministic hash → HSL color (lightness 55-70% for readability on dark bg).
 * Returns a `#RRGGBB` hex string. Same input always yields the same color.
 */
function getColorFromHash(name: string): string {
  const key = normalize(name);
  // djb2-style hash — stable across runs and platforms.
  let hash = 5381;
  for (let i = 0; i < key.length; i++) {
    hash = ((hash << 5) + hash + key.charCodeAt(i)) | 0;
  }
  // Map to a wide but bounded hue range, and a comfortable saturation.
  const hue = Math.abs(hash) % 360;
  const saturation = 65 + (Math.abs(hash >> 8) % 20); // 65-84
  const lightness = 55 + (Math.abs(hash >> 16) % 16); // 55-70
  return hslToHex(hue, saturation, lightness);
}

// ─── PUBLIC API ───────────────────────────────────────────────────────────────

/** Returns a hex color for any provider name (empty/unknown → hash fallback). */
export function getProviderColor(providerName: string): string {
  const key = normalize(providerName);
  if (key.length > 0 && PROVIDER_BRAND_COLORS[key] !== undefined) {
    return PROVIDER_BRAND_COLORS[key];
  }
  return getColorFromHash(key);
}

/** Returns an rgba glow string derived from the provider's color at ~30% alpha. */
export function getProviderGlow(providerName: string): string {
  const hex = getProviderColor(providerName);
  // Normalize to 6-char lowercase hex.
  const clean = hex.replace('#', '').toLowerCase();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, 0.3)`;
}
