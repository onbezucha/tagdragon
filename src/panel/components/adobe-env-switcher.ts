// ─── ADOBE ENVIRONMENT SWITCHER ──────────────────────────────────────────────

import type { AdobeEnvState } from '@/types/request';
import { DOM, qsa } from '../utils/dom';
import { adobeEnvState } from '../state';
import { closeAllPopovers, registerPopover } from '../utils/popover-manager';

type AdobeDetected = AdobeEnvState['detected'];
type AdobeEnvConfig = Exclude<AdobeEnvState['config'], null>;
type AdobeEnvStorage = Record<string, AdobeEnvConfig>;

const DETECT_ADOBE_SCRIPT = `
(function() {
  var scripts = document.querySelectorAll('script[src]');
  for (var i = 0; i < scripts.length; i++) {
    var src = scripts[i].src;
    if (src.indexOf('assets.adobedtm.com') !== -1 ||
        /launch-EN[a-f0-9]+/.test(src) ||
        /launch-[a-f0-9]+\\\\\\\\.min\\\\\\\\.js/.test(src) ||
        /satellite-[a-f0-9]+/.test(src)) {
      return JSON.stringify({ url: src, hostname: location.hostname });
    }
  }
  return null;
})()
`;

// ─── ENV DETECTION ────────────────────────────────────────────────────────

export function parseAdobeLibraryUrl(url: string): Omit<AdobeDetected, 'url' | 'hostname'> {
  const envMatch = url.match(/launch-EN([a-f0-9]+)(?:-(development|staging))?\.min\.js/);
  const legacyMatch = url.match(/launch-([a-f0-9]+)(?:-(development|staging))?\.min\.js/);
  const satelliteMatch = url.match(/satellite-([a-f0-9]+)\.js/);

  const isDTM = !!satelliteMatch;
  const isNew = !!envMatch;
  const libraryId = envMatch?.[1] || legacyMatch?.[1] || satelliteMatch?.[1] || '';
  const rawEnv = envMatch?.[2] || legacyMatch?.[2] || 'production';

  let environment = 'prod';
  if (rawEnv === 'development') environment = 'dev';
  else if (rawEnv === 'staging') environment = 'acc';

  const type = isDTM ? 'DTM (legacy)' : isNew ? 'Adobe Tags' : 'Launch (legacy)';
  return { libraryId, environment, type };
}

function detectAdobeLibrary(): Promise<AdobeDetected | null> {
  return new Promise((resolve) => {
    chrome.devtools.inspectedWindow.eval(DETECT_ADOBE_SCRIPT, (result: unknown) => {
      if (!result) {
        resolve(null);
        return;
      }
      try {
        const data = JSON.parse(result as string);
        const parsed = parseAdobeLibraryUrl(data.url);
        resolve({ ...data, ...parsed });
      } catch {
        resolve(null);
      }
    });
  });
}

// ─── ENV STORAGE ──────────────────────────────────────────────────────────

async function loadEnvConfig(hostname: string): Promise<AdobeEnvConfig | null> {
  try {
    const stored = await chrome.storage.local.get('rt_adobe_env');
    return (stored.rt_adobe_env as AdobeEnvStorage)?.[hostname] || null;
  } catch {
    return null;
  }
}

async function saveEnvConfig(hostname: string, envConfig: AdobeEnvConfig): Promise<void> {
  try {
    const stored = await chrome.storage.local.get('rt_adobe_env');
    const all = (stored.rt_adobe_env as AdobeEnvStorage) || {};
    all[hostname] = envConfig;
    await chrome.storage.local.set({ rt_adobe_env: all });
  } catch {
    console.warn('[TagDragon] Env config save failed');
  }
}

async function clearEnvConfig(hostname: string): Promise<void> {
  try {
    const stored = await chrome.storage.local.get('rt_adobe_env');
    const all = (stored.rt_adobe_env as AdobeEnvStorage) || {};
    delete all[hostname];
    await chrome.storage.local.set({ rt_adobe_env: all });
  } catch (e) {
    // F3 (stabilization audit): silent catch hid storage failures — the env
    // badge would show "reset" while the stored config stayed. Warn loudly.
    console.warn('[TagDragon] Failed to clear Adobe env config:', e);
  }
}

// ─── ENV UI HELPERS ───────────────────────────────────────────────────────

function updateEnvBadge(env: string, isWarning: boolean): void {
  const $envBadge = DOM.envBadge!;
  if (!$envBadge) return;

  $envBadge.classList.remove('hidden');
  $envBadge.classList.remove('env-badge--dev', 'env-badge--acc');
  $envBadge.removeAttribute('aria-disabled');
  $envBadge.style.opacity = '';
  $envBadge.style.cursor = '';

  const labels: Record<string, string> = { dev: 'DEV', acc: 'ACC', prod: 'PROD' };
  const $envBadgeLabel = $envBadge.querySelector('.env-badge-label') as HTMLElement;

  if (isWarning) {
    $envBadge.dataset.env = 'warning';
    if ($envBadgeLabel) $envBadgeLabel.textContent = labels[env] + ' \u26a0';
    if (env === 'dev') $envBadge.classList.add('env-badge--dev');
    if (env === 'acc') $envBadge.classList.add('env-badge--acc');
  } else {
    $envBadge.dataset.env = env;
    if ($envBadgeLabel) $envBadgeLabel.textContent = labels[env] || env.toUpperCase();
  }
}

