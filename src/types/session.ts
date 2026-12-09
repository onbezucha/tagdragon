// ─── SESSION TYPES (Phase 7) ────────────────────────────────────────────────
// DataLayer session snapshot — the serializable contract shared by
// session-serializer (producer) and store/import/export/report (consumers).
//
// NOTE: created 2026-09-23 during stabilization baseline sanitization
// (docs/specs/stabilization-audit/). Shape derived from actual usage in
// session-serializer.ts / session-store.ts / report-builder.ts /
// session-compare.ts — not speculative.

import type { ConsentSnapshot } from '@/panel/state/consent-timeline';
import type { DataLayerPush, DataLayerSource, ValidationResult } from './datalayer';

// ─── SERIALIZED PUSH ───────────────────────────────────────────────────────

/** Minimal serialized shape of a DataLayer push (nav markers included). */
export interface SessionPushData {
  id: number;
  /** DataLayerSource — nav markers serialize with the 'navigation' sentinel. */
  source: DataLayerSource | 'navigation';
  sourceLabel: string;
  pushIndex: number;
  timestamp: string; // ISO
  data: Record<string, unknown>;
  _ecommerceType: DataLayerPush['_ecommerceType'] | null;
  _eventName?: string;
}

// ─── METADATA / CORRELATION ────────────────────────────────────────────────

export interface SessionMetadata {
  totalPushes: number;
  totalNavMarkers: number;
  ecommerceEvents: number;
  consentViolations: number;
  validationErrors: number;
  /** First-push → last-push duration in ms (0 when fewer than 2 pushes). */
  duration: number;
}

export interface SessionCorrelatedRequest {
  id: number;
  provider: string;
  url: string;
  timestamp: string; // ISO
  _eventName?: string;
}

export interface SessionPushCorrelation {
  pushId: number;
  correlatedRequests: SessionCorrelatedRequest[];
}

// ─── SESSION ───────────────────────────────────────────────────────────────

/**
 * Full DataLayer session snapshot. schemaVersion must match
 * SESSION_SCHEMA_VERSION (src/shared/constants.ts) — both store and import
 * reject mismatches.
 */
export interface DataLayerSession {
  schemaVersion: number;
  id: string; // crypto.randomUUID()
  createdAt: string; // ISO
  url: string;
  title: string;
  entries: SessionPushData[];
  sources: DataLayerSource[];
  sourceLabels: Record<string, string>;
  consentTimeline: ConsentSnapshot[];
  /** Keyed by push id. Absent keys = no validation results for that push. */
  validationResults: Record<number, ValidationResult[]>;
  correlations: SessionPushCorrelation[];
  metadata: SessionMetadata;
  tags: string[];
  notes?: string;
}

export type { DataLayerSource };
