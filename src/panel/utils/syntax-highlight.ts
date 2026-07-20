// ─── JSON SYNTAX HIGHLIGHT ────────────────────────────────────────────────────

import { escapeHtml } from '@/shared/escape';

// ─── TOKEN PATTERNS ───────────────────────────────────────────────────────────
// Order matters: the FIRST matching alternative wins because the regex is
// applied left-to-right and each branch is mutually exclusive at a given
// position. Strings are tried before numbers/bools/null so that e.g. "true"
// inside quotes is not misclassified as a boolean literal.
//
// `STRING_RE` matches a JSON string literal (double-quoted, with backslash
// escapes). Numbers/bools/null/keys are matched as part of an alternation
// that uses a single shared string matcher for "is this a string?".
const STRING_RE = /"(?:[^"\\]|\\.)*"/y;

/**
 * Tokenize a pretty-printed JSON string and emit HTML with semantic spans.
 *
 * Strategy: walk left-to-right with a sticky regex (`/y`) that consumes the
 * next string literal; based on a small state machine we decide whether the
 * string is a KEY (followed by whitespace and a colon) or a VALUE. Numbers,
 * booleans, null and punctuation are matched by sibling regexes.
 *
 * All raw characters are HTML-escaped before being placed inside spans, so
 * payloads like `</span><script>...` render as visible text.
 */
function tokenize(jsonText: string): string {
  const len = jsonText.length;
  let out = '';
  let i = 0;
  // Key-position tracker: true when the next string token is a key (object
  // member name), false when it is a value. We start in "key position"
  // because the JSON value at top level is usually an object.
  let inKeyPosition = true;

  while (i < len) {
    const ch = jsonText[i];

    // ─── Whitespace — pass through (already safe; no HTML chars) ────────────
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      out += ch;
      i += 1;
      continue;
    }

    // ─── Punctuation — leave plain; color comes from .post-body ───────────
    if (ch === '{' || ch === '}' || ch === '[' || ch === ']' || ch === ',') {
      out += escapeHtml(ch);
      // After `{` or `,` the next string (if any) is a key. After `}` or `]`
      // it is a value. `[` always opens an array of values.
      if (ch === '{' || ch === ',') inKeyPosition = true;
      else if (ch === '}' || ch === ']') inKeyPosition = false;
      i += 1;
      continue;
    }

    // ─── Colon — also a control character that flips key→value mode ──────
    if (ch === ':') {
      out += escapeHtml(ch);
      inKeyPosition = false;
      i += 1;
      continue;
    }

    // ─── String literal — KEY vs VALUE depends on state ──────────────────
    if (ch === '"') {
      STRING_RE.lastIndex = i;
      const match = STRING_RE.exec(jsonText);
      if (match) {
        const literal = match[0];
        const escaped = escapeHtml(literal);
        if (inKeyPosition) {
          // Look ahead past whitespace for `:`. If found, this is a key.
          let j = i + literal.length;
          while (j < len && /\s/.test(jsonText[j])) j += 1;
          if (jsonText[j] === ':') {
            out += `<span class="json-key">${escaped}</span>`;
            // Stay in key-position aware: we will flip to value on the `:`.
          } else {
            out += `<span class="json-string">${escaped}</span>`;
            inKeyPosition = false;
          }
        } else {
          out += `<span class="json-string">${escaped}</span>`;
        }
        i += literal.length;
        continue;
      }
      // Unterminated string — fall through and treat as plain text.
      out += escapeHtml(ch);
      i += 1;
      continue;
    }

    // ─── Number — bare digits, optional sign/exp. JSON forbids leading + ─
    if (ch === '-' || (ch >= '0' && ch <= '9')) {
      const numMatch = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
      numMatch.lastIndex = i;
      const m = numMatch.exec(jsonText);
      if (m) {
        out += `<span class="json-number">${escapeHtml(m[0])}</span>`;
        i += m[0].length;
        inKeyPosition = false;
        continue;
      }
    }

    // ─── Booleans ─────────────────────────────────────────────────────────
    if (jsonText.startsWith('true', i)) {
      out += `<span class="json-bool">true</span>`;
      i += 4;
      inKeyPosition = false;
      continue;
    }
    if (jsonText.startsWith('false', i)) {
      out += `<span class="json-bool">false</span>`;
      i += 5;
      inKeyPosition = false;
      continue;
    }

    // ─── null ─────────────────────────────────────────────────────────────
    if (jsonText.startsWith('null', i)) {
      // Guard against accidental prefix matches like "nullable" — only match
      // when the next char is a JSON delimiter.
      const next = jsonText[i + 4];
      if (next === undefined || next === ',' || next === '}' || next === ']' || /\s/.test(next)) {
        out += `<span class="json-null">null</span>`;
        i += 4;
        inKeyPosition = false;
        continue;
      }
    }

    // ─── Fallback — copy one char, escaped ────────────────────────────────
    out += escapeHtml(ch);
    i += 1;
  }

  return out;
}