/**
 * Show the badge in an idle/disabled state when Adobe is not detected on the page.
 * Keeps the badge visible so the user can see it as a permanent slot, but visually
 * communicates "nothing to switch" via a neutral dot, a generic label, reduced
 * opacity, and a default cursor. The chevron-down icon is hidden because clicking
 * the badge has no effect when there is nothing to switch.
 */
function setEnvBadgeIdle(): void {
  const $envBadge = DOM.envBadge!;
  if (!$envBadge) return;

  // Reset any previous active-state classes/styles so we don't carry them over.
  $envBadge.classList.remove('hidden');
  $envBadge.classList.remove('env-badge--dev', 'env-badge--acc');
  delete $envBadge.dataset.env;

  const dot = $envBadge.querySelector('.env-badge-dot') as HTMLElement | null;
  const label = $envBadge.querySelector('.env-badge-label') as HTMLElement | null;
  const chevron = $envBadge.querySelector('svg.lucide') as HTMLElement | null;

  if (dot) dot.style.background = 'var(--text-3)';
  if (label) label.textContent = 'Adobe';
  if (chevron) chevron.style.display = 'none';

  $envBadge.setAttribute('aria-disabled', 'true');
  $envBadge.style.opacity = '';
  $envBadge.style.cursor = '';
  $envBadge.dataset.tooltip = 'Adobe environment not detected on this page';
}

function validateEnvUrl(url: string): boolean {
  if (!url || !url.trim()) return false;
  return /assets\.adobedtm\.com|launch-[a-zA-Z0-9]+|satellite-[a-f0-9]+/.test(url);
}

function updateApplyButton(): void {
  const $envApply = DOM.envApply as HTMLButtonElement;
  const $envUrlDev = DOM.envUrlDev as HTMLInputElement;
  const $envUrlAcc = DOM.envUrlAcc as HTMLInputElement;
  if (!$envApply) return;

  const sel = adobeEnvState.selectedEnv;

  if (sel === 'prod') {
    $envApply.disabled = false;
    return;
  }

  const urlField = sel === 'dev' ? $envUrlDev : $envUrlAcc;
  $envApply.disabled = !validateEnvUrl(urlField?.value || '');
}

function renderEnvPopover(): void {
  const det = adobeEnvState.detected;
  const cfg = adobeEnvState.config;
  if (!det) return;

  const $envDetectedUrl = DOM.envDetectedUrl as HTMLElement;
  const $envDetectedType = DOM.envDetectedType as HTMLElement;
  const $envHostname = DOM.envHostname as HTMLElement;
  const $envUrlDev = DOM.envUrlDev as HTMLInputElement;
  const $envUrlAcc = DOM.envUrlAcc as HTMLInputElement;
  const $envUrlProd = DOM.envUrlProd as HTMLInputElement;

  if ($envDetectedUrl) {
    $envDetectedUrl.textContent = det.url.length > 60 ? '\u2026' + det.url.slice(-55) : det.url;
    ($envDetectedUrl as HTMLElement).title = det.url;
  }
  if ($envDetectedType) $envDetectedType.textContent = det.type;
  if ($envHostname) $envHostname.textContent = det.hostname;

  if ($envUrlProd) $envUrlProd.value = cfg?.originalUrl || det.url;
  if (cfg?.urls) {
    if ($envUrlDev) $envUrlDev.value = cfg.urls.dev || '';
    if ($envUrlAcc) $envUrlAcc.value = cfg.urls.acc || '';
  } else {
    if ($envUrlDev) $envUrlDev.value = '';
    if ($envUrlAcc) $envUrlAcc.value = '';
  }

  const activeEnv = cfg?.active || 'prod';
  adobeEnvState.selectedEnv = activeEnv;
  qsa('.env-select-btn').forEach((btn) => {
    btn.classList.toggle('active', (btn as HTMLElement).dataset.env === activeEnv);
  });

  updateApplyButton();
}

// ─── ENV SWITCH ───────────────────────────────────────────────────────────
// Uses declarativeNetRequest (via background) to redirect at network level.
// The redirect persists across reloads — DOM injection does not.

function setAdobeRedirect(fromUrl: string, toUrl: string): Promise<void> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'SET_ADOBE_REDIRECT', fromUrl, toUrl }, () => {
      void chrome.runtime.lastError; // consume error to prevent unchecked error warning
      resolve();
    });
  });
}

function clearAdobeRedirect(): Promise<void> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'CLEAR_ADOBE_REDIRECT' }, () => {
      void chrome.runtime.lastError;
      resolve();
    });
  });
}

function getAdobeRedirect(): Promise<{ id: number } | null> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'GET_ADOBE_REDIRECT' }, (resp: unknown) => {
      void chrome.runtime.lastError;
      const rule =
        resp && typeof resp === 'object' && 'rule' in resp
          ? (resp as { rule: { id: number } | null }).rule
          : null;
      resolve(rule);
    });
  });
}

