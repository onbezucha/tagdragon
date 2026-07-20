// @vitest-environment jsdom

import { describe, it, expect } from 'vitest';
import { exportMarkdown, exportMermaid, exportJson } from '@/panel/views/stack-export';
import type { StackData, StackNode } from '@/types/view-mode';

// ─── HELPERS ──────────────────────────────────────────────────────────────────

function makeNode(overrides: Partial<StackNode> = {}): StackNode {
  return {
    provider: overrides.provider ?? 'GA4',
    category: overrides.category ?? 'Analytics',
    color: overrides.color ?? '#e37400',
    confidence: overrides.confidence ?? 'high',
    requestCount: overrides.requestCount ?? 1,
    parent: overrides.parent ?? null,
    url: overrides.url ?? 'https://example.com/x',
    children: overrides.children ?? [],
    ...overrides,
  };
}

function makeStack(overrides: Partial<StackData> = {}): StackData {
  return {
    hostname: overrides.hostname ?? 'example.com',
    capturedAt: overrides.capturedAt ?? '2025-01-15T14:32:00.000Z',
    totalProviders: overrides.totalProviders ?? 1,
    totalRequests: overrides.totalRequests ?? 1,
    root: overrides.root ?? [makeNode()],
    ...overrides,
  };
}

// ─── MARKDOWN ─────────────────────────────────────────────────────────────────

describe('stack-export.exportMarkdown', () => {
  it('renders header with title, date, and stats', () => {
    const stack = makeStack({
      hostname: 'www.example.com',
      capturedAt: '2025-01-15T14:32:00.000Z',
      totalProviders: 12,
      totalRequests: 247,
    });
    const md = exportMarkdown(stack);
    expect(md).toContain('# MarTech Stack — www.example.com');
    expect(md).toContain('Captured: 2025-01-15 14:32 UTC');
    expect(md).toContain('Providers: 12 | Requests: 247');
  });

  it('renders ## Page section header', () => {
    const md = exportMarkdown(makeStack());
    expect(md).toContain('## Page');
  });

  it('renders root nodes with bold provider names and category', () => {
    const stack = makeStack({
      root: [makeNode({ provider: 'GTM', category: 'Tag Manager', requestCount: 1 })],
    });
    const md = exportMarkdown(stack);
    expect(md).toContain('- **GTM** (Tag Manager) — 1 request ● high');
  });

  it('renders children with 2-space indentation', () => {
    const stack = makeStack({
      root: [
        makeNode({
          provider: 'GTM',
          category: 'Tag Manager',
          requestCount: 1,
          children: [makeNode({ provider: 'GA4', category: 'Analytics', requestCount: 89 })],
        }),
      ],
    });
    const md = exportMarkdown(stack);
    const lines = md.split('\n');
    const gtmLine = lines.find((l) => l.includes('**GTM**'))!;
    const ga4Line = lines.find((l) => l.includes('**GA4**'))!;
    expect(gtmLine.startsWith('- ')).toBe(true);
    expect(ga4Line.startsWith('  - ')).toBe(true);
  });

  it('renders grandchild with 4-space indentation', () => {
    const stack = makeStack({
      root: [
        makeNode({
          provider: 'GTM',
          category: 'Tag Manager',
          requestCount: 1,
          children: [
            makeNode({
              provider: 'GA4',
              category: 'Analytics',
              requestCount: 89,
              children: [makeNode({ provider: 'Nested', category: 'Other', requestCount: 3 })],
            }),
          ],
        }),
      ],
    });
    const md = exportMarkdown(stack);
    expect(md).toContain('    - **Nested**');
  });

  it('uses singular "request" for count === 1, plural otherwise', () => {
    const stack = makeStack({
      root: [
        makeNode({ provider: 'GTM', requestCount: 1 }),
        makeNode({ provider: 'GA4', requestCount: 89 }),
      ],
    });
    const md = exportMarkdown(stack);
    expect(md).toContain('— 1 request');
    expect(md).toContain('— 89 requests');
  });

  it('emits correct confidence marker per level', () => {
    const stack = makeStack({
      root: [
        makeNode({ provider: 'High', confidence: 'high', requestCount: 10 }),
        makeNode({ provider: 'Med', confidence: 'medium', requestCount: 3 }),
        makeNode({ provider: 'Low', confidence: 'low', requestCount: 1 }),
      ],
    });
    const md = exportMarkdown(stack);
    expect(md).toContain('● high');
    expect(md).toContain('◐ medium');
    expect(md).toContain('○ low');
  });

  it('handles empty root', () => {
    const stack = makeStack({ root: [], totalProviders: 0, totalRequests: 0 });
    const md = exportMarkdown(stack);
    expect(md).toContain('## Page');
    expect(md).toContain('Providers: 0 | Requests: 0');
  });
});

