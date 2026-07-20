// @vitest-environment jsdom

import { describe, it, expect } from 'vitest';
import { buildStack } from '@/panel/views/stack-builder';
import type { ParsedRequest } from '@/types/request';
import type { ScriptNode } from '@/devtools/script-tracker';

// ─── HELPERS ──────────────────────────────────────────────────────────────────

function makeRequest(overrides: Partial<ParsedRequest> = {}): ParsedRequest {
  return {
    id: overrides.id ?? Math.floor(Math.random() * 1_000_000),
    provider: 'GA4',
    color: '#e37400',
    url: overrides.url ?? 'https://www.google-analytics.com/g/collect?v=2',
    method: 'GET',
    status: 200,
    timestamp: new Date().toISOString(),
    duration: 100,
    size: 500,
    allParams: {},
    decoded: {},
    postBody: null,
    ...overrides,
  };
}

function makeNode(overrides: Partial<ScriptNode> = {}): ScriptNode {
  return {
    id: overrides.id ?? String(Math.random()),
    url: overrides.url ?? 'https://example.com/script.js',
    hostname: overrides.hostname ?? 'example.com',
    initiatorUrl: overrides.initiatorUrl ?? null,
    initiatorType: overrides.initiatorType ?? 'script',
    provider: overrides.provider ?? null,
    providerColor: overrides.providerColor ?? null,
    timestamp: overrides.timestamp ?? 0,
    loadDuration: overrides.loadDuration ?? 10,
    ...overrides,
  };
}

// ─── TESTS ────────────────────────────────────────────────────────────────────

