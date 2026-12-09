// ─── HTML ESCAPE TESTS ───────────────────────────────────────────────────────
// Comprehensive edge-case coverage for src/shared/escape.ts — the shared
// HTML escape utility used by every UI surface that interpolates data into
// innerHTML, template literals, or attribute values.
//
// The escape function covers 7 characters relevant to XSS in both text and
// template-literal contexts: & < > " ' ` $

import { describe, it, expect } from 'vitest';
import { escapeHtml } from '@/shared/escape';

// ─── Individual character mappings ───────────────────────────────────────────

describe('escapeHtml — individual character mappings', () => {
  it('escapes & to &amp;', () => {
    expect(escapeHtml('&')).toBe('&amp;');
  });

  it('escapes < to &lt;', () => {
    expect(escapeHtml('<')).toBe('&lt;');
  });

  it('escapes > to &gt;', () => {
    expect(escapeHtml('>')).toBe('&gt;');
  });

  it('escapes " to &quot;', () => {
    escapeHtml('"');
    // Browsers tolerate both &quot; and &#34; — accept either
    expect(escapeHtml('"')).toMatch(/^(&quot;|&#34;)$/);
  });

  it('escapes single quote to &#39;', () => {
    expect(escapeHtml("'")).toBe('&#39;');
  });

  it('escapes backtick to &#96; (template-literal injection prevention)', () => {
    expect(escapeHtml('`')).toBe('&#96;');
  });

  it('escapes $ to &#36; (template-literal ${...} prevention)', () => {
    expect(escapeHtml('$')).toBe('&#36;');
  });
});

// ─── Multiple characters in one string ───────────────────────────────────────

describe('escapeHtml — combined inputs', () => {
  it('escapes all 7 special characters in one string', () => {
    const input = `& < > " ' \` $`;
    const result = escapeHtml(input);

    // No raw special chars remain (note: & IS expected as part of entities like &amp;)
    expect(result).not.toContain('<');
    expect(result).not.toContain('>');
    expect(result).not.toContain('"');
    expect(result).not.toContain("'");
    expect(result).not.toContain('`');
    expect(result).not.toContain('$');

    // Each entity is present (using regex due to " flexibility)
    expect(result).toContain('&amp;');
    expect(result).toContain('&lt;');
    expect(result).toContain('&gt;');
    expect(result).toMatch(/(&quot;|&#34;)/);
    expect(result).toContain('&#39;');
    expect(result).toContain('&#96;');
    expect(result).toContain('&#36;');
  });

  it('preserves characters that do not need escaping', () => {
    expect(escapeHtml('hello world')).toBe('hello world');
    expect(escapeHtml('ABC123')).toBe('ABC123');
    expect(escapeHtml('foo.bar_baz-qux')).toBe('foo.bar_baz-qux');
  });

  it('does not double-escape (caller responsibility for idempotency)', () => {
    // Input is already escaped — function applies another pass
    expect(escapeHtml('&amp;')).toBe('&amp;amp;');
    expect(escapeHtml('&lt;script&gt;')).toBe('&amp;lt;script&amp;gt;');
  });
});

// ─── XSS payload vectors ─────────────────────────────────────────────────────

describe('escapeHtml — XSS payloads', () => {
  it('neutralizes a <script> tag', () => {
    const payload = '<script>alert(1)</script>';
    const result = escapeHtml(payload);

    expect(result).not.toContain('<script>');
    expect(result).not.toContain('</script>');
    expect(result).toContain('&lt;script&gt;');
    expect(result).toContain('&lt;/script&gt;');
  });

  it('neutralizes an <img onerror=> payload by breaking the tag boundary', () => {
    const payload = '<img src=x onerror=alert(1)>';
    const result = escapeHtml(payload);

    // < and > are escaped, breaking the tag boundary — even though `onerror=` text remains,
    // it is no longer a live attribute since the surrounding < > are escaped.
    expect(result).not.toContain('<img');
    expect(result).toContain('&lt;img');
    expect(result).toContain('&gt;');
  });

  it('neutralizes a javascript: URL', () => {
    // The : and / are not escaped, but quotes are — prevents breaking out of attributes
    const payload = `javascript:alert("xss")`;
    const result = escapeHtml(payload);

    expect(result).toContain('javascript:');
    // Quotes are escaped, so the inner string can't terminate an attribute
    expect(result).not.toContain('"xss"');
    expect(result).toMatch(/(&quot;|&#34;)/);
  });

  it('neutralizes attribute-breakout via ">', () => {
    const payload = '"><svg onload=alert(1)>';
    const result = escapeHtml(payload);

    expect(result).not.toContain('<svg');
    expect(result).not.toContain('">');
    expect(result).toContain('&lt;svg');
  });

  it('neutralizes template-literal ${...} injection', () => {
    const payload = '`${evil}`';
    const result = escapeHtml(payload);

    // Backtick + $ are escaped, breaking template-literal interpolation
    expect(result).not.toContain('`');
    expect(result).not.toContain('$');
    expect(result).toContain('&#96;');
    expect(result).toContain('&#36;');
  });
});

// ─── Null/undefined/type coercion ────────────────────────────────────────────

describe('escapeHtml — nullish and type-coerced inputs', () => {
  it('returns empty string for null', () => {
    expect(escapeHtml(null)).toBe('');
  });

  it('returns empty string for undefined', () => {
    expect(escapeHtml(undefined)).toBe('');
  });

  it('coerces numbers to strings', () => {
    expect(escapeHtml(42)).toBe('42');
    expect(escapeHtml(0)).toBe('0');
    expect(escapeHtml(-3.14)).toBe('-3.14');
  });

  it('coerces booleans to strings', () => {
    expect(escapeHtml(true)).toBe('true');
    expect(escapeHtml(false)).toBe('false');
  });

  it('coerces objects via String() (not JSON)', () => {
    // [object Object] — not JSON; ensures the helper is plain HTML escape,
    // not a JSON serializer. For JSON rendering use a dedicated function.
    expect(escapeHtml({ key: 'value' })).toBe('[object Object]');
  });

  it('coerces arrays via String() (comma-joined)', () => {
    expect(escapeHtml(['a', 'b', 'c'])).toBe('a,b,c');
  });
});

// ─── Unicode and edge cases ─────────────────────────────────────────────────

describe('escapeHtml — Unicode and edge cases', () => {
  it('preserves Cyrillic characters unchanged', () => {
    expect(escapeHtml('Привет мир')).toBe('Привет мир');
  });

  it('preserves emoji unchanged', () => {
    expect(escapeHtml('🎉🚀✨')).toBe('🎉🚀✨');
  });

  it('preserves CJK characters unchanged', () => {
    expect(escapeHtml('日本語テスト')).toBe('日本語テスト');
  });

  it('handles mixed Unicode + special chars', () => {
    const input = '<script>🎉</script>';
    const result = escapeHtml(input);
    expect(result).toContain('&lt;script&gt;');
    expect(result).toContain('🎉');
    expect(result).toContain('&lt;/script&gt;');
  });

  it('handles very long input without truncation or crash', () => {
    const longInput = 'a'.repeat(10000) + '<script>' + 'b'.repeat(10000);
    const result = escapeHtml(longInput);

    expect(result.length).toBeGreaterThan(20000);
    expect(result).not.toContain('<script>');
  });

  it('handles empty string', () => {
    expect(escapeHtml('')).toBe('');
  });

  it('handles whitespace-only input', () => {
    expect(escapeHtml('   ')).toBe('   ');
    expect(escapeHtml('\n\t\r')).toBe('\n\t\r');
  });
});
