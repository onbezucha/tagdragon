// ─── STATUS BAR PILLS ─────────────────────────────────────────────────────────
// Page-context shortcuts in the status bar: live consent state and the Adobe
// environment. Both open the existing popovers (also reachable from the ⋯ menu).

import type { ConsentData } from '@/types/consent';

export type ConsentTone = 'ok' | 'partial' | 'off';

export interface ConsentSummary {
  label: string;
  tone: ConsentTone;
}

const TONES: ConsentTone[] = ['ok', 'partial', 'off'];

// ─── CONSENT ──────────────────────────────────────────────────────────────────

/** Reduce detected consent data to a short label, or null when no CMP is present. */
export function summarizeConsent(data: ConsentData | null): ConsentSummary | null {
  if (!data?.cmp) return null;

  const gcm = data.googleConsentMode;
  if (gcm) {
    const analytics = gcm.analytics_storage === 'granted';
    const ads = gcm.ad_storage === 'granted';
    const mark = (granted: boolean): string => (granted ? '✓' : '✕');
    return {
      label: `analytics ${mark(analytics)} · ads ${mark(ads)}`,
      tone: analytics && ads ? 'ok' : analytics || ads ? 'partial' : 'off',
    };
  }

  const optional = data.categories.filter((c) => !c.readonly && c.type !== 'necessary');
  if (optional.length === 0) return { label: 'detected', tone: 'partial' };
  const granted = optional.filter((c) => c.granted).length;
  return {
    label: `${granted} of ${optional.length} granted`,
    tone: granted === optional.length ? 'ok' : granted === 0 ? 'off' : 'partial',
  };
}

export function renderConsentPill(data: ConsentData | null): void {
  const pill = document.getElementById('status-consent');
  const value = document.getElementById('status-consent-value');
  if (!pill || !value) return;

  const summary = summarizeConsent(data);
  pill.hidden = !summary;
  if (!summary) return;

  value.textContent = summary.label;
  const toneText = { ok: 'all granted', partial: 'partly granted', off: 'denied' }[summary.tone];
  pill.setAttribute('aria-label', `Cookie consent: ${summary.label} (${toneText})`);
  TONES.forEach((tone) => pill.classList.toggle(`status-pill--${tone}`, tone === summary.tone));
}

// ─── ADOBE ────────────────────────────────────────────────────────────────────

function syncAdobePill(): void {
  const badge = document.getElementById('adobe-env-badge');
  const pill = document.getElementById('status-adobe');
  const value = document.getElementById('status-adobe-value');
  if (!badge || !pill || !value) return;

  // The env badge only carries data-env once Adobe is detected on the page.
  const detected = Boolean(badge.dataset['env']);
  pill.hidden = !detected;
  if (!detected) return;

  value.textContent = badge.querySelector('.env-badge-label')?.textContent?.trim() ?? '';
  pill.setAttribute('aria-label', `Adobe environment: ${value.textContent}`);
  pill.dataset['env'] = badge.dataset['env'];
}

// ─── INIT ─────────────────────────────────────────────────────────────────────

export function initStatusPills(): void {
  document.getElementById('status-consent')?.addEventListener('click', (e: Event) => {
    e.stopPropagation();
    document.getElementById('btn-consent')?.click();
  });

  document.getElementById('status-adobe')?.addEventListener('click', (e: Event) => {
    e.stopPropagation();
    document.getElementById('adobe-env-badge')?.click();
  });

  const badge = document.getElementById('adobe-env-badge');
  if (badge) {
    new MutationObserver(syncAdobePill).observe(badge, {
      attributes: true,
      childList: true,
      subtree: true,
      characterData: true,
    });
    syncAdobePill();
  }
}
