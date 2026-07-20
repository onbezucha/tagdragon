// ─── STACK BUILDER (Fáze 4) ───────────────────────────────────────────────────
// Builds a StackData tree from network requests (+ optional Script Tree data).
// Deduplicates at the provider level: one node per tool, not per request.

import type { ParsedRequest } from '@/types/request';
import type { StackNode, StackData, AttributionConfidence } from '@/types/view-mode';
import type { ScriptNode } from '@/devtools/script-tracker';
import { getProviderGroup } from '@/shared/provider-groups';
import { matchProvider } from '@/providers/index';

// ─── TMS PROVIDERS (heuristic root detection) ──────────────────────────────────
// Without Script Tree data, these providers are automatic roots — they sit at
// the top of the stack and other tools are inferred to be loaded by them when
// no other initiator data is available.
const TMS_PROVIDERS = new Set([
  'GTM',
  'Tealium',
  'Segment',
  'Ensighten',
  'Piwik PRO TM',
  'Tealium EventStream',
]);

// ─── PUBLIC API ───────────────────────────────────────────────────────────────

/**
 * Build a StackData tree from captured network requests.
 *
 * Deduplicates requests into one StackNode per provider, then groups them into
 * a hierarchy based on Script Tree data (preferred) or TMS heuristics
 * (fallback). Confidence is derived from request count and initiator data.
 */
export function buildStack(
  requests: ParsedRequest[],
  hostname: string,
  scriptNodes?: ScriptNode[]
): StackData {
  // 1. Group requests per provider
  const providerGroups = new Map<string, ParsedRequest[]>();
  for (const req of requests) {
    const existing = providerGroups.get(req.provider);
    if (existing) {
      existing.push(req);
    } else {
      providerGroups.set(req.provider, [req]);
    }
  }

  // 2. Build a StackNode per provider
  const nodeMap = new Map<string, StackNode>();
  for (const [provider, reqs] of providerGroups) {
    nodeMap.set(provider, {
      provider,
      category: getProviderGroup(provider)?.label ?? 'Unknown',
      color: reqs[0].color,
      confidence: computeConfidence(reqs.length, scriptNodes, provider),
      requestCount: reqs.length,
      parent: findParent(provider, scriptNodes),
      url: reqs[0].url,
      children: [],
    });
  }

  // 3. Build hierarchy — attach children to parents, collect roots
  const roots: StackNode[] = [];
  for (const node of nodeMap.values()) {
    if (node.parent && nodeMap.has(node.parent)) {
      nodeMap.get(node.parent)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return {
    hostname,
    capturedAt: new Date().toISOString(),
    totalProviders: nodeMap.size,
    totalRequests: requests.length,
    root: roots,
  };
}

// ─── HELPERS ──────────────────────────────────────────────────────────────────

/**
 * Compute attribution confidence for a provider.
 *
 * Rules (from spec):
 *   - High:  5+ requests OR direct child of a TMS
 *   - Medium: 1–4 requests
 *   - Low:    0 requests (shouldn't happen but defensively handled)
 */
function computeConfidence(
  count: number,
  scriptNodes: ScriptNode[] | undefined,
  provider: string
): AttributionConfidence {
  if (count >= 5) return 'high';

  // Script-tree based boost: if the script is initiated by a TMS, treat as high
  if (scriptNodes) {
    const node = scriptNodes.find((n) => n.provider === provider);
    if (node?.initiatorUrl) {
      const parentProvider = matchProvider(node.initiatorUrl);
      if (parentProvider && TMS_PROVIDERS.has(parentProvider.name)) {
        return 'high';
      }
    }
  }

  if (count >= 1) return 'medium';
  return 'low';
}

/**
 * Find the parent provider for a given provider, using Script Tree data only.
 * Returns null when no parent can be determined (→ falls back to being a root).
 */
function findParent(provider: string, scriptNodes: ScriptNode[] | undefined): string | null {
  if (!scriptNodes) return null;
  const node = scriptNodes.find((n) => n.provider === provider);
  if (!node?.initiatorUrl) return null;
  const parentProvider = matchProvider(node.initiatorUrl);
  return parentProvider?.name ?? null;
}
