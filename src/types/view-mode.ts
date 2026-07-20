// ─── VIEW MODE TYPES ─────────────────────────────────────────────────────────

import type { ParsedRequest } from '@/types/request';

export type ViewModeId = 'stream' | 'grouped' | 'pinned' | 'stack';

export interface ViewModeState {
  activeMode: ViewModeId;
}

// ─── PINNED ITEM (Fáze 1) ────────────────────────────────────────────────────

export interface PinnedItem {
  pinId: string; // unique ID generovaný při pinningu (module-level counter)
  requestId: string; // String(sourceRequest.id) — ParsedRequest.id je number
  request: ParsedRequest; // Deep clone — bezpečná kopie
  pinnedAt: string; // ISO timestamp
  note?: string; // Volitelná uživatelská poznámka
  group?: string; // Volitelné seskupení
}

// ─── STACK NODE (Fáze 4) ─────────────────────────────────────────────────────

export type AttributionConfidence = 'high' | 'medium' | 'low';

export interface StackNode {
  provider: string; // např. "GA4"
  category: string; // např. "Analytics" — z getProviderGroup()
  color: string; // provider color
  confidence: AttributionConfidence;
  requestCount: number; // kolik requestů od tohoto providera
  parent: string | null; // parent provider (kdo ho načetl)
  url: string | null; // representative URL (první request)
  children: StackNode[];
}

export interface StackData {
  hostname: string;
  capturedAt: string; // ISO timestamp
  totalProviders: number;
  totalRequests: number;
  root: StackNode[];
}
