// ─── SESSION SERIALIZER (Phase 7A) ─────────────────────────────────────────
// Builds a DataLayerSession snapshot from live state.
// Pure function — no DOM, no IndexedDB, no Chrome API.
//
// Reads from (all in single synchronous tick — atomic snapshot):
//   - dlState (DataLayerState): entries, sources, sourceLabels, cumulative cache
//   - consent-timeline: all snapshots
//   - validation map: getValidationErrors(pushId)
//   - correlation utility: findCorrelatedRequests(push, allRequests, windowMs)
//   - consent-matcher: matchConsentToPush(push) for metadata
//
// PII redaction: values under `ecommerce.*` paths with PII key names
// (PII_ECOMMERCE_FIELDS) are replaced with '[REDACTED]'.
// Non-ecommerce paths are left untouched (DECISIONS.md #7).

import { PII_ECOMMERCE_FIELDS } from '@/shared/constants';
import type { DataLayerPush, DataLayerSource, DlTimelineEntry } from '@/types/datalayer';
import { isDlNavMarker, isDlPush } from '@/types/datalayer';
import type {
  DataLayerSession,
  SessionMetadata,
  SessionPushData,
  SessionPushCorrelation,
  SessionCorrelatedRequest,
} from '@/types/session';
import * as dlState from '@/panel/datalayer/state';
import type { ConsentSnapshot } from '@/panel/state/consent-timeline';
import { getAllConsentSnapshots } from '@/panel/state/consent-timeline';
import { matchConsentToPush } from '@/panel/datalayer/utils/consent-matcher';
import { findCorrelatedRequests } from '@/panel/datalayer/utils/correlation';
import { getAllRequests } from '@/panel/state';

// ─── HELPERS ────────────────────────────────────────────────────────────────

function serializeEntry(entry: DlTimelineEntry): SessionPushData {
  if (isDlNavMarker(entry)) {
    // Nav markers use a minimal shape — not a "push" per se, but stored for context.
    return {
      id: entry.id,
      source: 'navigation' as DataLayerSource, // nav marker sentinel
      sourceLabel: 'Navigation',
      pushIndex: entry.pushIndex,
      timestamp: entry.timestamp,
      data: entry.data,
      _ecommerceType: null,
      _eventName: undefined,
    };
  }
  const push = entry as DataLayerPush;
  return {
    id: push.id,
    source: push.source,
    sourceLabel: push.sourceLabel,
    pushIndex: push.pushIndex,
    timestamp: push.timestamp,
    data: redactEcommercePii(push.data),
    _ecommerceType: push._ecommerceType ?? null,
    _eventName: push._eventName,
  };
}

function redactEcommercePii(data: Record<string, unknown>): Record<string, unknown> {
  return redactRecursive(data, '', false) as Record<string, unknown>;
}

/**
 * Recursive walker. When the current path enters the `ecommerce.*` namespace,
 * PII key values get replaced with '[REDACTED]'. Other paths are left intact.
 */
function redactRecursive(value: unknown, pathPrefix: string, insideEcommerce: boolean): unknown {
  if (value === null || typeof value !== 'object') return value;

  if (Array.isArray(value)) {
    return value.map((item) => {
      const childPrefix = insideEcommerce ? pathPrefix : pathPrefix;
      return redactRecursive(item, childPrefix, insideEcommerce);
    });
  }

  const obj = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};

  for (const [key, val] of Object.entries(obj)) {
    const newPrefix = pathPrefix ? `${pathPrefix}.${key}` : key;
    const isNowInsideEcommerce = insideEcommerce || key === 'ecommerce';

    if (isNowInsideEcommerce && PII_ECOMMERCE_FIELDS.has(key)) {
      result[key] = '[REDACTED]';
      continue;
    }

    result[key] = redactRecursive(val, newPrefix, isNowInsideEcommerce);
  }

  return result;
}

function buildCorrelations(
  entries: readonly DlTimelineEntry[],
  correlationWindowMs: number
): SessionPushCorrelation[] {
  const allRequests = getAllRequests();
  const correlations: SessionPushCorrelation[] = [];

  for (const entry of entries) {
    if (!isDlPush(entry)) continue;
    const push = entry as DataLayerPush;
    const corr = findCorrelatedRequests(push, allRequests, correlationWindowMs);
    if (corr.length === 0) continue;
    correlations.push({
      pushId: push.id,
      correlatedRequests: corr.map((c) => ({
        id: c.request.id,
        provider: c.request.provider,
        url: c.request.url,
        timestamp: c.request.timestamp,
        _eventName: c.request._eventName,
      })) as SessionCorrelatedRequest[],
    });
  }

  return correlations;
}

