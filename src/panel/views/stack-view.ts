// ─── STACK VIEW (Fáze 4) ──────────────────────────────────────────────────────
// ViewMode that renders the MarTech stack audit (provider tree with confidence
// levels) plus an export menu (Markdown / Mermaid / JSON → clipboard).

import type { ViewMode } from './view-mode';
import type { StackData, StackNode } from '@/types/view-mode';
import type { ParsedRequest } from '@/types/request';
import { buildStack } from './stack-builder';
import { exportMarkdown, exportMermaid, exportJson } from './stack-export';
import { DOM } from '../utils/dom';
import * as state from '../state';
import { getExportHostname } from '../controllers/network-controller';
import { getScriptNodes } from './script-node-store';
import { copyToClipboard, showCopyFeedback } from '../utils/clipboard';

// ─── CONSTANTS ────────────────────────────────────────────────────────────────

/** Container element ID — appended to #list-pane on activation. */
const CONTAINER_ID = 'stack-view';

// ─── VIEW IMPLEMENTATION ──────────────────────────────────────────────────────

/**
 * StackView renders the MarTech stack as a tree of providers grouped by who
 * loaded whom, with a confidence dot per node and an export dropdown in the
 * header. The hierarchy comes from Script Tree data when available; otherwise
 * the view runs in degraded (flat) mode.
 */
export class StackView implements ViewMode {
  readonly id = 'stack' as const;
  readonly label = 'Stack';

  private container: HTMLElement | null = null;
  /** Set to true once `render()` has produced DOM for the current activation. */
  private rendered = false;
  /** Stored scroll position to restore on re-render. */
  private savedScrollTop = 0;
  /** Set of provider names whose subtree is collapsed. */
  private collapsedNodes = new Set<string>();

  // ─── LIFECYCLE ──────────────────────────────────────────────────────────

  activate(): void {
    const parent = DOM.list?.parentElement;
    if (!parent) return;

    // Hide the stream-view list + empty state while stack view is mounted
    if (DOM.list) DOM.list.style.display = 'none';
    if (DOM.empty) DOM.empty.style.display = 'none';

    // Create container (idempotent — re-use if already exists from prior activation)
    this.container = document.getElementById(CONTAINER_ID);
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.id = CONTAINER_ID;
      this.container.className = 'stack-view';
      parent.appendChild(this.container);
    } else {
      this.container.style.display = '';
    }

    this.render();

    // Single document-level click handler closes any open export menu.
    // Registered on activate / removed on deactivate to avoid leaks when the
    // view is mounted and unmounted multiple times.
    document.addEventListener('click', this.closeOpenMenus);