// ─── MERMAID ──────────────────────────────────────────────────────────────────

describe('stack-export.exportMermaid', () => {
  it('starts with "graph TD"', () => {
    const md = exportMermaid(makeStack());
    expect(md.split('\n')[0]).toBe('graph TD');
  });

  it('emits synthetic PAGE node', () => {
    const md = exportMermaid(makeStack());
    expect(md).toContain('PAGE[Page]');
  });

  it('emits node declarations for each provider', () => {
    const stack = makeStack({
      root: [makeNode({ provider: 'GTM' }), makeNode({ provider: 'GA4' })],
    });
    const md = exportMermaid(stack);
    expect(md).toContain('GTM[GTM]');
    expect(md).toContain('GA4[GA4]');
  });

  it('sanitizes special characters in node IDs', () => {
    const stack = makeStack({
      root: [makeNode({ provider: 'Meta Pixel' })],
    });
    const md = exportMermaid(stack);
    // Provider with space → underscore in ID
    expect(md).toMatch(/Meta_Pixel\[Meta Pixel\]/);
    // PAGE → Meta_Pixel edge
    expect(md).toContain('PAGE --> Meta_Pixel');
  });

  it('emits edges from PAGE to all roots', () => {
    const stack = makeStack({
      root: [makeNode({ provider: 'GTM' }), makeNode({ provider: 'Hotjar' })],
    });
    const md = exportMermaid(stack);
    expect(md).toContain('PAGE --> GTM');
    expect(md).toContain('PAGE --> Hotjar');
  });

  it('emits parent → child edges for nested nodes', () => {
    const stack = makeStack({
      root: [
        makeNode({
          provider: 'GTM',
          children: [makeNode({ provider: 'GA4' })],
        }),
      ],
    });
    const md = exportMermaid(stack);
    expect(md).toContain('PAGE --> GTM');
    expect(md).toContain('GTM --> GA4');
  });

  it('emits classDef for each confidence level present', () => {
    const stack = makeStack({
      root: [
        makeNode({ provider: 'High1', confidence: 'high' }),
        makeNode({ provider: 'Med1', confidence: 'medium' }),
        makeNode({ provider: 'Low1', confidence: 'low' }),
      ],
    });
    const md = exportMermaid(stack);
    expect(md).toContain('classDef high fill:#4caf50');
    expect(md).toContain('classDef medium fill:#ff9800');
    expect(md).toContain('classDef low fill:#f44336');
  });

  it('emits class statement per node group', () => {
    const stack = makeStack({
      root: [
        makeNode({ provider: 'GA4', confidence: 'high' }),
        makeNode({ provider: 'Meta Pixel', confidence: 'high' }),
        makeNode({ provider: 'Hotjar', confidence: 'low' }),
      ],
    });
    const md = exportMermaid(stack);
    expect(md).toMatch(/class GA4,Meta_Pixel high/);
    expect(md).toMatch(/class Hotjar low/);
  });

  it('escapes brackets in provider names', () => {
    const stack = makeStack({
      root: [makeNode({ provider: 'X [Bracket]' })],
    });
    const md = exportMermaid(stack);
    // Brackets are stripped from labels
    expect(md).toContain('X Bracket]'); // closing bracket preserved (opening stripped)
    expect(md).not.toContain('X [Bracket][X [Bracket]]');
  });

  it('handles empty root with just PAGE node', () => {
    const md = exportMermaid(makeStack({ root: [] }));
    expect(md).toContain('PAGE[Page]');
    // No classDef needed since no nodes
    expect(md).not.toContain('classDef high');
  });

  it('does not emit classDef for unused confidence levels', () => {
    const stack = makeStack({
      root: [makeNode({ provider: 'GA4', confidence: 'high' })],
    });
    const md = exportMermaid(stack);
    expect(md).toContain('classDef high fill:#4caf50');
    expect(md).not.toContain('classDef medium');
    expect(md).not.toContain('classDef low');
  });
});

