import type { Provider } from '@/types/provider';
import { getParams } from '../url-parser';
import { parsePostBodyJson } from '../parse-helpers';

export const optimizely: Provider = {
  name: 'Optimizely',
  color: '#0037FF',
  pattern: /\.optimizely\.com\/log\/|logx\.optimizely\.com\/v1\/events/,

  parseParams(url: string, postBody: unknown): Record<string, string | undefined> {
    const p = getParams(url, postBody);
    const result: Record<string, string | undefined> = {
      'User ID': p.userId,
      'Account ID': p.accountId,
      'Project ID': p.projectId,
      'Experiment ID': p.experimentId,
      'Variation ID': p.variationId,
      Event: p.eventName,
      Revenue: p.revenue,
    };

    const body = parsePostBodyJson(postBody);
    const str = (v: unknown) => (v != null ? String(v) : undefined);
    const snapshots = Array.isArray(body.snapshots)
      ? (body.snapshots as Record<string, unknown>[])
      : [];

    if (snapshots.length > 0) {
      const snap = snapshots[0];
      const decisions = snap.decisions as Array<Record<string, unknown>> | undefined;
      const events = snap.events as Array<Record<string, unknown>> | undefined;

      if (decisions?.length) {
        const names = decisions.map((d) => `${d.variationName ?? d.variationId}`).join(', ');
        result['Variations'] = names;
      }

      if (events?.length) {
        const evtNames = events
          .map((e) => String(e.eventName ?? ''))
          .filter(Boolean)
          .join(', ');
        if (evtNames) result['Body Events'] = evtNames;
      }
    }

    // Event API v1 (logx.optimizely.com/v1/events): { account_id, visitors: [{ visitor_id,
    // snapshots: [{ decisions: [...], events: [{ key, entity_id, type, ... }] }] }] }
    const visitors = Array.isArray(body.visitors)
      ? (body.visitors as Record<string, unknown>[])
      : [];
    if (visitors.length > 0) {
      result['Account ID'] = result['Account ID'] ?? str(body.account_id);
      result['Visitor ID'] = str(visitors[0].visitor_id);
      if (visitors.length > 1) result['Visitors'] = String(visitors.length);
      const keys: string[] = [];
      const decisions: string[] = [];
      for (const v of visitors) {
        const snaps = Array.isArray(v.snapshots) ? (v.snapshots as Record<string, unknown>[]) : [];
        for (const snap of snaps) {
          for (const d of (snap.decisions as Record<string, unknown>[] | undefined) ?? []) {
            decisions.push(
              `campaign ${d.campaign_id} / experiment ${d.experiment_id} / variation ${d.variation_id}`
            );
          }
          for (const e of (snap.events as Record<string, unknown>[] | undefined) ?? []) {
            const k = str(e.key) ?? str(e.type) ?? str(e.entity_id);
            if (k) keys.push(k);
          }
        }
      }
      if (decisions.length) result['Decisions'] = decisions.join('\n');
      if (keys.length) {
        result['Events'] = keys.join(', ');
        result._eventName = keys.join(', ');
      }
    }

    result['Client Version'] = str(body.clientVersion) ?? str(body.client_version);
    result['Visitor ID'] = result['Visitor ID'] ?? str(body.visitorId);

    result._eventName = result._eventName ?? p.eventName;

    return result;
  },
} as const;
