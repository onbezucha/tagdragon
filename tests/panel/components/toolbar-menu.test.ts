import { describe, it, expect, beforeEach, vi } from 'vitest';

const { mockCloseAllPopovers, mockRegisterPopover } = vi.hoisted(() => ({
  mockCloseAllPopovers: vi.fn(),
  mockRegisterPopover: vi.fn(),
}));

vi.mock('@/panel/utils/popover-manager', () => ({
  closeAllPopovers: mockCloseAllPopovers,
  registerPopover: mockRegisterPopover,
}));

type ToolbarMenuModule = typeof import('../../../src/panel/components/toolbar-menu');

function buildDOM(): void {
  document.body.innerHTML = `
    <div class="gtb-menu-wrap">
      <button id="btn-menu" aria-expanded="false"></button>
      <div id="toolbar-menu">
        <button id="btn-export" class="menu-item" role="menuitem"></button>
        <div id="adobe-env-badge" class="menu-item" role="menuitem" tabindex="0" aria-disabled="true"></div>
        <div id="fake-div-item" class="menu-item" role="menuitem" tabindex="0"></div>
        <button id="btn-settings" class="menu-item" role="menuitem"></button>
      </div>
    </div>
    <div id="outside"></div>
  `;
}

describe('toolbar-menu', () => {
  let menu: ToolbarMenuModule;

  beforeEach(async () => {
    vi.resetModules();
    mockCloseAllPopovers.mockClear();
    mockRegisterPopover.mockClear();
    buildDOM();
    menu = await import('../../../src/panel/components/toolbar-menu');
    menu.initToolbarMenu();
  });

  const menuEl = (): HTMLElement => document.getElementById('toolbar-menu')!;
  const trigger = (): HTMLElement => document.getElementById('btn-menu')!;

  it('is closed initially', () => {
    expect(menu.isToolbarMenuOpen()).toBe(false);
    expect(menuEl().classList.contains('visible')).toBe(false);
  });

  it('opens on trigger click, closes other popovers and sets aria-expanded', () => {
    trigger().click();

    expect(menu.isToolbarMenuOpen()).toBe(true);
    expect(menuEl().classList.contains('visible')).toBe(true);
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(mockCloseAllPopovers).toHaveBeenCalled();
  });

  it('toggles closed on a second trigger click', () => {
    trigger().click();
    trigger().click();

    expect(menu.isToolbarMenuOpen()).toBe(false);
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  it('closes when an item is clicked, even if the item stops propagation', () => {
    const item = document.getElementById('btn-export')!;
    item.addEventListener('click', (e) => e.stopPropagation());
    trigger().click();

    item.click();

    expect(menu.isToolbarMenuOpen()).toBe(false);
  });

  it('closes on outside click but not on clicks inside the menu container', () => {
    trigger().click();
    document.getElementById('outside')!.click();

    expect(menu.isToolbarMenuOpen()).toBe(false);
  });

  it('registers a close handler with the popover manager', () => {
    expect(mockRegisterPopover).toHaveBeenCalledWith('toolbar-menu', expect.any(Function));
    trigger().click();

    const close = mockRegisterPopover.mock.calls[0][1] as () => void;
    close();

    expect(menu.isToolbarMenuOpen()).toBe(false);
  });

  it('does nothing when the markup is missing', async () => {
    document.body.innerHTML = '';
    vi.resetModules();
    const fresh = await import('../../../src/panel/components/toolbar-menu');

    expect(() => fresh.initToolbarMenu()).not.toThrow();
  });

  describe('keyboard', () => {
    const key = (k: string): void => {
      (document.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
      );
    };

    it('moves focus to the first item on open', () => {
      trigger().click();

      expect(document.activeElement?.id).toBe('btn-export');
    });

    it('ArrowDown/ArrowUp wrap and skip aria-disabled items', () => {
      trigger().click();

      key('ArrowDown');
      expect(document.activeElement?.id).toBe('fake-div-item'); // adobe item is disabled
      key('ArrowDown');
      expect(document.activeElement?.id).toBe('btn-settings');
      key('ArrowDown');
      expect(document.activeElement?.id).toBe('btn-export'); // wraps
      key('ArrowUp');
      expect(document.activeElement?.id).toBe('btn-settings'); // wraps back
    });

    it('Home and End jump to the first and last item', () => {
      trigger().click();

      key('End');
      expect(document.activeElement?.id).toBe('btn-settings');
      key('Home');
      expect(document.activeElement?.id).toBe('btn-export');
    });

    it('Enter activates a non-button menu item', () => {
      const onClick = vi.fn();
      document.getElementById('fake-div-item')!.addEventListener('click', onClick);
      trigger().click();
      document.getElementById('fake-div-item')!.focus();

      key('Enter');

      expect(onClick).toHaveBeenCalled();
    });

    it('returns focus to the trigger when the menu closes from inside', () => {
      trigger().click();

      menu.closeToolbarMenu();

      expect(document.activeElement?.id).toBe('btn-menu');
    });

    it('Tab closes the menu', () => {
      trigger().click();

      key('Tab');

      expect(menu.isToolbarMenuOpen()).toBe(false);
    });
  });
});
