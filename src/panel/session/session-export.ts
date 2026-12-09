// ─── SESSION EXPORT (Phase 1 + 2 — JSON + Markdown + CSV + Audit CSV) ───────
// Entry points for downloading session artifacts as files.

import type { DataLayerSession } from '@/types/session';
import { downloadJson, downloadCsv } from '@/panel/utils/export';
import {
  ANALYTICS_REQUIRED_EVENTS,
  ADS_REQUIRED_EVENTS,
} from '@/panel/datalayer/utils/consent-matcher';
import { buildMarkdownReport } from './report-builder';
import { buildCsvFromSession } from './csv-exporter';
import { trackEvent } from './telemetry';

// ─── FILENAME HELPERS ──────────────────────────────────────────────────────

function sanitizeHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/[^a-z0-9.-]/gi, '-');
  } catch {
    return 'unknown';
  }
}

function timestampSuffix(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `-${pad(d.getHours())}${pad(d.getMinutes())}`
  );
}

// ─── JSON EXPORT (Phase 1) ─────────────────────────────────────────────────

export function exportSessionJson(session: DataLayerSession): void {
  const payload = {
    schemaVersion: session.schemaVersion,
    exportedAt: new Date().toISOString(),
    session: {
      id: session.id,
      title: session.title,
      url: session.url,
      createdAt: session.createdAt,
      sources: session.sources,
      sourceLabels: session.sourceLabels,
      metadata: session.metadata,
    },
    entries: session.entries,
    consentTimeline: session.consentTimeline,
    validationResults: session.validationResults,
    correlations: session.correlations,
  };

  const hostname = sanitizeHostname(session.url);
  const filename = `tagdragon-session-${hostname}-${timestampSuffix()}.json`;
  downloadJson(payload, filename);
  void trackEvent('export_json');
}

// ─── MARKDOWN EXPORT (Phase 2) ─────────────────────────────────────────────

export function exportSessionMarkdown(session: DataLayerSession): void {
  const markdown = buildMarkdownReport(session);
  const hostname = sanitizeHostname(session.url);
  const filename = `tagdragon-session-${hostname}-${timestampSuffix()}.md`;
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  void trackEvent('export_markdown');
}

/** Returns the Markdown report without downloading (for preview). */
export function previewSessionMarkdown(session: DataLayerSession): string {
  return buildMarkdownReport(session);
}

// ─── CSV EXPORT — E-commerce items (Phase 2) ──────────────────────────────

export function exportSessionCsv(session: DataLayerSession): void {
  const rows = buildCsvFromSession(session);
  const hostname = sanitizeHostname(session.url);
  const filename = `tagdragon-items-${hostname}-${timestampSuffix()}.csv`;
  downloadCsv(rows, filename);
  void trackEvent('export_csv');
}

/** Returns the CSV rows without downloading (for preview). */
export function previewSessionCsv(session: DataLayerSession): string[][] {
  return buildCsvFromSession(session);
}

// ─── CONSENT AUDIT CSV (Phase 4) ──────────────────────────────────────────

export function exportConsentAudit(session: DataLayerSession): void {
  const rows = buildConsentAuditRows(session);
  const hostname = sanitizeHostname(session.url);
  const filename = `tagdragon-consent-audit-${hostname}-${timestampSuffix()}.csv`;
  downloadCsv(rows, filename);
  void trackEvent('export_audit_csv');
}

export function buildConsentAuditRows(session: DataLayerSession): string[][] {
  const rows: string[][] = [];
  rows.push([
    'timestamp',
    'event_type',
    'event_name',
    'cmp_name',
    'ad_storage',
    'analytics_storage',
    'ad_user_data',
    'ad_personalization',
    'is_violation',
    'notes',
  ]);

  let prevSnap: (typeof session.consentTimeline)[number] | null = null;

  // Iterate chronologically
  const events: { ts: string; rows: string[] }[] = [];

  // CMP loads + changes — uses field-by-field comparison (no JSON.stringify)
  for (const snap of session.consentTimeline) {
    if (snap.status !== 'captured' || !snap.data) continue;
    const data = snap.data;
    const cmpName = data.cmp?.name ?? '';
    const gcm = data.googleConsentMode;
    const prevGcm = prevSnap?.data?.googleConsentMode;
    const isChange =
      !prevGcm ||
      prevGcm.ad_storage !== gcm?.ad_storage ||
      prevGcm.analytics_storage !== gcm?.analytics_storage ||
      prevGcm.ad_user_data !== gcm?.ad_user_data ||
      prevGcm.ad_personalization !== gcm?.ad_personalization;
    const isFirst = !prevSnap;

    events.push({
      ts: snap.timestamp,
      rows: [
        snap.timestamp,
        isFirst ? 'cmp_load' : isChange ? 'consent_change' : 'consent_unchanged',
        '',
        cmpName,
        gcm?.ad_storage ?? '',
        gcm?.analytics_storage ?? '',
        gcm?.ad_user_data ?? '',
        gcm?.ad_personalization ?? '',
        'false',
        isFirst ? 'Initial CMP load' : isChange ? 'User updated preferences' : '',
      ],
    });
    prevSnap = snap;
  }

  // Push events with violations — reuses exported event sets from consent-matcher
  // (single source of truth). We reimplement the violation check inline because
  // matchConsentToPush() reads live state, while here we have a snapshot from
  // a saved session.
  for (const entry of session.entries) {
    if (!entry._eventName) continue;

    // Find latest captured snapshot <= entry timestamp
    let snap: (typeof session.consentTimeline)[number] | null = null;
    for (const s of session.consentTimeline) {
      if (s.timestamp <= entry.timestamp && s.status === 'captured') {
        if (!snap || s.timestamp > snap.timestamp) snap = s;
      }
    }
    if (!snap?.data?.googleConsentMode) continue;

    const gcm = snap.data.googleConsentMode;
    const eventName = entry._eventName;
    const isViolation =
      (gcm.analytics_storage === 'denied' && ANALYTICS_REQUIRED_EVENTS.has(eventName)) ||
      (gcm.ad_storage === 'denied' && ADS_REQUIRED_EVENTS.has(eventName));

    events.push({
      ts: entry.timestamp,
      rows: [
        entry.timestamp,
        'push_event',
        eventName,
        snap.data.cmp?.name ?? '',
        gcm.ad_storage ?? '',
        gcm.analytics_storage ?? '',
        gcm.ad_user_data ?? '',
        gcm.ad_personalization ?? '',
        isViolation ? 'true' : 'false',
        `Push #${entry.id}`,
      ],
    });
  }

  // Sort events by timestamp
  events.sort((a, b) => a.ts.localeCompare(b.ts));
  for (const e of events) rows.push(e.rows);

  return rows;
}
