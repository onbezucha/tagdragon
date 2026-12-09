// ─── REPORT BUILDER ─────────────────────────────────────────────────────────
// Generates a ticket-ready Markdown report from a DataLayerSession.
// Pure function — no DOM, no Chrome API, no side effects.

import type { DataLayerSession } from '@/types/session';
import type { ConsentSnapshot } from '@/panel/state/consent-timeline';
import {
  ANALYTICS_REQUIRED_EVENTS,
  ADS_REQUIRED_EVENTS,
} from '@/panel/datalayer/utils/consent-matcher';

// ─── HELPERS ────────────────────────────────────────────────────────────────

function formatTimeOnly(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toISOString().slice(11, 19); // HH:MM:SS
  } catch {
    return iso;
  }
}

function formatDuration(ms: number): string {
  if (ms <= 0) return '0s';
  const totalSec = Math.round(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${s}s`;
}

// ─── REPORT GENERATION ─────────────────────────────────────────────────────

export function buildMarkdownReport(session: DataLayerSession): string {
  const lines: string[] = [];

  // ─── HEADER ─────────────────────────────────────────────────────────────
  const hostname = (() => {
    try {
      return new URL(session.url).hostname;
    } catch {
      return session.url || 'unknown';
    }
  })();

  lines.push(`# TagDragon Session Report — ${hostname}`);
  lines.push('');
  lines.push(`**URL:** ${session.url}`);
  lines.push(`**Date:** ${new Date(session.createdAt).toLocaleString()}`);
  lines.push(
    `**Sources:** ${session.sources.map((s) => `${s} (${session.sourceLabels[s] ?? s})`).join(', ') || '(none)'}`
  );
  lines.push(`**Duration:** ${formatDuration(session.metadata.duration)}`);
  lines.push('');

  // ─── HEALTH SUMMARY ────────────────────────────────────────────────────
  lines.push('## Health Summary');
  lines.push('');
  const meta = session.metadata;
  const issues = meta.validationErrors + meta.consentViolations;
  lines.push(`- ✅ ${meta.totalPushes} pushes captured`);
  if (meta.validationErrors > 0) {
    lines.push(
      `- ❌ ${meta.validationErrors} validation error${meta.validationErrors !== 1 ? 's' : ''}`
    );
  }
  if (meta.consentViolations > 0) {
    lines.push(
      `- 🔴 ${meta.consentViolations} consent violation${meta.consentViolations !== 1 ? 's' : ''}`
    );
  }
  if (meta.ecommerceEvents > 0) {
    lines.push(
      `- 💰 ${meta.ecommerceEvents} e-commerce event${meta.ecommerceEvents !== 1 ? 's' : ''}`
    );
  }
  lines.push(
    `- 🏷️ ${session.sources.length} source${session.sources.length !== 1 ? 's' : ''} detected`
  );
  if (issues === 0) {
    lines.push('');
    lines.push('**No issues found.** ✅');
  }
  lines.push('');

  // ─── ISSUES FOUND ──────────────────────────────────────────────────────
  if (issues > 0) {
    lines.push('## Issues Found');
    lines.push('');

    for (const [pushIdStr, results] of Object.entries(session.validationResults)) {
      const pushId = Number(pushIdStr);
      const push = session.entries.find((e) => e.id === pushId);
      if (!push) continue;
      const errors = results.filter((r) => r.severity === 'error');
      if (errors.length === 0) continue;
      lines.push(`### ❌ Push #${pushId} — ${errors[0].ruleName}`);
      lines.push('');
      lines.push(`**Push #${pushId}** at ${formatTimeOnly(push.timestamp)}`);
      lines.push(`- Event: ${push._eventName ?? '(no event name)'}`);
      for (const err of errors) {
        lines.push(`- ${err.checkMessage}${err.failedKey ? ` (key: \`${err.failedKey}\`)` : ''}`);
      }
      const corr = session.correlations.find((c) => c.pushId === pushId);
      if (corr && corr.correlatedRequests.length > 0) {
        const providers = corr.correlatedRequests
          .map((r) => r.provider)
          .filter((v, i, a) => a.indexOf(v) === i);
        lines.push(
          `- Correlated requests: ${providers.join(', ')} (${corr.correlatedRequests.length})`
        );
      }
      lines.push('');
    }
  }

  // ─── PUSH TIMELINE ─────────────────────────────────────────────────────
  lines.push('## Push Timeline');
  lines.push('');
  lines.push('| # | Event | Source | Time | Validation | Consent | E-commerce |');
  lines.push('|---|-------|--------|------|------------|---------|------------|');

  for (const entry of session.entries) {
    const validResults = session.validationResults[entry.id] ?? [];
    const errCount = validResults.filter((r) => r.severity === 'error').length;
    const warnCount = validResults.filter((r) => r.severity === 'warning').length;
    let validCol = '—';
    if (errCount > 0) validCol = `❌ ${errCount} error${errCount !== 1 ? 's' : ''}`;
    else if (warnCount > 0) validCol = `⚠️ ${warnCount} warning${warnCount !== 1 ? 's' : ''}`;
    else if (validResults.length > 0) validCol = '✅';

    // Consent column: compute from snapshot at push time (pure function,
    // reuses ANALYTICS_REQUIRED_EVENTS / ADS_REQUIRED_EVENTS from consent-matcher).
    let consentCol = '—';
    const snap = findSnapshotAt(session.consentTimeline, entry.timestamp);
    if (snap?.data?.googleConsentMode && entry._eventName) {
      const gcm = snap.data.googleConsentMode;
      if (ANALYTICS_REQUIRED_EVENTS.has(entry._eventName) && gcm.analytics_storage === 'denied') {
        consentCol = '🔴 violation';
      } else if (ADS_REQUIRED_EVENTS.has(entry._eventName) && gcm.ad_storage === 'denied') {
        consentCol = '🔴 violation';
      } else if (gcm.analytics_storage === 'denied' || gcm.ad_storage === 'denied') {
        consentCol = '🟡 partial';
      } else if (gcm.analytics_storage === 'granted' && gcm.ad_storage === 'granted') {
        consentCol = '🟢 granted';
      }
    }

    const ec = entry._ecommerceType ?? null;
    let ecCol = '—';
    if (ec === 'purchase') ecCol = '💰 purchase';
    else if (ec) ecCol = `💰 ${ec}`;

    lines.push(
      `| ${entry.id} | ${entry._eventName ?? '(no event)'} | ${entry.source} | ${formatTimeOnly(entry.timestamp)} | ${validCol} | ${consentCol} | ${ecCol} |`
    );
  }

  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('*Generated by TagDragon. E-commerce PII fields auto-redacted for privacy.*');

  return lines.join('\n');
}

/** Find the latest captured snapshot at or before the given timestamp. */
function findSnapshotAt(
  snapshots: readonly ConsentSnapshot[],
  timestamp: string
): ConsentSnapshot | null {
  let latest: ConsentSnapshot | null = null;
  for (const snap of snapshots) {
    if (snap.timestamp <= timestamp && snap.status === 'captured') {
      if (!latest || snap.timestamp > latest.timestamp) {
        latest = snap;
      }
    }
  }
  return latest;
}

export { formatTimeOnly, formatDuration };
