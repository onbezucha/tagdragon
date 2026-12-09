// ─── THEME MANAGEMENT ────────────────────────────────────────────────────────

type Theme = 'dark' | 'light';

let currentTheme: Theme = 'dark';

async function loadTheme(): Promise<Theme> {
  try {
    const stored = await chrome.storage.local.get('rt_theme');
    return (stored.rt_theme as Theme) || 'dark';
  } catch {
    return 'dark';
  }
}

async function saveTheme(theme: Theme): Promise<void> {
  try {
    await chrome.storage.local.set({ rt_theme: theme });
  } catch {
    // non-fatal
  }
}

function applyTheme(theme: Theme, animate = true): void {
  currentTheme = theme;

  if (!animate) {
    document.body.classList.add('no-transition');
  }

  // Dark mode = remove attribute (CSS :root defines dark defaults)
  // Light mode = set data-theme="light"
  if (theme === 'light') {
    document.documentElement.setAttribute('data-theme', 'light');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }

  if (!animate) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.body.classList.remove('no-transition');
      });
    });
  }
}

export function toggleTheme(): void {
  const next: Theme = currentTheme === 'dark' ? 'light' : 'dark';
  applyTheme(next, true);
  void saveTheme(next);
}

/**
 * Set the theme to a specific value, then persist to chrome.storage.local.
 * Added by settings-redesign PLAN (Phase 1): the settings checkbox
 * (#cfg-theme-dark) calls this directly so the module-level `currentTheme`
 * stays in sync with the toolbar toggle and `T` keyboard shortcut.
 */
export async function setTheme(theme: Theme): Promise<void> {
  applyTheme(theme, true);
  await saveTheme(theme);
}

export async function initTheme(): Promise<void> {
  const theme = await loadTheme();
  applyTheme(theme, false);

  // Single entry point: the toggle button in the toolbar.
  // The `T` keyboard shortcut delegates here via .click() (keyboard-shortcuts.ts:113).
  // The Settings checkbox routes through setTheme() (settings-drawer.ts:629).
  document.getElementById('btn-theme-toggle')?.addEventListener('click', () => {
    toggleTheme();
  });
}
