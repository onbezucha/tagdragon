// ─── CONSENT MATCHER (Phase 2.1) ──────────────────────────────────────────
// Maps a DataLayer push to the ConsentSnapshot that was active at the moment
// the push happened. Detects GDPR consent violations for e-commerce events.
//
// Reads from consent-timeline.ts which already captures snapshots on every
// page navigation via chrome.devtools.inspectedWindow.eval(GET_CONSENT_DATA_SCRIPT).

import type { ConsentData, GoogleConsentMode } from '@/types/consent';
import { getConsentAtTime } from '@/panel/state/consent-timeline';
import type { DataLayerPush } from '@/types/datalayer';

// ─── TYPES ─────────────────────────────────────────────────────────────────

export type ConsentStatus =
  | 'granted' // All 4 categories granted
  | 'partial' // Some granted, some denied
  | 'denied' // All 4 denied
  | 'no-consent' // Snapshot exists but no consent categories granted (CMP missing or rejected)
  | 'no-snapshot'; // No snapshot ≤ push timestamp

export interface ConsentMatchResult {
  status: ConsentStatus;
  snapshotTimestamp: string | null;
  cmpName: string | null;
  /** Categories explicitly denied */
  deniedCategories: string[];
  /** GoogleConsentMode reference if available */
  googleConsentMode: GoogleConsentMode | null;
  /** True iff push fired but required consent was denied */
  isViolation: boolean;
  /** Which required category was denied (null if no violation) */
  violatedCategory: string | null;
}

/**
 * Events that REQUIRE analytics_storage consent under GDPR.
 * Advertising events require ad_storage, listed separately.
 */
const ANALYTICS_EVENTS = new Set([
  'purchase',
  'begin_checkout',
  'view_cart',
  'remove_from_cart',
  'add_payment_info',
  'add_shipping_info',
  'sign_up',
  'login',
  'generate_lead',
]);

const ADS_EVENTS = new Set(['view_item_list', 'view_item', 'select_item']);

/**
 * Exported for use by session-export (audit CSV), report-builder, and any other
 * module that needs the canonical list of "events that require analytics consent"
 * or "events that require ad_storage consent". When a new event is added to
 * either set, update here — single source of truth.
 */
export const ANALYTICS_REQUIRED_EVENTS = ANALYTICS_EVENTS;
export const ADS_REQUIRED_EVENTS = ADS_EVENTS;

/**
 * Compute consent state for a given push. Reads the consent-timeline snapshot
 * captured at or before the push timestamp.
 *
 * Time complexity: O(1) avg (timeline is sorted chronologically with snapshot count
 * bounded by navigation count, typically <100 per session).
 */
export function matchConsentToPush(push: DataLayerPush): ConsentMatchResult {
  const result: ConsentMatchResult = {
    status: 'no-snapshot',
    snapshotTimestamp: null,
    cmpName: null,
    deniedCategories: [],
    googleConsentMode: null,
    isViolation: false,
    violatedCategory: null,
  };

  const snap = getConsentAtTime(push.timestamp);
  if (!snap || snap.status !== 'captured' || !snap.data) {
    return result;
  }

  const data: ConsentData = snap.data;
  result.snapshotTimestamp = snap.timestamp;
  result.cmpName = data.cmp?.name ?? null;
  result.googleConsentMode = data.googleConsentMode;

  // No GCM at all + no CMP → no-consent (web does not use consent framework)
  if (!data.googleConsentMode && !data.cmp) {
    result.status = 'no-consent';
    return result;
  }

  const gcm = data.googleConsentMode;
  if (!gcm) {
    // CMP exists but no GCM categories captured (rare — CMP not configured for GCM)
    result.status = 'no-consent';
    return result;
  }

  // Analyze status from the 4 GCM categories
  const categories = [
    'ad_storage',
    'analytics_storage',
    'ad_user_data',
    'ad_personalization',
  ] as const;
  const denied: string[] = [];
  let grantedCount = 0;
  for (const cat of categories) {
    if (gcm[cat] === 'denied') denied.push(cat);
    else grantedCount++;
  }

  result.deniedCategories = denied;

  if (denied.length === 0) {
    result.status = 'granted';
  } else if (grantedCount === 0) {
    result.status = 'denied';
  } else {
    result.status = 'partial';
  }

  // Detect violation: required category denied for a transactional event
  result.isViolation = detectViolation(push._eventName ?? '', result.googleConsentMode);
  result.violatedCategory = result.isViolation
    ? findViolatedCategory(push._eventName ?? '', gcm)
    : null;

  return result;
}

/**
 * Determine if a push represents a consent violation — i.e. a transactional
 * event fired while required consent was denied. Pure function, takes
 * only the event name and the GoogleConsentMode reference (so it can be
 * tested in isolation without needing a full ConsentMatchResult).
 */
export function detectViolation(eventName: string, gcm: GoogleConsentMode | null): boolean {
  return findViolatedCategory(eventName, gcm) !== null;
}

/**
 * Return the specific category that was required but denied. Returns null
 * if the event does not require any category, or if all required categories
 * are granted.
 */
function findViolatedCategory(eventName: string, gcm: GoogleConsentMode | null): string | null {
  if (!gcm) return null;

  if (ANALYTICS_EVENTS.has(eventName) && gcm.analytics_storage === 'denied') {
    return 'analytics_storage';
  }
  if (ADS_EVENTS.has(eventName) && gcm.ad_storage === 'denied') {
    return 'ad_storage';
  }
  return null;
}

// ─── UI HELPERS ────────────────────────────────────────────────────────────

/**
 * Map ConsentStatus to traffic-light color.
 */
export function getConsentColor(status: ConsentStatus): 'green' | 'yellow' | 'orange' | 'red' {
  switch (status) {
    case 'granted':
      return 'green';
    case 'partial':
      return 'yellow';
    case 'denied':
      return 'orange';
    case 'no-consent':
      return 'yellow';
    case 'no-snapshot':
      return 'yellow';
  }
}

/**
 * Human-readable label for ConsentStatus in UI.
 */
export function getConsentLabel(status: ConsentStatus): string {
  switch (status) {
    case 'granted':
      return 'Consent granted';
    case 'partial':
      return 'Consent partial';
    case 'denied':
      return 'Consent denied';
    case 'no-consent':
      return 'No CMP detected';
    case 'no-snapshot':
      return 'Consent pending';
  }
}
