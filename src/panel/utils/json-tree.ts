// ─── JSON TREE PARSER & RENDERER ────────────────────────────────────────────

import { escapeHtml } from '@/shared/escape';

/**
 * Represents a node in a parsed JSON tree. Container types (object/array)
 * hold their children in `value` as an array of TreeNodes. Leaf types
 * (string/number/boolean/null) hold the raw primitive in `value`.
 */
export interface TreeNode {
  key: string;
  value: unknown | TreeNode[] | null;
  type: 'string' | 'number' | 'boolean' | 'object' | 'array' | 'null';
  depth: number;
}

// ─── PERFORMANCE THRESHOLD ──────────────────────────────────────────────────
const LARGE_TREE_NODE_COUNT = 500;

// ─── TREE PARSING ───────────────────────────────────────────────────────────

/**
 * Classify a raw JS value into its tree node type.
 */
function classify(value: unknown): TreeNode['type'] {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value as TreeNode['type'];
}

/**
 * Build a TreeNode from a raw value, recursing into containers.
 */
function buildNode(key: string, value: unknown, depth: number): TreeNode {
  const type = classify(value);

  if (type === 'object') {
    const children = Object.entries(value as Record<string, unknown>).map(([k, v]) =>
      buildNode(k, v, depth + 1)
    );
    return { key, value: children, type, depth };
  }

  if (type === 'array') {
    const children = (value as unknown[]).map((item, idx) =>
      buildNode(String(idx), item, depth + 1)
    );
    return { key, value: children, type, depth };
  }

  return { key, value, type, depth };
}

/**
 * Parse a JSON string OR JavaScript object into a tree of TreeNodes.
 * Returns null for empty/null/undefined input, or if string parsing fails.
 */
function parseJSONToTree(json: string | object | null | undefined): TreeNode | null {
  if (json === null || json === undefined) return null;

  let data: unknown = json;
  if (typeof json === 'string') {
    const trimmed = json.trim();
    if (!trimmed) return null;
    try {
      data = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }

  if (data === null || data === undefined) return null;

  // For primitive top-level values, wrap them in a synthetic root so callers
  // always get a single TreeNode back.
  const type = classify(data);
  if (type === 'string' || type === 'number' || type === 'boolean' || type === 'null') {
    return { key: 'value', value: data, type, depth: 0 };
  }

  return buildNode('root', data, 0);
}

// ─── TREE RENDERING ─────────────────────────────────────────────────────────

/**
 * Count total descendant nodes (used for performance-based collapse threshold).
 */
function countDescendants(node: TreeNode): number {
  if (node.type !== 'object' && node.type !== 'array') return 0;
  const children = node.value as TreeNode[];
  let count = children.length;
  for (const child of children) count += countDescendants(child);
  return count;
}

/**
 * Apply case-insensitive search highlighting to a text string.
 * Splits text into segments, wrapping matches in `<span class="tree-match">`.
 */
function highlightText(text: string, term: string): string {
  const escaped = escapeHtml(text);
  if (!term) return escaped;

  const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(escapedTerm, 'gi');
  // Split on match boundaries so we can wrap matches while keeping
  // surrounding text already escaped.
  const parts: string[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(escaped)) !== null) {
    if (match.index > lastIndex) parts.push(escaped.slice(lastIndex, match.index));
    parts.push(`<span class="tree-match">${match[0]}</span>`);
    lastIndex = match.index + match[0].length;
    // Guard against zero-length matches
    if (match[0].length === 0) regex.lastIndex++;
  }
  if (lastIndex < escaped.length) parts.push(escaped.slice(lastIndex));
  return parts.join('');
}

/**
 * Render a leaf value (string/number/boolean/null) with appropriate coloring.
 */
function renderLeafValue(node: TreeNode, highlightTerm: string): string {
  switch (node.type) {
    case 'string':
      return `<span class="tree-string">"${highlightText(String(node.value), highlightTerm)}"</span>`;
    case 'number':
      return `<span class="tree-number">${highlightText(String(node.value), highlightTerm)}</span>`;
    case 'boolean':
      return `<span class="tree-bool">${highlightText(String(node.value), highlightTerm)}</span>`;
    case 'null':
      return `<span class="tree-null">null</span>`;
    default:
      return escapeHtml(String(node.value));
  }
}

/**
 * Render a container node (object/array) and its children recursively.
 */