async function switchAdobeEnv(fromUrl: string, toUrl: string | null): Promise<void> {
  if (toUrl && toUrl !== fromUrl) {
    await setAdobeRedirect(fromUrl, toUrl);
  } else {
    await clearAdobeRedirect();
  }
  chrome.devtools.inspectedWindow.reload();
}

// ─── INIT ─────────────────────────────────────────────────────────────────

export function closeEnvPopover(): void {
  const $envPopover = DOM.envPopover;
  if ($envPopover) $envPopover.classList.remove('visible');
}

export function isEnvPopoverOpen(): boolean {
  return DOM.envPopover?.classList.contains('visible') ?? false;
}

export async function initAdobeEnvSwitcher(): Promise<void> {
  const detected = await detectAdobeLibrary();
  if (!detected) {
    // Adobe not detected → badge stays visible but in idle/disabled state.
    // Do NOT hide it: the user wants the slot permanently visible.
    setEnvBadgeIdle();
    return;
  }

  adobeEnvState.detected = detected;
  const cfg = await loadEnvConfig(detected.hostname);
  adobeEnvState.config = cfg;

  // If config says non-prod but no active redirect rule exists, re-apply it
  if (cfg && cfg.active !== 'prod') {
    const targetUrl = cfg.urls?.[cfg.active];
    const activeRule = await getAdobeRedirect();
    if (!activeRule && targetUrl) {
      await setAdobeRedirect(cfg.originalUrl || detected.url, targetUrl);
    }
    updateEnvBadge(cfg.active, true);
  } else {
    updateEnvBadge(detected.environment, false);
  }

  setupEnvEventListeners();
}

function setupEnvEventListeners(): void {
  const $envBadge = DOM.envBadge as HTMLElement;
  const $envPopover = DOM.envPopover as HTMLElement;
  const $envUrlDev = DOM.envUrlDev as HTMLInputElement;
  const $envUrlAcc = DOM.envUrlAcc as HTMLInputElement;
  const $envApply = DOM.envApply as HTMLButtonElement;
  const $envReset = DOM.envReset as HTMLButtonElement;

  registerPopover('adobe-env', closeEnvPopover);

  // Badge click → toggle popover
  if ($envBadge) {
    $envBadge.addEventListener('click', (e: MouseEvent) => {
      e.stopPropagation();
      if ($envBadge.getAttribute('aria-disabled') === 'true') return;
      const isVisible = $envPopover.classList.contains('visible');
      closeAllPopovers();
      if (!isVisible) {
        renderEnvPopover();
        $envPopover.classList.add('visible');
      }
    });
  }

  // Environment select buttons
  qsa('.env-select-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      adobeEnvState.selectedEnv = (btn as HTMLElement).dataset.env!;
      qsa('.env-select-btn').forEach((b) => b.classList.toggle('active', b === btn));
      updateApplyButton();
    });
  });

  // Input change → validate
  [$envUrlDev, $envUrlAcc].forEach((input) => {
    if (input) input.addEventListener('input', () => updateApplyButton());
  });

  // Apply button
  if ($envApply) {
    $envApply.addEventListener('click', async () => {
      const det = adobeEnvState.detected!;
      if (!det) return;

      const sel = adobeEnvState.selectedEnv!;
      const urls: Record<string, string> = {
        dev: ($envUrlDev?.value || '').trim(),
        acc: ($envUrlAcc?.value || '').trim(),
        prod: det.url,
      };

      const envConfig: AdobeEnvConfig = {
        active: sel,
        urls,
        originalUrl: adobeEnvState.config?.originalUrl || det.url,
        updatedAt: new Date().toISOString(),
      };

      await saveEnvConfig(det.hostname, envConfig);
      adobeEnvState.config = envConfig;

      const fromUrl = envConfig.originalUrl;
      const targetUrl = sel === 'prod' ? null : urls[sel];
      void switchAdobeEnv(fromUrl, targetUrl);

      updateEnvBadge(sel, false);
      closeEnvPopover();
    });
  }

  // Reset button
  if ($envReset) {
    $envReset.addEventListener('click', async () => {
      const det = adobeEnvState.detected!;
      if (!det) return;

      const originalUrl = adobeEnvState.config?.originalUrl || det.url;

      await clearEnvConfig(det.hostname);
      adobeEnvState.config = null;
      adobeEnvState.selectedEnv = 'prod';

      if ($envUrlDev) $envUrlDev.value = '';
      if ($envUrlAcc) $envUrlAcc.value = '';
      qsa('.env-select-btn').forEach((b) =>
        b.classList.toggle('active', (b as HTMLElement).dataset.env === 'prod')
      );
      updateEnvBadge('prod', false);

      void switchAdobeEnv(originalUrl, null);
      closeEnvPopover();
    });
  }

  // Close popover on outside click
  document.addEventListener('click', (e: MouseEvent) => {
    if (
      $envPopover &&
      !$envPopover.contains(e.target as Node) &&
      !(e.target as HTMLElement).closest('#adobe-env-badge')
    ) {
      closeEnvPopover();
    }
  });
}
