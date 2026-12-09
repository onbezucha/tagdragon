import { describe, it, expect, beforeEach } from 'vitest';
import type { ConsentData } from '../../../src/types/consent';
import {
  summarizeConsent,
  renderConsentPill,
  initStatusPills,
} from '../../../src/panel/components/status-pills';

const base: ConsentData = {
  cmp: { name: 'X', type: 'unknown', isActive: true, hasTCF: false },
  categories: [],
  googleConsentMode: null,
  tcf: null,
  timestamp: '',
  source: 'api',
};

describe('summarizeConsent', () => {
  it('returns null without CMP', () => {
    expect(summarizeConsent({ ...base, cmp: null })).toBeNull();
    expect(summarizeConsent(null)).toBeNull();
  });

  it('uses Google Consent Mode when present', () => {
    const gcm = {
      ad_storage: 'denied',
      analytics_storage: 'granted',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    } as const;
    expect(summarizeConsent({ ...base, googleConsentMode: gcm })).toEqual({
      label: 'analytics ✓ · ads ✕',
      tone: 'partial',
    });
  });

  it('falls back to optional categories', () => {
    const cat = (granted: boolean) => ({
      type: 'marketing' as const,
      label: 'm',
      description: '',
      granted,
    });
    expect(summarizeConsent({ ...base, categories: [cat(true), cat(false)] })).toEqual({
      label: '1 of 2 granted',
      tone: 'partial',
    });
    expect(summarizeConsent({ ...base, categories: [cat(false)] })?.tone).toBe('off');
  });
});

describe('renderConsentPill', () => {
  beforeEach(() => {
    document.body.innerHTML =
      '<button id="status-consent" hidden><span id="status-consent-value"></span></button>';
  });

  it('shows and hides the pill', () => {
    renderConsentPill({ ...base, categories: [] });
    const pill = document.getElementById('status-consent')!;
    expect(pill.hidden).toBe(false);
    expect(pill.classList.contains('status-pill--partial')).toBe(true);
    renderConsentPill(null);
    expect(pill.hidden).toBe(true);
  });
});

describe('Adobe pill', () => {
  const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

  beforeEach(() => {
    document.body.innerHTML = `
      <div id="adobe-env-badge"><span class="env-badge-label">Adobe</span></div>
      <button id="status-adobe" hidden><span id="status-adobe-value"></span></button>
      <button id="status-consent" hidden></button>`;
    initStatusPills();
  });

  it('stays hidden until Adobe is detected (badge has no data-env)', () => {
    expect(document.getElementById('status-adobe')!.hidden).toBe(true);
  });

  it('mirrors the env badge once Adobe is detected', async () => {
    const badge = document.getElementById('adobe-env-badge')!;
    badge.dataset['env'] = 'warning';
    badge.querySelector('.env-badge-label')!.textContent = 'DEV ⚠';
    await tick();

    const pill = document.getElementById('status-adobe')!;
    expect(pill.hidden).toBe(false);
    expect(document.getElementById('status-adobe-value')!.textContent).toBe('DEV ⚠');
    expect(pill.dataset['env']).toBe('warning');
    expect(pill.getAttribute('aria-label')).toBe('Adobe environment: DEV ⚠');
  });

  it('hides again when the badge returns to idle', async () => {
    const badge = document.getElementById('adobe-env-badge')!;
    badge.dataset['env'] = 'prod';
    await tick();
    delete badge.dataset['env'];
    await tick();

    expect(document.getElementById('status-adobe')!.hidden).toBe(true);
  });

  it('clicking a pill forwards to the existing popover trigger', () => {
    let clicked = 0;
    document.getElementById('adobe-env-badge')!.addEventListener('click', () => clicked++);

    document.getElementById('status-adobe')!.click();

    expect(clicked).toBe(1);
  });
});