function renderContainer(node: TreeNode, highlightTerm: string): string {
  const children = node.value as TreeNode[];
  const isObject = node.type === 'object';
  const countStr = isObject ? `{${children.length}}` : `[${children.length}]`;

  // Initial expand state: depth 0-2 expanded; depth >= 3 collapsed.
  // For very large trees, collapse everything past depth 1.
  const totalNodes = countDescendants(node);
  const isLarge = totalNodes > LARGE_TREE_NODE_COUNT;
  const expandedByDefault = isLarge ? node.depth < 2 : node.depth < 3;
  const collapsedClass = expandedByDefault ? '' : ' collapsed';

  const keyHtml =
    node.key === 'root'
      ? ''
      : `<span class="tree-key">${highlightTerm ? highlightText(node.key, highlightTerm) : escapeHtml(node.key)}</span>`;
  const separator = node.key === 'root' ? '' : ': ';

  const childrenHtml = children.map((c) => renderNode(c, highlightTerm)).join('');

  return `
    <div class="tree-node${collapsedClass}" data-depth="${node.depth}">
      <span class="tree-toggle" tabindex="0" role="button" aria-expanded="${expandedByDefault}">▼</span>
      ${keyHtml}${separator}<span class="tree-count">${countStr}</span>
      <div class="tree-children">${childrenHtml}</div>
    </div>
  `;
}

/**
 * Render any node (leaf or container) recursively.
 */
function renderNode(node: TreeNode, highlightTerm: string): string {
  if (node.type === 'object' || node.type === 'array') {
    return renderContainer(node, highlightTerm);
  }

  const collapsedClass = ''; // leaves are never collapsed
  const keyHtml = `<span class="tree-key">${highlightTerm ? highlightText(node.key, highlightTerm) : escapeHtml(node.key)}</span>`;

  return `
    <div class="tree-node leaf${collapsedClass}" data-depth="${node.depth}">
      <span class="tree-toggle-spacer"></span>
      ${keyHtml}: ${renderLeafValue(node, highlightTerm)}
    </div>
  `;
}

/**
 * Render a TreeNode as an interactive HTML element.
 *
 * The returned container has class `query-tree` and contains nested
 * `tree-node` elements. Containers expose `collapsed` toggling via CSS —
 * click handlers should toggle that class on the `.tree-node` element
 * (the `▼` arrow rotates -90deg via the `.collapsed > .tree-toggle` rule).
 */
export function renderTree(node: TreeNode, highlightTerm?: string): HTMLElement {
  const term = (highlightTerm ?? '').trim();
  const container = document.createElement('div');
  container.className = 'query-tree';
  container.innerHTML = renderNode(node, term);

  // Wire up toggle clicks (delegation on the container).
  container.addEventListener('click', (e: Event) => {
    const target = e.target as HTMLElement;
    if (!target.classList.contains('tree-toggle')) return;
    const nodeEl = target.closest('.tree-node');
    if (!nodeEl) return;
    const willCollapse = !nodeEl.classList.contains('collapsed');
    nodeEl.classList.toggle('collapsed', willCollapse);
    target.setAttribute('aria-expanded', String(!willCollapse));
  });

  // Keyboard accessibility — toggle on Enter/Space when toggle is focused.
  container.addEventListener('keydown', (e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (!target.classList.contains('tree-toggle')) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      target.click();
    }
  });

  return container;
}

// ─── QUERY-TAB INTEGRATION HELPER ───────────────────────────────────────────

/**
 * Render query parameters as an interactive JSON tree HTML string.
 *
 * Values that look like JSON strings (objects/arrays) are parsed and rendered
 * as expandable nodes. Values that don't parse (plain strings, numbers)
 * remain as flat leaf nodes.
 *
 * Returns outerHTML of the rendered tree, or an empty-tab message when
 * params is null/empty.
 */
export function renderQueryTreeHTML(params: Record<string, unknown> | null | undefined): string {
  if (!params || !Object.keys(params).length) {
    return '<div class="empty-tab">No parameters.</div>';
  }

  // For each parameter value, attempt to parse it as JSON. If it parses to
  // an object/array, use the parsed structure; otherwise keep the raw value.
  const root: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'string') {
      const trimmed = v.trim();
      if (
        (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
        (trimmed.startsWith('[') && trimmed.endsWith(']'))
      ) {
        try {
          root[k] = JSON.parse(trimmed);
          continue;
        } catch {
          // fall through to raw value
        }
      }
      root[k] = v;
    } else {
      root[k] = v;
    }
  }

  if (!Object.keys(root).length) {
    return '<div class="empty-tab">No parameters.</div>';
  }

  const tree = parseJSONToTree(root);
  if (!tree) {
    return '<div class="empty-tab">No parameters.</div>';
  }

  // Hide the synthetic root's key/count since callers don't need it.
  const el = renderTree(tree);
  return el.outerHTML;
}
