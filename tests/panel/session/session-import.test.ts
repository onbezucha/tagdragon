import { describe, it, expect } from 'vitest';
import { validateImportedSession } from '@/panel/session/session-import';
import { SESSION_SCHEMA_VERSION } from '@/shared/constants';

describe('validateImportedSession', () => {
  it('returns null for non-object', () => {
    expect(validateImportedSession(null)).toBeNull();
    expect(validateImportedSession('string')).toBeNull();
    expect(validateImportedSession(42)).toBeNull();
  });

  it('returns null for missing required fields', () => {
    expect(validateImportedSession({ schemaVersion: 1 })).toBeNull();
  });

  it('returns null for wrong schema version', () => {
    expect(
      validateImportedSession({
        schemaVersion: 999,
        id: 'x',
        createdAt: '2025-07-28',
        url: 'https://example.com',
        title: 'Test',
        entries: [],
        sources: [],
        sourceLabels: {},
        consentTimeline: [],
        validationResults: {},
        correlations: [],
        metadata: {
          totalPushes: 0,
          totalNavMarkers: 0,
          ecommerceEvents: 0,
          consentViolations: 0,
          validationErrors: 0,
          duration: 0,
        },
      })
    ).toBeNull();
  });

  it('returns null if entries is not array', () => {
    expect(
      validateImportedSession({
        schemaVersion: SESSION_SCHEMA_VERSION,
        id: 'x',
        createdAt: '2025-07-28',
        url: 'https://example.com',
        title: 'Test',
        entries: 'not-an-array',
        sources: [],
        sourceLabels: {},
        consentTimeline: [],
        validationResults: {},
        correlations: [],
        metadata: {},
      })
    ).toBeNull();
  });

  it('returns valid session for full format', () => {
    const session = {
      schemaVersion: SESSION_SCHEMA_VERSION,
      id: 'abc',
      createdAt: '2025-07-28T14:32:00.000Z',
      url: 'https://shop.example.com',
      title: 'Test',
      entries: [
        {
          id: 1,
          source: 'gtm',
          sourceLabel: 'GTM',
          pushIndex: 0,
          timestamp: '2025-07-28T14:32:00.000Z',
          data: {},
        },
      ],
      sources: ['gtm'],
      sourceLabels: { gtm: 'GTM' },
      consentTimeline: [],
      validationResults: {},
      correlations: [],
      metadata: {
        totalPushes: 1,
        totalNavMarkers: 0,
        ecommerceEvents: 0,
        consentViolations: 0,
        validationErrors: 0,
        duration: 0,
      },
      tags: [],
    };
    const result = validateImportedSession(session);
    expect(result).not.toBeNull();
    expect(result!.id).toBe('abc');
  });

  it('accepts full session format (primary format)', () => {
    // Use JSON round-trip to bypass vitest's frozen/proxied test fixtures
    // (which set non-enumerable properties that break `Object.keys`/`for..in`).
    const session = {
      schemaVersion: SESSION_SCHEMA_VERSION,
      id: 'abc',
      createdAt: '2025-07-28T14:32:00.000Z',
      url: 'https://shop.example.com',
      title: 'Test',
      sources: ['gtm'],
      sourceLabels: { gtm: 'GTM' },
      entries: [
        {
          id: 1,
          source: 'gtm',
          sourceLabel: 'GTM',
          pushIndex: 0,
          timestamp: '2025-07-28T14:32:00.000Z',
          data: {},
        },
      ],
      consentTimeline: [],
      validationResults: {},
      correlations: [],
      tags: [],
      metadata: {
        totalPushes: 1,
        totalNavMarkers: 0,
        ecommerceEvents: 0,
        consentViolations: 0,
        validationErrors: 0,
        duration: 0,
      },
    };
    const normalized = JSON.parse(JSON.stringify(session));
    const result = validateImportedSession(normalized);
    expect(result).not.toBeNull();
    expect(result!.id).toBe('abc');
    expect(result!.entries).toHaveLength(1);
  });
});
