// ─── TOOLBAR OVERFLOW MENU ────────────────────────────────────────────────────
// "⋯" button in the toolbar that reveals export, consent, Adobe env, theme,
// settings and about. Items are regular buttons wired elsewhere by their ids;
// this module only owns opening and closing the menu.

import { closeAllPopovers, registerPopover } from '../utils/popover-manager';

let menuOpen = false;

function getMenu(): HTMLElement | null {
  return document.getElementById('toolbar-menu');
}

function getTrigger(): HTMLElement | null {
  return document.getElementById('btn-menu');
}

export function isToolbarMenuOpen(): boolean {
  return menuOpen;
}

export function closeToolbarMenu(): void {
  const menu = getMenu();
  const hadFocus = menuOpen && !!menu?.contains(document.activeElement);
  menuOpen = false;
  menu?.classList.remove('visible');
  const trigger = getTrigger();
  if (hadFocus) trigger?.focus();
  trigger?.classList.remove('active');
  trigger?.setAttribute('aria-expanded', 'false');
}

function getItems(): HTMLElement[] {
  return Array.from(
    getMenu()?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? []
  );
}

function openToolbarMenu(): void {
  closeAllPopovers();
  menuOpen = true;
  getMenu()?.classList.add('visible');
  const trigger = getTrigger();
  trigger?.classList.add('active');
  trigger?.setAttribute('aria-expanded', 'true');
  getItems()[0]?.focus();
}

/** Arrow/Home/End navigation, Enter/Space activation for non-button items, Tab leaves the menu. */
function onMenuKeydown(e: KeyboardEvent): void {
  const items = getItems();
  if (items.length === 0) return;
  const index = items.indexOf(document.activeElement as HTMLElement);

  switch (e.key) {
    case 'ArrowDown':
      items[(index + 1) % items.length].focus();
      break;
    case 'ArrowUp':
      items[(index - 1 + items.length) % items.length].focus();
      break;
    case 'Home':
      items[0].focus();
      break;
    case 'End':
      items[items.length - 1].focus();
      break;
    case 'Enter':
    case ' ': {
      const active = document.activeElement as HTMLElement | null;
      if (active && active.tagName !== 'BUTTON') active.click();
      break;
    }
    case 'Tab':
      closeToolbarMenu();
      return;
    default:
      return;
  }
  e.preventDefault();
}

export function initToolbarMenu(): void {
  const trigger = getTrigger();
  const menu = getMenu();
  if (!trigger || !menu) return;

  trigger.addEventListener('click', (e: Event) => {
    e.stopPropagation();
    if (menuOpen) closeToolbarMenu();
    else openToolbarMenu();
  });

  menu.addEventListener('keydown', onMenuKeydown);

  // Capture phase: close before the item's own handler runs, so items that
  // call stopPropagation() still dismiss the menu.
  menu.addEventListener('click', () => closeToolbarMenu(), true);

  document.addEventListener('click', (e: Event) => {
    if (!menuOpen) return;
    const target = e.target as HTMLElement;
    if (!menu.contains(target) && !target.closest('#btn-menu')) closeToolbarMenu();
  });

  registerPopover('toolbar-menu', closeToolbarMenu);
}
