// ─── RESPONSE METADATA FORMATTER ─────────────────────────────────────────────

import { formatBytes } from '@/shared/format-bytes';

/** Raw metadata about a single response (mirrors fields on ParsedRequest). */
export interface ResponseMeta {
  status: number;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
}

export interface FormattedResponseMeta {
  statusClass: 'status-ok' | 'status-redirect' | 'status-error' | 'status-info';
  statusText: string;
  timeText: string;
  sizeText: string;
}

/**
 * Standard HTTP status text for codes that may arrive without a server-provided
 * statusText. Used as a fallback when the network stack gives us an empty string.
 */
const HTTP_STATUS_TEXT: Record<number, string> = {
  200: 'OK',
  201: 'Created',
  204: 'No Content',
  301: 'Moved Permanently',
  302: 'Found',
  304: 'Not Modified',
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
};

/**
 * Format response metadata into a display-ready object.
 * Returns null if status is 0 (no response data available — e.g. preflight, failed).
 */
export function formatResponseMeta(meta: ResponseMeta): FormattedResponseMeta | null {
  if (meta.status === 0) return null;

  const statusClass: FormattedResponseMeta['statusClass'] =
    meta.status >= 500 || meta.status >= 400
      ? 'status-error'
      : meta.status >= 300
        ? 'status-redirect'
        : meta.status >= 200
          ? 'status-ok'
          : 'status-info';

  // Prefer server-provided text, fall back to known-code lookup, else empty.
  const resolvedText = meta.statusText || HTTP_STATUS_TEXT[meta.status] || '';
  const statusText = resolvedText ? `${meta.status} ${resolvedText}` : `${meta.status}`;

  const timeText =
    meta.durationMs <= 0
      ? '—'
      : meta.durationMs < 1000
        ? `${Math.round(meta.durationMs)}ms`
        : `${(meta.durationMs / 1000).toFixed(1)}s`;

  const sizeText = formatBytes(meta.sizeBytes);

  return { statusClass, statusText, timeText, sizeText };
}