function computeMetadata(
  entries: readonly DlTimelineEntry[],
  correlations: SessionPushCorrelation[]
): SessionMetadata {
  let totalPushes = 0;
  let ecommerceEvents = 0;
  let consentViolations = 0;

  for (const entry of entries) {
    if (!isDlPush(entry)) continue;
    const push = entry as DataLayerPush;
    totalPushes++;
    if (push._ecommerceType) ecommerceEvents++;
    const consent = matchConsentToPush(push);
    if (consent.isViolation) consentViolations++;
  }

  let validationErrors = 0;
  for (const entry of entries) {
    if (!isDlPush(entry)) continue;
    const errors = dlState.getValidationErrors((entry as DataLayerPush).id);
    validationErrors += errors.filter((r) => r.severity === 'error').length;
  }

  // Duration: first push ts → last push ts (in ms)
  let duration = 0;
  const firstPush = entries.find(isDlPush);
  const lastPush = [...entries].reverse().find(isDlPush);
  if (firstPush && lastPush) {
    const first = Date.parse(firstPush.timestamp);
    const last = Date.parse(lastPush.timestamp);
    if (!isNaN(first) && !isNaN(last)) {
      duration = Math.max(0, last - first);
    }
  }

  // Total nav markers
  const totalNavMarkers = entries.filter(isDlNavMarker).length;

  // Unused correlations — included in return shape but not in metadata
  void correlations;

  return {
    totalPushes,
    totalNavMarkers,
    ecommerceEvents,
    consentViolations,
    validationErrors,
    duration,
  };
}

function defaultTitle(): string {
  let hostname = 'unknown';
  const date = new Date().toISOString().slice(0, 10);
  try {
    hostname = window.location.hostname;
  } catch {
    // window may not exist in tests
  }
  return `${hostname} — ${date}`;
}

function serializeSnapshots(snapshots: readonly ConsentSnapshot[]): ConsentSnapshot[] {
  // ConsentSnapshot is already a structured object; spread for shallow copy.
  // structuredClone not used because ConsentSnapshot may contain non-cloneable refs.
  return snapshots.map((s) => ({ ...s, data: s.data ? { ...s.data } : null }));
}

function collectValidationResults(
  entries: readonly DlTimelineEntry[]
): Record<number, ReturnType<typeof dlState.getValidationErrors>> {
  const result: Record<number, ReturnType<typeof dlState.getValidationErrors>> = {};
  for (const entry of entries) {
    if (!isDlPush(entry)) continue;
    const id = (entry as DataLayerPush).id;
    const errors = dlState.getValidationErrors(id);
    if (errors.length > 0) result[id] = errors;
  }
  return result;
}

// ─── MAIN FUNCTION ─────────────────────────────────────────────────────────

export function serializeSession(): DataLayerSession {
  // Atomic snapshot — all reads in single synchronous tick
  const entries = dlState.getAllDlEntries();
  const sources: DataLayerSource[] = Array.from(dlState.getDlSources());

  // Source labels: sourceLabels map (Map<DataLayerSource, string>)
  const sourceLabelsMap = dlState.getDlSourceLabels();
  const sourceLabels: Record<string, string> = {};
  sourceLabelsMap.forEach((v, k) => {
    sourceLabels[k] = v;
  });

  // Correlation window from config
  const correlationWindowMs = dlState.getCorrelationWindow();

  // Build all derived data in single tick
  const correlations = buildCorrelations(entries, correlationWindowMs);
  const metadata = computeMetadata(entries, correlations);

  return {
    schemaVersion: 1,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    url: typeof window !== 'undefined' ? window.location.href : 'about:blank',
    title: defaultTitle(),
    entries: entries.map(serializeEntry),
    sources,
    sourceLabels,
    consentTimeline: serializeSnapshots(getAllConsentSnapshots()),
    validationResults: collectValidationResults(entries),
    correlations,
    metadata,
    tags: [],
  };
}
