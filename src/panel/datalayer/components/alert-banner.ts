// ─── ALERT BANNER ───────────────────────────────────────────────────────────
// Sticky alert summary at the top of the push list. Shows when one or more
// visible pushes have validation errors or consent violations. Clicking the
// banner jumps to the first problematic push.

import type { DataLayerPush } from '@/types/datalayer';
import { getValidationErrors } from '../state';
import { matchConsentToPush } from '../utils/consent-matcher';

export interface AlertSummaryData {
  totalIssues: number;
  errorPushes: number;
  consentPushes: number;
  warningOnlyPushes: number;
  firstBadPushId: number | null;
}

/**
 * Scan visible pushes and compute alert summary.
 * Called after DOM render (flushPendingDlPushes / renderDlPushListFull).
 * Only counts pushes that are VISIBLE (respect active filter).
 */
export function collectAlertSummary(
  pushes: DataLayerPush[],
  visibleIds: Set<number>
): AlertSummaryData {
  const result: AlertSummaryData = {
    totalIssues: 0,
    errorPushes: 0,
    consentPushes: 0,
    warningOnlyPushes: 0,
    firstBadPushId: null,
  };

  for (const push of pushes) {
    if (!visibleIds.has(push.id)) continue;

    const errors = getValidationErrors(push.id);
    const errorCount = errors.filter((e) => e.severity === 'error').length;
    const warnCount = errors.filter((e) => e.severity === 'warning').length;
    const consent = push._consentMatch ?? matchConsentToPush(push);

    const hasError = errorCount > 0;
    const hasConsentViolation = consent.isViolation;
    const hasWarningOnly = warnCount > 0 && !hasError;

    if (hasError || hasConsentViolation) {
      result.totalIssues += errorCount + (hasConsentViolation ? 1 : 0);
      if (hasError) result.errorPushes++;
      if (hasConsentViolation) result.consentPushes++;
      if (result.firstBadPushId === null) result.firstBadPushId = push.id;
    } else if (hasWarningOnly) {
      result.warningOnlyPushes++;
      if (result.firstBadPushId === null) result.firstBadPushId = push.id;
    }
  }

  return result;
}

/**
 * Render the sticky alert summary. Returns null if no alerts (caller removes
 * any existing element from the DOM).
 */
export function renderAlertSummary(data: AlertSummaryData): HTMLElement | null {
  const hasErrors = data.errorPushes > 0 || data.consentPushes > 0;
  const hasWarnings = data.warningOnlyPushes > 0;

  if (!hasErrors && !hasWarnings) return null;

  const banner = document.createElement('div');
  banner.className = 'dl-alert-summary';
  banner.classList.toggle('dl-alert-warning-only', !hasErrors && hasWarnings);

  const icon = document.createElement('span');
  icon.className = 'dl-alert-summary-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = '⚠';

  const text = document.createElement('span');
  text.className = 'dl-alert-summary-text';
  if (hasErrors) {
    const parts: string[] = [];
    if (data.errorPushes > 0) {
      parts.push(`${data.errorPushes} push${data.errorPushes !== 1 ? 'es' : ''} with errors`);
    }
    if (data.consentPushes > 0) {
      parts.push(`${data.consentPushes} consent violation${data.consentPushes !== 1 ? 's' : ''}`);
    }
    text.textContent = parts.join(' · ');
  } else {
    text.textContent = `${data.warningOnlyPushes} push${data.warningOnlyPushes !== 1 ? 'es' : ''} with warnings`;
  }

  const hint = document.createElement('span');
  hint.className = 'dl-alert-summary-hint';
  hint.textContent = 'Click to jump →';

  banner.appendChild(icon);
  banner.appendChild(text);
  banner.appendChild(hint);

  if (data.firstBadPushId !== null) {
    banner.style.cursor = 'pointer';
    banner.addEventListener('click', () => {
      const row = document.querySelector(`.dl-push-row[data-id="${data.firstBadPushId}"]`);
      if (row) {
        (row as HTMLElement).click();
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }

  return banner;
}