    // BUG-8: start the script tracker only while Stack View is visible.
    // The tracker polls Performance Resource Timing every 2s — without this
    // lazy lifecycle, the polling runs from DevTools load and wastes CPU
    // even when the user never opens Stack View.
    window.startScriptTracking?.();
  }

  deactivate(): void {
    // Restore stream-view list display (empty string clears inline override)
    if (DOM.list) DOM.list.style.display = '';
    // Restore empty state visibility — mirrors PinnedView.deactivate() so the
    // empty-state message reappears when switching back to Stream with zero requests.
    if (DOM.empty) DOM.empty.style.display = '';
    if (this.container) this.container.style.display = 'none';
    document.removeEventListener('click', this.closeOpenMenus);
    this.rendered = false;

    // BUG-8: stop the script tracker so polling halts while the view is hidden.
    window.stopScriptTracking?.();
  }

  /**
   * Document-level click handler that closes any open `.stack-export-menu`.
   * Bound as an arrow-property so the reference is stable across
   * activate()/deactivate() add/remove cycles.
   */
  private closeOpenMenus = (_e: MouseEvent): void => {
    if (!this.container) return;
    const menus = this.container.querySelectorAll('.stack-export-menu.visible');
    menus.forEach((m) => m.classList.remove('visible'));
  };

  // ─── VIEW MODE HOOKS ────────────────────────────────────────────────────

  onRequestAdded(_request: ParsedRequest): void {
    // Full re-render — a new request might introduce a brand-new provider,
    // changing both the provider set and request counts.
    if (this.rendered && this.container) {
      this.render();
    }
  }

  onClear(): void {
    if (this.container) this.render();
  }

  onFilterChange(): void {
    // Stack is a provider-level audit (independent of request filter).
    // Re-render on filter change so counts and confidence stay in sync.
    if (this.rendered) this.render();
  }

  // ─── RENDERING ──────────────────────────────────────────────────────────

  /** Full render — clears container, rebuilds header + tree. */
  private render(): void {
    if (!this.container) return;

    // Preserve scroll position across re-renders
    this.savedScrollTop = this.container.scrollTop;

    const requests = state.getAllRequests();
    const scriptNodes = getScriptNodes();
    const hostname = getExportHostname();
    const stack = buildStack(requests, hostname, scriptNodes);

    // Clear
    this.container.innerHTML = '';

    // Header (title + count + export dropdown)
    this.container.appendChild(this.buildHeader(stack));

    // Body (tree or empty state)
    if (stack.root.length === 0) {
      this.container.appendChild(this.buildEmptyState());
    } else {
      const tree = document.createElement('div');
      tree.className = 'stack-tree';
      for (const root of stack.root) {
        tree.appendChild(this.buildNodeRow(root, 0));
      }
      this.container.appendChild(tree);
    }

    // Legend
    this.container.appendChild(this.buildLegend());

    // Restore scroll
    this.container.scrollTop = this.savedScrollTop;
    this.rendered = true;
  }

  // ─── HEADER ─────────────────────────────────────────────────────────────

  /**
   * Build the header: title + count on the left, export dropdown on the right.
   * Export dropdown uses a click-outside handler to auto-close.
   */
  private buildHeader(stack: StackData): HTMLElement {
    const header = document.createElement('div');
    header.className = 'stack-header';

    const title = document.createElement('span');
    title.className = 'stack-title';
    title.textContent = `MarTech Stack — ${stack.hostname}`;
    header.appendChild(title);

    const count = document.createElement('span');
    count.className = 'stack-count';
    count.textContent = `${stack.totalProviders} tool${stack.totalProviders === 1 ? '' : 's'} · ${stack.totalRequests} request${stack.totalRequests === 1 ? '' : 's'}`;
    header.appendChild(count);

    // Expand all / Collapse all buttons
    const actions = document.createElement('div');
    actions.className = 'stack-actions';

    const expandBtn = document.createElement('button');
    expandBtn.className = 'stack-expand-all';
    expandBtn.type = 'button';
    expandBtn.textContent = 'Expand all';
    expandBtn.title = 'Expand all nodes';
    expandBtn.addEventListener('click', () => {
      this.collapsedNodes.clear();
      this.render();
    });
    actions.appendChild(expandBtn);

    const collapseBtn = document.createElement('button');
    collapseBtn.className = 'stack-collapse-all';
    collapseBtn.type = 'button';
    collapseBtn.textContent = 'Collapse all';
    collapseBtn.title = 'Collapse all nodes';
    collapseBtn.addEventListener('click', () => {
      // Collapse all nodes that have children
      this.collectCollapsibleProviders(stack.root).forEach((p) => this.collapsedNodes.add(p));
      this.render();
    });
    actions.appendChild(collapseBtn);

    header.appendChild(actions);

    header.appendChild(this.buildExportMenu());

    return header;
  }

  /**
   * Build the "Export ▼" button + dropdown menu. Clicking an option copies the
   * corresponding export format to the clipboard and gives visual feedback.
   */
  private buildExportMenu(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'stack-export-wrap';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'stack-export-btn';
    btn.textContent = 'Export ▼';
    btn.setAttribute('aria-label', 'Export stack');
    wrap.appendChild(btn);

    const menu = document.createElement('div');
    menu.className = 'stack-export-menu';
    menu.setAttribute('role', 'menu');
    wrap.appendChild(menu);

    const options: { label: string; format: 'markdown' | 'mermaid' | 'json' }[] = [
      { label: '📄 Markdown', format: 'markdown' },
      { label: '📊 Mermaid diagram', format: 'mermaid' },
      { label: '📦 JSON (MSB compatible)', format: 'json' },
    ];

    for (const opt of options) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'stack-export-option';
      item.textContent = opt.label;
      item.setAttribute('role', 'menuitem');
      item.addEventListener('click', () => {
        this.handleExport(opt.format, btn);
        menu.classList.remove('visible');
      });
      menu.appendChild(item);
    }

    // Toggle menu visibility on button click — outside-click closing is
    // handled by the document-level closeOpenMenus listener registered in
    // the constructor. No per-menu listener is needed, avoiding a leak when
    // menus are re-created on every render.
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      menu.classList.toggle('visible');
    });

    return wrap;
  }

  /**
   * Generate the requested export format, copy to clipboard, give visual
   * feedback. Re-builds the stack from current state to ensure freshness.
   */
  private async handleExport(
    format: 'markdown' | 'mermaid' | 'json',
    btn: HTMLElement
  ): Promise<void> {
    const requests = state.getAllRequests();
    const scriptNodes = getScriptNodes();
    const hostname = getExportHostname();
    const stack = buildStack(requests, hostname, scriptNodes);

    let text: string;
    switch (format) {
      case 'markdown':
        text = exportMarkdown(stack);
        break;
      case 'mermaid':
        text = exportMermaid(stack);
        break;
      case 'json':
        text = exportJson(stack);
        break;
    }

    const success = await copyToClipboard(text);
    showCopyFeedback(btn, success);
  }

  // ─── TREE NODE ──────────────────────────────────────────────────────────

  /**
   * Build a single tree row for a StackNode at the given depth.
   * Children are nested with 16px indentation per depth level.
   */
  private buildNodeRow(node: StackNode, depth: number): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'stack-node-wrap';

    const row = document.createElement('div');
    row.className = 'stack-node';
    row.style.paddingLeft = `${8 + depth * 16}px`;

    // Chevron for collapsible nodes (has children)
    if (node.children.length > 0) {
      const chev = document.createElement('span');
      chev.className = 'stack-chevron';
      if (this.collapsedNodes.has(node.provider)) chev.classList.add('collapsed');
      chev.innerHTML =
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
      chev.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.collapsedNodes.has(node.provider)) {
          this.collapsedNodes.delete(node.provider);
        } else {
          this.collapsedNodes.add(node.provider);
        }
        this.render();
      });
      row.appendChild(chev);
    } else {
      // Spacer for alignment
      const spacer = document.createElement('span');
      spacer.className = 'stack-chevron spacer';
      row.appendChild(spacer);
    }

    // Provider dot (uses provider color)
    const dot = document.createElement('span');
    dot.className = 'stack-dot';
    dot.style.background = node.color;
    row.appendChild(dot);

    // Provider name (bold)
    const provider = document.createElement('span');
    provider.className = 'stack-provider';
    provider.textContent = node.provider;
    row.appendChild(provider);

    // Category (parentheses)
    const category = document.createElement('span');
    category.className = 'stack-category';
    category.textContent = `(${node.category})`;
    row.appendChild(category);

    // Confidence indicator (● ◐ ○)
    const confidence = document.createElement('span');
    confidence.className = `stack-confidence-${node.confidence}`;
    confidence.textContent = confidenceGlyph(node.confidence);
    confidence.title = `${node.confidence} confidence`;
    row.appendChild(confidence);

    // Request count (right-aligned via flex margin-left:auto)
    const reqCount = document.createElement('span');
    reqCount.className = 'stack-req-count';
    reqCount.textContent = `${node.requestCount} req`;
    row.appendChild(reqCount);

    // Tooltip with full URL if available
    if (node.url) {
      row.title = node.url;
    }

    wrap.appendChild(row);

    // Render children unless this node is collapsed
    if (!this.collapsedNodes.has(node.provider)) {
      for (const child of node.children) {
        wrap.appendChild(this.buildNodeRow(child, depth + 1));
      }
    }

    return wrap;
  }

  /**
   * Collect provider names of all nodes that have children (recursively).
   * Used by "Collapse all" to collapse every branch.
   */
  private collectCollapsibleProviders(nodes: StackNode[]): string[] {
    const providers: string[] = [];
    for (const node of nodes) {
      if (node.children.length > 0) {
        providers.push(node.provider);
        providers.push(...this.collectCollapsibleProviders(node.children));
      }
    }
    return providers;
  }

  // ─── EMPTY / LEGEND ─────────────────────────────────────────────────────

  private buildEmptyState(): HTMLElement {
    const empty = document.createElement('div');
    empty.className = 'stack-empty';
    empty.textContent = 'No providers detected yet — open a page with tracking to build the stack';
    return empty;
  }

  private buildLegend(): HTMLElement {
    const legend = document.createElement('div');
    legend.className = 'stack-legend';
    const items: { glyph: string; cls: 'high' | 'medium' | 'low'; label: string }[] = [
      { glyph: '●', cls: 'high', label: 'high confidence' },
      { glyph: '◐', cls: 'medium', label: 'medium' },
      { glyph: '○', cls: 'low', label: 'low' },
    ];
    for (const item of items) {
      const span = document.createElement('span');
      span.className = `stack-confidence-${item.cls}`;
      span.textContent = `${item.glyph} ${item.label}`;
      legend.appendChild(span);
    }
    return legend;
  }
}

// ─── HELPERS ──────────────────────────────────────────────────────────────────

function confidenceGlyph(confidence: StackNode['confidence']): string {
  switch (confidence) {
    case 'high':
      return '●';
    case 'medium':
      return '◐';
    case 'low':
      return '○';
  }
}

// ─── INIT ─────────────────────────────────────────────────────────────────────

/**
 * Initialize the stack view.
 * Self-managing on activate/deactivate — no external setup needed.
 * Exists for symmetry with other views and to give the orchestrator a hook.
 */
export function initStackView(): void {
  // Reserved for future hooks (e.g. persisting export preferences).
}