// ─── JSON ─────────────────────────────────────────────────────────────────────

describe('stack-export.exportJson', () => {
  it('produces valid JSON', () => {
    const md = exportJson(makeStack());
    expect(() => JSON.parse(md)).not.toThrow();
  });

  it('includes version, source, hostname, capturedAt', () => {
    const stack = makeStack({
      hostname: 'foo.com',
      capturedAt: '2025-01-15T14:32:00.000Z',
    });
    const json = JSON.parse(exportJson(stack));
    expect(json.version).toBe('1.0');
    expect(json.source).toBe('TagDragon');
    expect(json.hostname).toBe('foo.com');
    expect(json.capturedAt).toBe('2025-01-15T14:32:00.000Z');
  });

  it('includes stats object with provider and request counts', () => {
    const stack = makeStack({ totalProviders: 12, totalRequests: 247 });
    const json = JSON.parse(exportJson(stack));
    expect(json.stats).toEqual({ providers: 12, requests: 247 });
  });

  it('renders nodes as a FLAT list (not nested)', () => {
    const stack = makeStack({
      root: [
        makeNode({
          provider: 'GTM',
          children: [makeNode({ provider: 'GA4' }), makeNode({ provider: 'Meta Pixel' })],
        }),
      ],
    });
    const json = JSON.parse(exportJson(stack));
    expect(json.nodes).toHaveLength(3); // GTM + GA4 + Meta Pixel
    // Nodes are flat — no `children` array of objects
    expect(json.nodes.every((n: { children: unknown[] }) => Array.isArray(n.children))).toBe(true);
    // Each node's children is an array of provider-name strings
    const gtm = json.nodes.find((n: { provider: string }) => n.provider === 'GTM');
    expect(gtm.children).toEqual(['GA4', 'Meta Pixel']);
    const ga4 = json.nodes.find((n: { provider: string }) => n.provider === 'GA4');
    expect(ga4.children).toEqual([]);
  });

  it('preserves provider, category, confidence, requestCount on each node', () => {
    const stack = makeStack({
      root: [
        makeNode({
          provider: 'GA4',
          category: 'Analytics',
          confidence: 'high',
          requestCount: 89,
        }),
      ],
    });
    const json = JSON.parse(exportJson(stack));
    expect(json.nodes[0]).toEqual({
      provider: 'GA4',
      category: 'Analytics',
      confidence: 'high',
      requestCount: 89,
      children: [],
    });
  });

  it('handles empty root with empty nodes array', () => {
    const stack = makeStack({ root: [] });
    const json = JSON.parse(exportJson(stack));
    expect(json.nodes).toEqual([]);
  });

  it('handles deeply nested trees — still flat output', () => {
    const stack = makeStack({
      root: [
        makeNode({
          provider: 'L1',
          children: [
            makeNode({
              provider: 'L2',
              children: [
                makeNode({
                  provider: 'L3',
                  children: [makeNode({ provider: 'L4' })],
                }),
              ],
            }),
          ],
        }),
      ],
    });
    const json = JSON.parse(exportJson(stack));
    expect(json.nodes).toHaveLength(4); // All 4 levels in flat list
    const l3 = json.nodes.find((n: { provider: string }) => n.provider === 'L3');
    expect(l3.children).toEqual(['L4']);
  });
});
