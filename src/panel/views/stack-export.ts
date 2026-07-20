// ─── STACK EXPORT (Fáze 4) ────────────────────────────────────────────────────
// Three export formats for the MarTech stack:
//   - Markdown: documentation-friendly hierarchy
//   - Mermaid:  graph TD diagram, GitHub-compatible
//   - JSON:     MartechStack Builder (MSB) compatible flat node list

import type { StackData, StackNode } from '@/types/view-mode';

// ─── MARKDOWN ─────────────────────────────────────────────────────────────────

/**
 * Render StackData as a Markdown document with indented hierarchy.
 *
 * Format:
 *   # MarTech Stack — <hostname>
 *   Captured: <ISO date>
 *   Providers: N | Requests: N
 *   ## Page
 *   - **Provider** (Category) — N requests ● high
 *     - **Child** (Category) — N requests ◐ medium
 */
export function exportMarkdown(stack: StackData): string {
  const lines: string[] = [];
  lines.push(`# MarTech Stack — ${stack.hostname}`);
  lines.push('');
  lines.push(`Captured: ${formatTimestamp(stack.capturedAt)}`);
  lines.push(`Providers: ${stack.totalProviders} | Requests: ${stack.totalRequests}`);
  lines.push('');
  lines.push('## Page');
  for (const node of stack.root) {
    appendMarkdownNode(lines, node, 0);
  }
  return lines.join('\n');
}

function appendMarkdownNode(lines: string[], node: StackNode, depth: number): void {
  const indent = '  '.repeat(depth);
  const requestWord = node.requestCount === 1 ? 'request' : 'requests';
  const confidenceDot = confidenceMarker(node.confidence);
  lines.push(
    `${indent}- **${node.provider}** (${node.category}) — ${node.requestCount} ${requestWord} ${confidenceDot}`
  );
  for (const child of node.children) {
    appendMarkdownNode(lines, child, depth + 1);
  }
}

function confidenceMarker(confidence: StackNode['confidence']): string {
  switch (confidence) {
    case 'high':
      return '● high';
    case 'medium':
      return '◐ medium';
    case 'low':
      return '○ low';
  }
}

// ─── MERMAID ──────────────────────────────────────────────────────────────────

/**
 * Render StackData as a Mermaid `graph TD` diagram.
 *
 * Produces:
 *   - A synthetic PAGE node that connects to all roots
 *   - One node per provider with sanitized IDs
 *   - Edges from PAGE → root, root → child, etc.
 *   - classDef + class lines for confidence colors
 */
export function exportMermaid(stack: StackData): string {
  const lines: string[] = [];
  lines.push('graph TD');
  lines.push('    PAGE[Page]');

  // Collect every node (flat) so we can emit one declaration line each
  const allNodes: StackNode[] = [];
  for (const root of stack.root) {
    collectNodes(root, allNodes);
  }

  // Sort to keep deterministic output (helps tests + diff-friendliness)
  allNodes.sort((a, b) => a.provider.localeCompare(b.provider));

  // Track which confidence levels are actually used → emit classDef only once each
  const usedConfidences = new Set<StackNode['confidence']>();

  // Emit node declarations: ID[Provider Name]
  for (const node of allNodes) {
    const id = mermaidId(node.provider);
    lines.push(`    ${id}[${escapeBrackets(node.provider)}]`);
    usedConfidences.add(node.confidence);
  }

  lines.push('');

  // Emit edges: PAGE → root, parent → child
  for (const root of stack.root) {
    const rootId = mermaidId(root.provider);
    lines.push(`    PAGE --> ${rootId}`);
    appendMermaidEdges(lines, root);
  }

  lines.push('');

  // Emit classDef + class statements
  if (usedConfidences.has('high')) {
    lines.push('    classDef high fill:#4caf50');
  }
  if (usedConfidences.has('medium')) {
    lines.push('    classDef medium fill:#ff9800');
  }
  if (usedConfidences.has('low')) {
    lines.push('    classDef low fill:#f44336');
  }

  // Group nodes by confidence for compact `class` lines
  const byConfidence: Record<StackNode['confidence'], string[]> = {
    high: [],
    medium: [],
    low: [],
  };
  for (const node of allNodes) {
    byConfidence[node.confidence].push(mermaidId(node.provider));
  }
  if (byConfidence.high.length > 0) {
    lines.push(`    class ${byConfidence.high.join(',')} high`);
  }
  if (byConfidence.medium.length > 0) {
    lines.push(`    class ${byConfidence.medium.join(',')} medium`);
  }
  if (byConfidence.low.length > 0) {
    lines.push(`    class ${byConfidence.low.join(',')} low`);
  }

  return lines.join('\n');
}

function appendMermaidEdges(lines: string[], node: StackNode): void {
  const parentId = mermaidId(node.provider);
  for (const child of node.children) {
    const childId = mermaidId(child.provider);
    lines.push(`    ${parentId} --> ${childId}`);
    appendMermaidEdges(lines, child);
  }
}

function collectNodes(node: StackNode, out: StackNode[]): void {
  out.push(node);
  for (const child of node.children) {
    collectNodes(child, out);
  }
}

/**
 * Convert a provider name into a valid Mermaid node ID.
 * Replaces any non-alphanumeric character with an underscore.
 */
function mermaidId(provider: string): string {
  return provider.replace(/[^a-zA-Z0-9]/g, '_');
}

/**
 * Escape Mermaid label brackets. Provider names with `[` or `]` would break
 * the diagram syntax otherwise.
 */
function escapeBrackets(label: string): string {
  return label.replace(/[[\]]/g, '');
}

// ─── JSON ─────────────────────────────────────────────────────────────────────

interface JsonNode {
  provider: string;
  category: string;
  confidence: StackNode['confidence'];
  requestCount: number;
  children: string[];
}

interface JsonExport {
  version: string;
  source: string;
  hostname: string;
  capturedAt: string;
  stats: { providers: number; requests: number };
  nodes: JsonNode[];
}

/**
 * Render StackData as a JSON document compatible with the MartechStack Builder
 * format: a flat list of nodes where children are an array of provider-name
 * strings (not nested objects).
 */
export function exportJson(stack: StackData): string {
  const allNodes: StackNode[] = [];
  for (const root of stack.root) {
    collectNodes(root, allNodes);
  }

  const nodes: JsonNode[] = allNodes.map((n) => ({
    provider: n.provider,
    category: n.category,
    confidence: n.confidence,
    requestCount: n.requestCount,
    children: n.children.map((c) => c.provider),
  }));

  const payload: JsonExport = {
    version: '1.0',
    source: 'TagDragon',
    hostname: stack.hostname,
    capturedAt: stack.capturedAt,
    stats: { providers: stack.totalProviders, requests: stack.totalRequests },
    nodes,
  };

  return JSON.stringify(payload, null, 2);
}

// ─── TIMESTAMP FORMATTING ─────────────────────────────────────────────────────

/**
 * Format an ISO timestamp as a human-readable string in UTC.
 * Example: "2025-01-15 14:32 UTC"
 */
function formatTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    const pad = (n: number): string => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(
      d.getUTCHours()
    )}:${pad(d.getUTCMinutes())} UTC`;
  } catch {
    return iso;
  }
}
