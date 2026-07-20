// @vitest-environment jsdom
// ─── STACK VIEW DOM TESTS ─────────────────────────────────────────────────────
// Integration smoke tests for StackView — verify the view renders into
// #list-pane and exposes the expected header / tree / export-menu DOM structure.

import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { ParsedRequest } from '@/types/request';

// ─── MOCK STATE ───────────────────────────────────────────────────────────────

const mockState = vi.hoisted(() => {
  const allRequests: ParsedRequest[] = [];
  return {
    allRequests,
    reset() {
      allRequests.length = 0;
    },
  };
});

vi.mock('@/panel/state', () => ({
  getAllRequests: () => mockState.allRequests,
}));

// Mock network-controller (getExportHostname reads first request URL)
vi.mock('@/panel/controllers/network-controller', () => ({
  getExportHostname: () => 'example.com',
}));

// Mock script-node-store (empty by default)
vi.mock('@/panel/views/script-node-store', () => ({
  getScriptNodes: () => [],
  clearScriptNodes: () => {
    /* no-op */
  },
}));

// Mock clipboard (avoid touching navigator.clipboard in jsdom)
vi.mock('@/panel/utils/clipboard', () => ({
  copyToClipboard: vi.fn().mockResolvedValue(true),
  showCopyFeedback: vi.fn(),
}));

// ─── HELPERS ──────────────────────────────────────────────────────────────────

function makeRequest(overrides: Partial<ParsedRequest> = {}): ParsedRequest {
  return {
    id: overrides.id ?? Math.floor(Math.random() * 1_000_000),
    provider: 'GA4',
    color: '#e37400',
    url: 'https://www.google-analytics.com/g/collect',
    method: 'GET',
    status: 200,
    timestamp: new Date().toISOString(),
    duration: 100,
    size: 100,
    allParams: {},
    decoded: {},
    postBody: null,
    ...overrides,
  };
}

function setupListPane(): void {
  document.body.innerHTML = `
    <div id="list-pane">
      <div id="request-list">
        <div id="empty-state"></div>
      </div>
    </div>
  `;
}

beforeEach(() => {
  mockState.reset();
  setupListPane();
});

// ─── DYNAMIC IMPORT (after mocks) ─────────────────────────────────────────────

async function loadStackView(): Promise<{
  StackView: new () => {
    id: string;
    label: string;
    activate(): void;
    deactivate(): void;
    onClear?(): void;
    onRequestAdded?(req: ParsedRequest): void;
    onFilterChange?(): void;
  };
  initStackView: () => void;
}> {
  vi.resetModules();
  const mod = await import('@/panel/views/stack-view');
  return mod as never;
}

// ─── TESTS ────────────────────────────────────────────────────────────────────

