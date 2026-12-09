// ─── CSV EXPORTER TESTS (F12, stabilization audit) ──────────────────────────
// buildCsvFromSession returns raw string cells (2D array) — RFC-4180 quoting
// is downloadCsv's responsibility (src/panel/utils/export.ts). These tests
// document the extraction logic and that boundary.

import { describe, it, expect } from 'vitest';
import { buildCsvFromSession } from '@/panel/session/csv-exporter';
import type { DataLayerSession, SessionPushData } from '@/types/session';

function makeEntry(overrides: Partial<SessionPushData> = {}): SessionPushData {
  return {
    id: 1,
    source: 'gtm',
    sourceLabel: 'GTM',
    pushIndex: 0,
    timestamp: '2025-07-28T14:32:01.000Z',
    data: {},
    _ecommerceType: null,
    _eventName: undefined,
    ...overrides,
  };
}

function makeSession(overrides: Partial<DataLayerSession> = {}): DataLayerSession {
  return {
    schemaVersion: 1,
    id: 's1',
    createdAt: '2025-07-28T14:32:00.000Z',
    url: 'https://shop.example.com',
    title: 'shop.example.com — 2025-07-28',
    sources: ['gtm'],
    sourceLabels: { gtm: 'GTM' },
    entries: [],
    consentTimeline: [],
    validationResults: {},
    correlations: [],
    tags: [],
    metadata: {
      totalPushes: 0,
      totalNavMarkers: 0,
      ecommerceEvents: 0,
      consentViolations: 0,
      validationErrors: 0,
      duration: 0,
    },
    ...overrides,
  };
}

describe('buildCsvFromSession — header', () => {
  it('produces a 12-column header row', () => {
    const rows = buildCsvFromSession(makeSession());

    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual([
      'session_id',
      'session_title',
      'event',
      'timestamp',
      'item_id',
      'item_name',
      'item_category',
      'item_variant',
      'quantity',
      'price',
      'currency',
      'transaction_id',
    ]);
  });
});

describe('buildCsvFromSession — item extraction', () => {
  it('extracts GA4 items with all fields', () => {
    const session = makeSession({
      entries: [
        makeEntry({
          id: 10,
          _eventName: 'purchase',
          _ecommerceType: 'purchase',
          data: {
            ecommerce: {
              currency: 'CZK',
              transaction_id: 'T-100',
              items: [
                {
                  item_id: 'SKU-1',
                  item_name: 'Mug',
                  item_category: 'Kitchen',
                  item_variant: 'White',
                  quantity: 2,
                  price: 199.9,
                },
              ],
            },
          },
        }),
      ],
    });

    const rows = buildCsvFromSession(session);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual([
      's1',
      'shop.example.com — 2025-07-28',
      'purchase',
      '2025-07-28T14:32:01.000Z',
      'SKU-1',
      'Mug',
      'Kitchen',
      'White',
      '2',
      '199.9',
      'CZK',
      'T-100',
    ]);
  });

  it('falls back to UA-style item keys (id/name/category/variant)', () => {
    const session = makeSession({
      entries: [
        makeEntry({
          data: {
            ecommerce: {
              items: [{ id: 'X1', name: 'Socks', category: 'Clothes', variant: 'Red' }],
            },
          },
        }),
      ],
    });

    const rows = buildCsvFromSession(session);
    expect(rows[1]).toContain('X1');
    expect(rows[1]).toContain('Socks');
    expect(rows[1]).toContain('Clothes');
    expect(rows[1]).toContain('Red');
  });

  it('defaults quantity to 1 when missing and skips item_variant when missing', () => {
    const session = makeSession({
      entries: [
        makeEntry({
          data: { ecommerce: { items: [{ item_id: 'Q1' }] } },
        }),
      ],
    });

    const rows = buildCsvFromSession(session);
    expect(rows[1][6]).toBe(''); // item_category missing
    expect(rows[1][7]).toBe(''); // item_variant missing
    expect(rows[1][8]).toBe('1'); // quantity default
  });

  it('uses purchase.actionField.id as transaction_id when ec.transaction_id is absent', () => {
    const session = makeSession({
      entries: [
        makeEntry({
          data: {
            ecommerce: {
              purchase: { actionField: { id: 'UA-ORDER-9' } },
              items: [{ item_id: 'Y1' }],
            },
          },
        }),
      ],
    });

    const rows = buildCsvFromSession(session);
    expect(rows[1][11]).toBe('UA-ORDER-9');
  });
});

describe('buildCsvFromSession — filtering and edge cases', () => {
  it('skips non-ecommerce entries and nav markers', () => {
    const session = makeSession({
      entries: [
        makeEntry({ id: 1, _eventName: 'page_view', data: { page_title: 'Home' } }),
        makeEntry({ id: 2, source: 'navigation', sourceLabel: 'Navigation', data: {} }),
      ],
    });

    expect(buildCsvFromSession(session)).toHaveLength(1);
  });

  it('produces one row per item across multiple pushes', () => {
    const session = makeSession({
      entries: [
        makeEntry({
          id: 1,
          data: { ecommerce: { items: [{ item_id: 'A' }, { item_id: 'B' }] } },
        }),
        makeEntry({
          id: 2,
          data: { ecommerce: { items: [{ item_id: 'C' }] } },
        }),
      ],
    });

    const rows = buildCsvFromSession(session);
    expect(rows).toHaveLength(4); // header + 3 items
    expect(rows[1][4]).toBe('A');
    expect(rows[2][4]).toBe('B');
    expect(rows[3][4]).toBe('C');
  });

  it('skips pushes whose ecommerce.items is not an array', () => {
    const session = makeSession({
      entries: [makeEntry({ id: 1, data: { ecommerce: { items: 'nope' } } })],
    });

    expect(buildCsvFromSession(session)).toHaveLength(1);
  });

  it('skips non-object items inside items[] without crashing', () => {
    const session = makeSession({
      entries: [
        makeEntry({
          id: 1,
          data: { ecommerce: { items: ['bad', null, { item_id: 'OK1' }] } },
        }),
      ],
    });

    const rows = buildCsvFromSession(session);
    expect(rows).toHaveLength(2);
    expect(rows[1][4]).toBe('OK1');
  });

  it('returns cells raw — quoting is downloadCsv\u2019s job (documented boundary)', () => {
    const session = makeSession({
      entries: [
        makeEntry({
          id: 1,
          data: {
            ecommerce: {
              items: [{ item_name: 'Cable, 2m "premium"' }],
            },
          },
        }),
      ],
    });

    const rows = buildCsvFromSession(session);
    // Raw value with comma and quotes is preserved for the download layer to quote
    expect(rows[1][5]).toBe('Cable, 2m "premium"');
  });
});
