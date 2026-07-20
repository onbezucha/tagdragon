// ─── VIEW MODE SWITCHER ───────────────────────────────────────────────────────

import type { ViewModeId } from '@/types/view-mode';
import { ViewModeManager } from './view-mode-manager';

const STORAGE_KEY = 'tagdragon_view_mode';

export function initViewModeSwitcher(manager: ViewModeManager): void {
  const $bar = document.getElementById('view-mode-switcher');
  if (!$bar) return;

  // Restore last mode from session storage
  chrome.storage.session.get(STORAGE_KEY).then((result) => {
    const mode = (result[STORAGE_KEY] as ViewModeId) ?? 'stream';
    setActiveButton(mode);
    manager.switchTo(mode);
  });

  // Click handler
  $bar.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('.view-mode-item') as HTMLElement | null;
    if (!btn) return;
    const mode = btn.dataset.mode as ViewModeId;
    setActiveButton(mode);
    manager.switchTo(mode);
    chrome.storage.session.set({ [STORAGE_KEY]: mode });
  });
}

function setActiveButton(mode: ViewModeId): void {
  document.querySelectorAll('.view-mode-item').forEach((btn) => {
    btn.classList.toggle('active', (btn as HTMLElement).dataset.mode === mode);
  });
}