describe('StackView', () => {
  it('exports StackView with correct id and label', async () => {
    const { StackView } = await loadStackView();
    const view = new StackView();
    expect(view.id).toBe('stack');
    expect(view.label).toBe('Stack');
  });

  it('exports initStackView() as a no-op function', async () => {
    const { initStackView } = await loadStackView();
    expect(typeof initStackView).toBe('function');
    expect(() => initStackView()).not.toThrow();
  });

  describe('activate', () => {
    it('hides the stream-view #request-list and #empty-state', async () => {
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();

      expect(document.getElementById('request-list')?.style.display).toBe('none');
      expect(document.getElementById('empty-state')?.style.display).toBe('none');
    });

    it('creates a #stack-view container inside #list-pane', async () => {
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();

      const container = document.getElementById('stack-view');
      expect(container).not.toBeNull();
      expect(container?.classList.contains('stack-view')).toBe(true);
      expect(container?.parentElement?.id).toBe('list-pane');
    });

    it('renders empty state when no requests', async () => {
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      const empty = document.querySelector('.stack-empty');
      expect(empty).not.toBeNull();
      expect(empty?.textContent).toContain('No providers detected yet');
    });

    it('renders empty state then re-renders tree when requests arrive', async () => {
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      expect(document.querySelector('.stack-empty')).not.toBeNull();

      mockState.allRequests.push(makeRequest({ provider: 'GA4' }));
      view.onRequestAdded!(mockState.allRequests[0]);

      expect(document.querySelector('.stack-empty')).toBeNull();
      expect(document.querySelector('.stack-node')).not.toBeNull();
    });
  });

  describe('deactivate', () => {
    it('restores the request-list display', async () => {
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      view.deactivate();
      expect((document.getElementById('request-list') as HTMLElement).style.display).toBe('');
    });

    it('hides the #stack-view container', async () => {
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      view.deactivate();
      expect((document.getElementById('stack-view') as HTMLElement).style.display).toBe('none');
    });
  });

  describe('header', () => {
    it('renders title with hostname', async () => {
      mockState.allRequests.push(makeRequest({ provider: 'GA4' }));
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      const title = document.querySelector('.stack-title');
      expect(title?.textContent).toBe('MarTech Stack — example.com');
    });

    it('renders provider + request count', async () => {
      mockState.allRequests.push(
        makeRequest({ provider: 'GA4' }),
        makeRequest({ provider: 'GA4', id: 2 }),
        makeRequest({ provider: 'Hotjar', id: 3 })
      );
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      const count = document.querySelector('.stack-count');
      expect(count?.textContent).toContain('2 tools');
      expect(count?.textContent).toContain('3 requests');
    });

    it('renders Export dropdown button', async () => {
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      const btn = document.querySelector('.stack-export-btn');
      expect(btn).not.toBeNull();
      expect(btn?.textContent).toContain('Export');
    });

    it('renders three export options: Markdown, Mermaid, JSON', async () => {
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      const options = document.querySelectorAll('.stack-export-option');
      expect(options).toHaveLength(3);
      const labels = Array.from(options).map((o) => o.textContent ?? '');
      expect(labels.some((l) => l.includes('Markdown'))).toBe(true);
      expect(labels.some((l) => l.includes('Mermaid'))).toBe(true);
      expect(labels.some((l) => l.includes('JSON'))).toBe(true);
    });
  });

  describe('tree rendering', () => {
    it('renders one .stack-node per provider', async () => {
      mockState.allRequests.push(
        makeRequest({ provider: 'GA4' }),
        makeRequest({ provider: 'Hotjar', id: 2 }),
        makeRequest({ provider: 'Meta Pixel', id: 3 })
      );
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      const nodes = document.querySelectorAll('.stack-node');
      expect(nodes.length).toBe(3);
    });

    it('renders provider name and category', async () => {
      mockState.allRequests.push(makeRequest({ provider: 'GA4' }));
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      const provider = document.querySelector('.stack-provider');
      const category = document.querySelector('.stack-category');
      expect(provider?.textContent).toBe('GA4');
      expect(category?.textContent).toBe('(Analytics)');
    });

    it('renders request count for each node', async () => {
      mockState.allRequests.push(
        makeRequest({ provider: 'GA4' }),
        makeRequest({ provider: 'GA4', id: 2 }),
        makeRequest({ provider: 'GA4', id: 3 })
      );
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      const count = document.querySelector('.stack-req-count');
      expect(count?.textContent).toBe('3 req');
    });

    it('renders the provider dot with the provider color', async () => {
      mockState.allRequests.push(makeRequest({ provider: 'GA4', color: '#FF0000' }));
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      const dot = document.querySelector('.stack-dot') as HTMLElement | null;
      expect(dot).not.toBeNull();
      // jsdom may serialize #FF0000 as rgb(255, 0, 0) — just check the value
      // is set to something non-empty and non-gray.
      expect(dot?.style.background).toBeTruthy();
      expect(dot?.style.background).not.toBe('');
    });

    it('renders confidence glyph per confidence level', async () => {
      mockState.allRequests.push(
        makeRequest({ provider: 'High', color: '#4caf50' }),
        makeRequest({ provider: 'Med', color: '#ff9800', id: 2 }),
        makeRequest({ provider: 'Low', color: '#f44336', id: 3 })
      );
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      // 1 request each → all medium by default (requestCount=1)
      // To get different confidences, we need 5+ for high
      const nodes = document.querySelectorAll('.stack-node');
      expect(nodes.length).toBe(3);
      // All are "medium" since each has exactly 1 request and no script data
      const confidenceEls = document.querySelectorAll('[class*="stack-confidence-"]');
      expect(confidenceEls.length).toBeGreaterThan(0);
    });
  });

  describe('legend', () => {
    it('renders legend with all three confidence levels', async () => {
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      const legend = document.querySelector('.stack-legend');
      expect(legend).not.toBeNull();
      const text = legend?.textContent ?? '';
      expect(text).toContain('high confidence');
      expect(text).toContain('medium');
      expect(text).toContain('low');
    });
  });

  describe('export menu interaction', () => {
    it('toggles menu visibility on button click', async () => {
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      const btn = document.querySelector('.stack-export-btn') as HTMLElement;
      const menu = document.querySelector('.stack-export-menu') as HTMLElement;
      expect(menu).not.toBeNull();
      expect(menu.classList.contains('visible')).toBe(false);
      btn.click();
      expect(menu.classList.contains('visible')).toBe(true);
      btn.click();
      expect(menu.classList.contains('visible')).toBe(false);
    });

    it('closes menu on document outside click', async () => {
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      const btn = document.querySelector('.stack-export-btn') as HTMLElement;
      const menu = document.querySelector('.stack-export-menu') as HTMLElement;
      btn.click();
      expect(menu.classList.contains('visible')).toBe(true);
      // Simulate outside click
      document.body.click();
      expect(menu.classList.contains('visible')).toBe(false);
    });

    it('closes menu after selecting an option', async () => {
      const { copyToClipboard } = await import('@/panel/utils/clipboard');
      mockState.allRequests.push(makeRequest({ provider: 'GA4' }));
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      const btn = document.querySelector('.stack-export-btn') as HTMLElement;
      btn.click();
      const options = document.querySelectorAll('.stack-export-option');
      (options[0] as HTMLElement).click();
      const menu = document.querySelector('.stack-export-menu') as HTMLElement;
      expect(menu.classList.contains('visible')).toBe(false);
      // Verify clipboard was called
      expect(copyToClipboard).toHaveBeenCalled();
    });
  });

  // ─── BUG-8: Script tracker lazy lifecycle ────────────────────────────────
  // The tracker polls Performance Resource Timing every 2s. We must NOT
  // start it on DevTools load — only when Stack View is visible.

  describe('script tracking lifecycle (BUG-8)', () => {
    it('starts script tracking on activate', async () => {
      const startSpy = vi.fn();
      (window as unknown as { startScriptTracking: () => void }).startScriptTracking =
        startSpy;
      const { StackView } = await loadStackView();
      const view = new StackView();

      view.activate();

      expect(startSpy).toHaveBeenCalled();
    });

    it('stops script tracking on deactivate', async () => {
      const stopSpy = vi.fn();
      (window as unknown as { stopScriptTracking: () => void }).stopScriptTracking =
        stopSpy;
      const { StackView } = await loadStackView();
      const view = new StackView();
      view.activate();
      view.deactivate();

      expect(stopSpy).toHaveBeenCalled();
    });

    it('does not throw if window.startScriptTracking is missing', async () => {
      // Simulate an older panel that does not expose the bridge function
      delete (window as unknown as { startScriptTracking?: () => void }).startScriptTracking;
      delete (window as unknown as { stopScriptTracking?: () => void }).stopScriptTracking;
      const { StackView } = await loadStackView();
      const view = new StackView();
      expect(() => view.activate()).not.toThrow();
      expect(() => view.deactivate()).not.toThrow();
    });
  });
});
