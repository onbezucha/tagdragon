// ─── SESSION IMPORT (Phase 6) ───────────────────────────────────────────────
// Import a DataLayerSession from a JSON file (exported by Phase 1 export).
// Validates schema version and required fields.

import type { DataLayerSession, SessionPushData, SessionCorrelatedRequest } from '@/types/session';
import { SESSION_SCHEMA_VERSION } from '@/shared/constants';

// ─── VALIDATION ────────────────────────────────────────────────────────────

export function validateImportedSession(data: unknown): DataLayerSession | null {
  if (!data || typeof data !== 'object') return null;

  // Normalize via JSON to handle objects with non-enumerable properties (frozen test fixtures).
  let normalized: unknown;
  try {
    normalized = JSON.parse(JSON.stringify(data)) as unknown;
  } catch {
    return null;
  }
  if (!normalized || typeof normalized !== 'object') return null;

  // Accept either full session or wrapped export format (Phase 1 export wraps in { session, entries, ... })
  let sessionData: unknown = normalized;
  const dataObj = normalized as Record<string, unknown>;
  if ('session' in dataObj) {
    const wrapped = dataObj;
    if (wrapped['session'] && typeof wrapped['session'] === 'object') {
      // Merge wrapped format: session meta + top-level arrays (entries, validationResults, etc.)
      sessionData = {
        ...(wrapped['session'] as Record<string, unknown>),
        entries: wrapped['entries'],
        consentTimeline: wrapped['consentTimeline'],
        validationResults: wrapped['validationResults'],
        correlations: wrapped['correlations'],
      };
    }
  }

  const obj = sessionData as Record<string, unknown>;

  // Required fields
  const requiredFields: (keyof DataLayerSession)[] = [
    'schemaVersion',
    'id',
    'createdAt',
    'url',
    'title',
    'entries',
    'sources',
    'sourceLabels',
    'consentTimeline',
    'validationResults',
    'correlations',
    'metadata',
  ];
  for (const field of requiredFields) {
    if (!Object.prototype.hasOwnProperty.call(obj, field)) return null;
  }

  // Ensure tags exists (optional, default empty array for backward compat with wrapped export format)
  if (!('tags' in obj)) {
    (obj as Record<string, unknown>)['tags'] = [];
  }

  // Schema version check
  if (obj['schemaVersion'] !== SESSION_SCHEMA_VERSION) return null;

  // Validate entries array
  if (!Array.isArray(obj['entries'])) return null;

  return obj as unknown as DataLayerSession;
}

// ─── FILE IMPORT ───────────────────────────────────────────────────────────

export async function importSessionFromFile(): Promise<DataLayerSession | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';

    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }

      const reader = new FileReader();
      reader.addEventListener('load', () => {
        try {
          const text = reader.result;
          if (typeof text !== 'string') {
            resolve(null);
            return;
          }
          const parsed = JSON.parse(text) as unknown;
          const session = validateImportedSession(parsed);
          resolve(session);
        } catch {
          resolve(null);
        }
      });
      reader.addEventListener('error', () => resolve(null));
      reader.readAsText(file);
    });

    // Trigger click — programmatic file picker
    input.click();
  });
}

// Re-export for downstream usage
export type { SessionPushData, SessionCorrelatedRequest };