describe('stack-builder.buildStack', () => {
  describe('basic shape', () => {
    it('returns empty stack with no requests', () => {
      const stack = buildStack([], 'example.com');
      expect(stack.hostname).toBe('example.com');
      expect(stack.totalProviders).toBe(0);
      expect(stack.totalRequests).toBe(0);
      expect(stack.root).toEqual([]);
      // capturedAt is an ISO string
      expect(typeof stack.capturedAt).toBe('string');
      expect(() => new Date(stack.capturedAt)).not.toThrow();
    });

    it('returns hostname + ISO capturedAt', () => {
      const stack = buildStack([], 'foo.bar.com');
      expect(stack.hostname).toBe('foo.bar.com');
      expect(stack.capturedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });
  });

  describe('deduplication', () => {
    it('collapses multiple requests of the same provider into one node', () => {
      const requests = [
        makeRequest({ provider: 'GA4', url: 'https://www.google-analytics.com/g/collect?1' }),
        makeRequest({ provider: 'GA4', url: 'https://www.google-analytics.com/g/collect?2' }),
        makeRequest({ provider: 'GA4', url: 'https://www.google-analytics.com/g/collect?3' }),
      ];
      const stack = buildStack(requests, 'example.com');
      expect(stack.totalProviders).toBe(1);
      expect(stack.totalRequests).toBe(3);
      expect(stack.root).toHaveLength(1);
      expect(stack.root[0].provider).toBe('GA4');
      expect(stack.root[0].requestCount).toBe(3);
    });

    it('creates separate nodes per different provider', () => {
      const requests = [
        makeRequest({ provider: 'GA4', url: 'https://www.google-analytics.com/g/collect?1' }),
        makeRequest({
          provider: 'Meta Pixel',
          url: 'https://www.facebook.com/tr?id=1',
        }),
        makeRequest({ provider: 'Hotjar', url: 'https://static.hotjar.com/c.js' }),
      ];
      const stack = buildStack(requests, 'example.com');
      expect(stack.totalProviders).toBe(3);
      expect(stack.root).toHaveLength(3);
      const names = stack.root.map((n) => n.provider).sort();
      expect(names).toEqual(['GA4', 'Hotjar', 'Meta Pixel']);
    });
  });

  describe('node fields', () => {
    it('uses first request url and color for the node', () => {
      const requests = [
        makeRequest({
          provider: 'GA4',
          color: '#FF0000',
          url: 'https://www.google-analytics.com/g/collect?first',
        }),
        makeRequest({
          provider: 'GA4',
          color: '#00FF00',
          url: 'https://www.google-analytics.com/g/collect?second',
        }),
      ];
      const stack = buildStack(requests, 'example.com');
      const node = stack.root[0];
      expect(node.url).toBe('https://www.google-analytics.com/g/collect?first');
      expect(node.color).toBe('#FF0000');
    });

    it('looks up category from provider groups', () => {
      const requests = [makeRequest({ provider: 'GA4' })];
      const stack = buildStack(requests, 'example.com');
      expect(stack.root[0].category).toBe('Analytics');
    });

    it('falls back to "Unknown" for providers without a group', () => {
      const requests = [makeRequest({ provider: 'SomeUnknownProvider' })];
      const stack = buildStack(requests, 'example.com');
      expect(stack.root[0].category).toBe('Unknown');
    });
  });

  describe('confidence rules', () => {
    it('returns "high" when count >= 5', () => {
      const requests = Array.from({ length: 5 }, (_, i) =>
        makeRequest({
          provider: 'GA4',
          url: `https://www.google-analytics.com/g/collect?n=${i}`,
        })
      );
      const stack = buildStack(requests, 'example.com');
      expect(stack.root[0].confidence).toBe('high');
    });

    it('returns "medium" when count is 1-4', () => {
      const requests = [makeRequest({ provider: 'GA4' })];
      expect(buildStack(requests, 'example.com').root[0].confidence).toBe('medium');
      for (let n = 2; n <= 4; n++) {
        const reqs = Array.from({ length: n }, (_, i) =>
          makeRequest({
            provider: 'GA4',
            url: `https://www.google-analytics.com/g/collect?n=${i}`,
          })
        );
        expect(buildStack(reqs, 'example.com').root[0].confidence).toBe('medium');
      }
    });

    it('returns "high" when script is initiated by a TMS provider', () => {
      // Hotjar script is initiated by GTM (which is a TMS)
      const requests = [makeRequest({ provider: 'Hotjar', url: 'https://static.hotjar.com/c.js' })];
      const scriptNodes = [
        makeNode({
          provider: 'Hotjar',
          url: 'https://static.hotjar.com/c.js',
          initiatorUrl: 'https://www.googletagmanager.com/gtm.js',
        }),
      ];
      const stack = buildStack(requests, 'example.com', scriptNodes);
      expect(stack.root[0].confidence).toBe('high');
    });

    it('does NOT boost confidence when initiator is non-TMS', () => {
      const requests = [makeRequest({ provider: 'Hotjar', url: 'https://static.hotjar.com/c.js' })];
      const scriptNodes = [
        makeNode({
          provider: 'Hotjar',
          url: 'https://static.hotjar.com/c.js',
          // initiator URL that won't match any known provider
          initiatorUrl: 'https://this-domain-definitely-does-not-exist-xyz.com/init.js',
        }),
      ];
      const stack = buildStack(requests, 'example.com', scriptNodes);
      // 1 request + non-TMS initiator → medium
      expect(stack.root[0].confidence).toBe('medium');
    });

    it('count-based "high" wins over script-based lookup', () => {
      // 5+ requests always high, even if no script nodes
      const requests = Array.from({ length: 6 }, (_, i) =>
        makeRequest({
          provider: 'GA4',
          url: `https://www.google-analytics.com/g/collect?n=${i}`,
        })
      );
      const stack = buildStack(requests, 'example.com');
      expect(stack.root[0].confidence).toBe('high');
    });
  });

  describe('hierarchy from script nodes', () => {
    it('uses script nodes to build parent/child relationships', () => {
      // Use real provider-matching URLs so matchProvider() resolves correctly
      const requests = [
        makeRequest({ provider: 'GTM', url: 'https://www.googletagmanager.com/gtm.js' }),
        makeRequest({ provider: 'GA4', url: 'https://www.google-analytics.com/g/collect' }),
      ];
      const scriptNodes = [
        makeNode({
          provider: 'GTM',
          url: 'https://www.googletagmanager.com/gtm.js',
          initiatorUrl: null,
        }),
        makeNode({
          provider: 'GA4',
          url: 'https://www.google-analytics.com/g/collect',
          initiatorUrl: 'https://www.googletagmanager.com/gtm.js',
        }),
      ];
      const stack = buildStack(requests, 'example.com', scriptNodes);
      // GTM should be root, GA4 should be its child
      expect(stack.root).toHaveLength(1);
      expect(stack.root[0].provider).toBe('GTM');
      expect(stack.root[0].children).toHaveLength(1);
      expect(stack.root[0].children[0].provider).toBe('GA4');
    });

    it('flattens orphans when no script data is available', () => {
      const requests = [
        makeRequest({ provider: 'GTM' }),
        makeRequest({ provider: 'GA4' }),
        makeRequest({ provider: 'Hotjar' }),
      ];
      const stack = buildStack(requests, 'example.com');
      // Without script data, all are roots
      expect(stack.root).toHaveLength(3);
      expect(stack.root.every((n) => n.children.length === 0)).toBe(true);
      expect(stack.root.every((n) => n.parent === null)).toBe(true);
    });

    it('keeps a node as root if its parent is missing from requests', () => {
      const requests = [makeRequest({ provider: 'GA4' })];
      const scriptNodes = [
        makeNode({
          provider: 'GA4',
          url: 'https://www.google-analytics.com/g/collect',
          initiatorUrl: 'https://www.googletagmanager.com/gtm.js',
        }),
      ];
      const stack = buildStack(requests, 'example.com', scriptNodes);
      // Parent (GTM) not in requests → GA4 falls back to root
      expect(stack.root).toHaveLength(1);
      expect(stack.root[0].provider).toBe('GA4');
    });

    it('preserves multi-level hierarchy (root → child → grandchild)', () => {
      const requests = [
        makeRequest({ provider: 'GTM', url: 'https://www.googletagmanager.com/gtm.js' }),
        makeRequest({ provider: 'GA4', url: 'https://www.google-analytics.com/g/collect' }),
        makeRequest({ provider: 'Hotjar', url: 'https://static.hotjar.com/c.js' }),
      ];
      const scriptNodes = [
        makeNode({
          provider: 'GTM',
          url: 'https://www.googletagmanager.com/gtm.js',
          initiatorUrl: null,
        }),
        makeNode({
          provider: 'GA4',
          url: 'https://www.google-analytics.com/g/collect',
          initiatorUrl: 'https://www.googletagmanager.com/gtm.js',
        }),
        makeNode({
          provider: 'Hotjar',
          url: 'https://static.hotjar.com/c.js',
          initiatorUrl: 'https://www.google-analytics.com/g/collect',
        }),
      ];
      const stack = buildStack(requests, 'example.com', scriptNodes);
      expect(stack.root).toHaveLength(1);
      const root = stack.root[0];
      expect(root.provider).toBe('GTM');
      expect(root.children).toHaveLength(1);
      expect(root.children[0].provider).toBe('GA4');
      expect(root.children[0].children).toHaveLength(1);
      expect(root.children[0].children[0].provider).toBe('Hotjar');
    });
  });

  describe('edge cases', () => {
    it('handles mixed request list with and without script data', () => {
      // GTM has script data, Hotjar doesn't
      const requests = [
        makeRequest({ provider: 'GTM', url: 'https://www.googletagmanager.com/gtm.js' }),
        makeRequest({ provider: 'Hotjar', url: 'https://static.hotjar.com/c.js' }),
      ];
      const scriptNodes = [
        makeNode({
          provider: 'GTM',
          url: 'https://www.googletagmanager.com/gtm.js',
          initiatorUrl: null,
        }),
      ];
      const stack = buildStack(requests, 'example.com', scriptNodes);
      // Both should be roots (Hotjar has no script node → no parent)
      expect(stack.root).toHaveLength(2);
    });

    it('uses first URL when same provider has multiple requests', () => {
      const requests = [
        makeRequest({
          provider: 'GA4',
          url: 'https://www.google-analytics.com/g/collect?first',
        }),
        makeRequest({
          provider: 'GA4',
          url: 'https://www.google-analytics.com/g/collect?second',
        }),
      ];
      const stack = buildStack(requests, 'example.com');
      expect(stack.root[0].url).toBe('https://www.google-analytics.com/g/collect?first');
    });

    it('children counts aggregate correctly', () => {
      // GTM loads GA4 (5 requests) + Hotjar (2 requests)
      const requests = [
        makeRequest({ provider: 'GTM', url: 'https://www.googletagmanager.com/gtm.js' }),
        ...Array.from({ length: 5 }, (_, i) =>
          makeRequest({
            provider: 'GA4',
            url: `https://www.google-analytics.com/g/collect?n=${i}`,
          })
        ),
        ...Array.from({ length: 2 }, (_, i) =>
          makeRequest({
            provider: 'Hotjar',
            url: `https://static.hotjar.com/c${i}.js`,
          })
        ),
      ];
      const scriptNodes = [
        makeNode({
          provider: 'GTM',
          url: 'https://www.googletagmanager.com/gtm.js',
          initiatorUrl: null,
        }),
        makeNode({
          provider: 'GA4',
          url: 'https://www.google-analytics.com/g/collect',
          initiatorUrl: 'https://www.googletagmanager.com/gtm.js',
        }),
        makeNode({
          provider: 'Hotjar',
          url: 'https://static.hotjar.com/c0.js',
          initiatorUrl: 'https://www.googletagmanager.com/gtm.js',
        }),
      ];
      const stack = buildStack(requests, 'example.com', scriptNodes);
      const gtm = stack.root[0];
      expect(gtm.provider).toBe('GTM');
      expect(gtm.children).toHaveLength(2);
      const ga4 = gtm.children.find((c) => c.provider === 'GA4')!;
      const hotjar = gtm.children.find((c) => c.provider === 'Hotjar')!;
      expect(ga4.requestCount).toBe(5);
      expect(hotjar.requestCount).toBe(2);
    });
  });
});
