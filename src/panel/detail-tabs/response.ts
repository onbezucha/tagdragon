// ─── RESPONSE TAB RENDERER ───────────────────────────────────────────────────

import { highlightJSON } from '../utils/syntax-highlight';
import { formatResponseMeta } from '../utils/response-metadata';
import { esc } from '../utils/format';
import type { ParsedRequest } from '@/types/request';

const LARGE_RESPONSE_THRESHOLD = 100_000;
const TRUNCATED_OUTPUT_LENGTH = 50_000;

/**
 * Render the Response tab: metadata header (Status / Time / Size) + syntax-highlighted body.
 */
export function renderResponse(data: ParsedRequest): string {
  const body = data.responseBody;
  const meta = formatResponseMeta({
    status: data.status,
    statusText: '',
    durationMs: data.duration,
    sizeBytes: data.size,
  });

  // Empty response with no metadata → nothing to show.
  if (!body && meta === null) {
    return '<div class="empty-tab">No response body.</div>';
  }

  const headerHtml = meta
    ? `<div class="response-header">
         <span class="response-header-status response-header-status--${meta.statusClass}">${esc(meta.statusText)}</span>
         <span class="response-header-time">${esc(meta.timeText)}</span>
         <span class="response-header-size">${esc(meta.sizeText)}</span>
       </div>`
    : '';

  // No body but we have metadata → header alone is enough.
  if (!body) {
    return headerHtml;
  }

  let pretty = body;
  let isTruncated = false;
  const totalLength = body.length;

  if (body.length < LARGE_RESPONSE_THRESHOLD) {
    // Small responses: try to parse and format JSON
    try {
      pretty = JSON.stringify(JSON.parse(body), null, 2);
    } catch {
      // Not JSON, use as-is
    }
  } else {
    // Large responses: try parse but truncate output to avoid performance issues
    isTruncated = true;
    try {
      const parsed = JSON.parse(body);
      pretty =
        JSON.stringify(parsed, null, 2).slice(0, TRUNCATED_OUTPUT_LENGTH) + '\n... (truncated)';
    } catch {
      // Not JSON or parse failed: truncate raw text
      pretty = body.slice(0, TRUNCATED_OUTPUT_LENGTH) + '\n... (truncated)';
    }
  }

  // highlightJSON returns pre-highlighted HTML; it falls back to escaped plain
  // text if the input isn't JSON, so it's safe to call unconditionally.
  const bodyHtml = `<pre class="json post-body">${highlightJSON(pretty)}</pre>`;

  const truncationWarning = isTruncated
    ? `<div class="response-truncation-warning">⚠ Response truncated at ${TRUNCATED_OUTPUT_LENGTH.toLocaleString()} characters (original: ${totalLength.toLocaleString()})</div>`
    : '';

  return `${headerHtml}${bodyHtml}${truncationWarning}`;
}
