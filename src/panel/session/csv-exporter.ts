// ─── CSV EXPORTER ──────────────────────────────────────────────────────────
// Exports e-commerce items from a DataLayerSession as a 2D array (rows of cells).
// Caller is responsible for passing to downloadCsv() for file saving.

import type { DataLayerSession } from '@/types/session';

export function buildCsvFromSession(session: DataLayerSession): string[][] {
  const rows: string[][] = [];

  // Header
  rows.push([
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

  // Iterate pushes, extract items[] from each e-commerce push
  for (const entry of session.entries) {
    const data = entry.data as Record<string, unknown>;
    const ec = data['ecommerce'] as Record<string, unknown> | undefined;
    if (!ec) continue;

    const items = ec['items'];
    if (!Array.isArray(items)) continue;

    const currency = (ec['currency'] as string) ?? '';
    // Transaction ID extraction (GA4 + UA legacy)
    let transactionId = '';
    const purchase = ec['purchase'] as Record<string, unknown> | undefined;
    if (purchase) {
      const af = purchase['actionField'] as Record<string, unknown> | undefined;
      if (af?.['id']) transactionId = String(af['id']);
    }
    if (!transactionId) {
      transactionId = (ec['transaction_id'] as string) ?? (ec['transactionId'] as string) ?? '';
    }

    for (const raw of items) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      const id = String(item['item_id'] ?? item['id'] ?? item['sku'] ?? '');
      const name = String(item['item_name'] ?? item['name'] ?? '');
      const category = String(item['item_category'] ?? item['category'] ?? '');
      const variant = String(item['item_variant'] ?? item['variant'] ?? '');
      const quantity = String(item['quantity'] ?? '1');
      const price = String(item['price'] ?? '');

      rows.push([
        session.id,
        session.title,
        entry._eventName ?? '',
        entry.timestamp,
        id,
        name,
        category,
        variant,
        quantity,
        price,
        currency,
        transactionId,
      ]);
    }
  }

  return rows;
}
