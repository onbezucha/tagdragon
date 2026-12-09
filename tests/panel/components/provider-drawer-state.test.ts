import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('@/panel/utils/dom', () => ({
  DOM: {
    get providersDrawer() {
      return document.getElementById('providers-drawer');
    },
    get main() {
      return document.getElementById('main');
    },
    get providerSearchInput() {
      return document.getElementById('provider-search-input') as HTMLInputElement | null;
    },
  },
  qsa: (sel: string) => Array.from(document.querySelectorAll(sel)),
}));
vi.mock('@/panel/state', () => ({
  getActiveProviders: () => new Set<string>(),
  getHiddenProviders: () => new Set<string>(),
  syncHiddenProviders: vi.fn(),
  getFilterStatus: () => '',
  setFilterStatus: vi.fn(),
  getFilterMethod: () => '',
  setFilterMethod: vi.fn(),
  getAllRequests: () => [],
}));
vi.mock('@/panel/components/provider-filter/pill-dom-updates', () => ({
  updateGroupStates: vi.fn(),
  updateHiddenBadge: vi.fn(),
  updateFooterSummary: vi.fn(),
}));

type Drawer = typeof import('../../../src/panel/components/provider-filter/drawer');

const ctx = { doApplyFilters: vi.fn(), doUpdateActiveFilters: vi.fn() };
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const drawerEl = (): HTMLElement => document.getElementById('providers-drawer')!;
const mainEl = (): HTMLElement => document.getElementById('main')!;

function setWindowWidth(width: number): void {
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
}

describe('providers drawer — persisted state', () => {
  let drawer: Drawer;

  beforeEach(async () => {
    localStorage.clear();
    document.body.innerHTML = `
      <div id="main">
        <aside id="providers-drawer"><input id="provider-search-input" /></aside>
      </div>
      <button id="btn-providers-toggle"></button>
      <div id="http-status-pills"></div><div id="http-method-pills"></div>`;
    vi.resetModules();
    drawer = await import('../../../src/panel/components/provider-filter/drawer');
  });

  it('opens by default on a wide panel', async () => {
    setWindowWidth(1400);
    drawer.initProvidersDrawer(ctx);
    await flush();

    expect(drawerEl().classList.contains('visible')).toBe(true);
    expect(mainEl().classList.contains('drawer-open')).toBe(true);
  });

  it('starts collapsed on a narrow panel', async () => {
    setWindowWidth(800);
    drawer.initProvidersDrawer(ctx);
    await flush();

    expect(drawerEl().classList.contains('visible')).toBe(false);
    expect(mainEl().classList.contains('drawer-open')).toBe(false);
  });

  it('a saved "closed" wins over the wide-panel default', async () => {
    setWindowWidth(1400);
    localStorage.setItem('rt_providers-drawer', 'closed');
    drawer.initProvidersDrawer(ctx);
    await flush();

    expect(drawerEl().classList.contains('visible')).toBe(false);
  });

  it('a saved "open" wins on a narrow panel', async () => {
    setWindowWidth(800);
    localStorage.setItem('rt_providers-drawer', 'open');
    drawer.initProvidersDrawer(ctx);
    await flush();

    expect(drawerEl().classList.contains('visible')).toBe(true);
  });

  it('keeps a toggle the user made before the saved state finished loading', async () => {
    setWindowWidth(800);
    localStorage.setItem('rt_providers-drawer', 'closed');
    drawer.initProvidersDrawer(ctx);
    drawer.toggleProviderFilter(); // user opens immediately, before storage resolves
    await flush();

    expect(drawerEl().classList.contains('visible')).toBe(true);
    expect(localStorage.getItem('rt_providers-drawer')).toBe('open');
  });

  it('persists the choice and reflects it in aria-expanded', async () => {
    setWindowWidth(800);
    drawer.initProvidersDrawer(ctx);
    await flush();

    drawer.toggleProviderFilter();

    expect(localStorage.getItem('rt_providers-drawer')).toBe('open');
    expect(document.getElementById('btn-providers-toggle')!.getAttribute('aria-expanded')).toBe(
      'true'
    );
  });
});