// ─── SEARCH HIGHLIGHT ─────────────────────────────────────────────────────────
//
// Apply highlight-term wrapping AFTER escaping+tokenising so that we only
// touch the text content of spans (never attribute values). We split the
// HTML on every span tag boundary, then wrap matches in each text run.

const SPAN_TAG_RE = /<\/?span\b[^>]*>/gi;

/**
 * Wrap every case-insensitive occurrence of `term` inside `html` with
 * `<span class="json-match">…</span>`. Only text between tags is matched;
 * tag names and attributes are untouched.
 */
function applySearchHighlight(html: string, term: string): string {
  if (!term) return html;
  // Escape regex metacharacters in the search term so user input is safe.
  const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matchRe = new RegExp(escapedTerm, 'gi');

  // Split keeps the delimiters (the span tags) in the result, so we can
  // reassemble without disturbing tag structure.
  const parts = html.split(SPAN_TAG_RE);
  for (let idx = 0; idx < parts.length; idx += 1) {
    // Even indices are text content (outside span tags); odd indices are the
    // tag delimiters themselves and must not be modified.
    if (idx % 2 === 1) continue;
    parts[idx] = parts[idx].replace(matchRe, (m) => `<span class="json-match">${m}</span>`);
  }
  return parts.join('');
}

// ─── PUBLIC API ───────────────────────────────────────────────────────────────

/**
 * Highlight a JSON string with syntax coloring.
 * Returns an HTML string with <span> elements wrapping tokens.
 * Falls back to escaped plain text if JSON is invalid.
 *
 * @param jsonString   Raw JSON string (or any text)
 * @param highlightTerm Optional search term to highlight with orange background
 * @param options      Optional: { minify?: boolean } — if true, minify the JSON first
 * @returns HTML string safe to inject via innerHTML
 */
export function highlightJSON(
  jsonString: string,
  highlightTerm?: string,
  options?: { minify?: boolean }
): string {
  // Edge case: empty / nullish input — nothing to render.
  if (jsonString == null || jsonString === '') return '';

  // Step 1 — normalise: try to parse, pretty-print (or minify). On failure
  // fall back to the raw text so the user still sees something readable.
  let source = jsonString;
  try {
    const parsed: unknown = JSON.parse(jsonString);
    source = options?.minify ? JSON.stringify(parsed) : JSON.stringify(parsed, null, 2);
  } catch {
    // Not valid JSON — render the text as-is (still escaped for safety).
  }

  // Step 2 — escape + tokenise. All HTML special chars are escaped BEFORE
  // any span wrapping, so injection attempts inside values cannot execute.
  let html = tokenize(source);

  // Step 3 — optional search-term highlighting on text nodes only.
  const term = highlightTerm?.trim();
  if (term) {
    html = applySearchHighlight(html, term);
  }

  return html;
}
