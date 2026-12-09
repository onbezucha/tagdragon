import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import type { ParsedRequest } from '../../../src/types/request';

const { active, hidden } = vi.hoisted(() => ({
  active: new Set<string>(),
  hidden: new Set<string>(),
}));

vi.mock('@/panel/utils/dom', () => ({
  DOM: {
    get providerGroupList() {
      return document.getElementById('provider-group-list');
    },
  },
  qsa: (sel: string, root: ParentNode = document) => Array.from(root.querySelectorAll(sel)),
}));
vi.mock('@/panel/state', () => ({
  getActiveProviders: () => active,
  getHiddenProviders: () => hidden,
  getFilterStatus: () => '',
  getFilterMethod: () => '',
  syncHiddenProviders: vi.fn(),
}));
vi.mock('@/panel/components/provider-filter/drawer', () => ({ onProviderPillToggled: vi.fn() }));
vi.mock('@/panel/components/provider-filter/pill-dom-updates', () => ({
  updateGroupStates: vi.fn(),
  updateHiddenBadge: vi.fn(),
  updateFooterSummary: vi.fn(),
}));
vi.mock('@/panel/utils/icon-builder', () => ({ getCachedIcon: () => null }));
vi.mock('@/shared/provider-groups', () => ({
  getProviderGroup: (name: string) =>
    name === 'Meta Pixel' || name === 'Criteo'
      ? { id: 'marketing', label: 'Marketing' }
      : undefined,
  UNGROUPED_ID: 'other',
  UNGROUPED_LABEL: 'Other',
  PROVIDER_GROUPS: [],
}));

type Rendering = typeof import('../../../src/panel/components/provider-filter/pill-rendering');

const req = (provider: string): ParsedRequest => ({ provider, color: '#fff' }) as ParsedRequest;

/** Mirrors the real flow in network-controller: count the request, then ensure the pill. */
function receive(r: Rendering, provider: string): void {
  r.incrementProviderCount(provider);
  r.ensureProviderPill(req(provider), vi.fn(), vi.fn());
}

const pillCount = (provider: string): string | null | undefined =>
  document.querySelector(`.ppill[data-provider="${provider}"] .ppill-count`)?.textContent;

const groupCount = (group: string): string | null | undefined =>
  document.querySelector(`.pgroup[data-group="${group}"] .pgroup-count`)?.textContent;

describe('provider pill counts', () => {
  let rendering: Rendering;

  beforeAll(() => {
    // jsdom has no CSS.escape
    (globalThis as unknown as { CSS: { escape: (v: string) => string } }).CSS = {
      escape: (v: string) => v.replace(/([^\w-])/g, '\\$1'),
    };
  });

  beforeEach(async () => {
    active.clear();
    hidden.clear();
    document.body.innerHTML = '<div id="provider-group-list"></div>';
    vi.resetModules();
    rendering = await import('../../../src/panel/components/provider-filter/pill-rendering');
    rendering.resetProviderCounts();
  });

  it('shows 1 after the first request (no double count on pill creation)', () => {
    receive(rendering, 'Meta Pixel');

    expect(pillCount('Meta Pixel')).toBe('1');
    expect(groupCount('marketing')).toBe('1');
  });

  it('counts every further request exactly once', () => {
    receive(rendering, 'Meta Pixel');
    receive(rendering, 'Meta Pixel');
    receive(rendering, 'Meta Pixel');

    expect(pillCount('Meta Pixel')).toBe('3');
    expect(groupCount('marketing')).toBe('3');
  });

  it('keeps the group badge equal to the sum of its providers', () => {
    receive(rendering, 'Meta Pixel');
    receive(rendering, 'Criteo');
    receive(rendering, 'Criteo');

    expect(pillCount('Criteo')).toBe('2');
    expect(groupCount('marketing')).toBe('3');
  });

  it('names the provider on the pill so the collapsed rail has a tooltip', () => {
    receive(rendering, 'Criteo');

    expect(document.querySelector('.ppill')?.getAttribute('title')).toBe('Criteo');
  });
});
