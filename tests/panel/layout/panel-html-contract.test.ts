// ─── PANEL HTML CONTRACT ─────────────────────────────────────────────────────
// Validates the real public/panel.html (not a hand-built fixture): the controllers wire
// elements by id, so a missing or duplicated id silently breaks a feature.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const html = readFileSync(resolve(__dirname, '../../../public/panel.html'), 'utf-8');
const doc = new DOMParser().parseFromString(html, 'text/html');
const allIds = Array.from(doc.querySelectorAll('[id]')).map((el) => el.id);

/** Ids that controllers look up at startup. A missing one means a dead button. */
const REQUIRED_IDS = [
  // toolbar
  'global-tab-bar',
  'filter-input',
  'dl-filter-input',
  'view-mode-switcher',
  'capture-status',
  'btn-pause',
  'btn-clear',
  'btn-menu',
  'toolbar-menu',
  'dl-btn-filter',
  'btn-save-session',
  // overflow menu items
  'btn-export',
  'btn-consent',
  'adobe-env-badge',
  'btn-clear-cookies',
  'btn-clear-all',
  'btn-theme-toggle',
  'btn-settings',
  'btn-info',
  // providers drawer
  'providers-drawer',
  'btn-providers-toggle',
  'provider-search-input',
  'btn-show-all-providers',
  'btn-hide-all-providers',
  'provider-group-list',
  'http-status-pills',
  'http-method-pills',
  // detail pane
  'detail-pane',
  'btn-close-detail',
  'btn-copy-url',
  'btn-copy-curl',
  'btn-copy-params',
  'detail-tabs',
  'detail-content',
  // status bar
  'status-bar',
  'status-stats',
  'status-consent',
  'status-adobe',
];

describe('public/panel.html contract', () => {
  it('has no duplicate ids', () => {
    const dupes = allIds.filter((id, i) => allIds.indexOf(id) !== i);
    expect(dupes).toEqual([]);
  });

  it.each(REQUIRED_IDS)('contains #%s', (id) => {
    expect(doc.getElementById(id), `#${id} missing from panel.html`).not.toBeNull();
  });

  it('every aria-controls points at an existing element', () => {
    const broken = Array.from(doc.querySelectorAll('[aria-controls]'))
      .map((el) => el.getAttribute('aria-controls')!)
      .filter((id) => !doc.getElementById(id));
    expect(broken).toEqual([]);
  });

  it('puts every overflow-menu action inside #toolbar-menu', () => {
    const menu = doc.getElementById('toolbar-menu')!;
    for (const id of [
      'btn-export',
      'btn-consent',
      'btn-clear-cookies',
      'btn-clear-all',
      'btn-settings',
    ]) {
      expect(menu.contains(doc.getElementById(id)), `#${id} should be in the menu`).toBe(true);
    }
  });

  it('keeps the providers drawer inside #main so the gutter and splitter math apply', () => {
    expect(doc.getElementById('main')!.contains(doc.getElementById('providers-drawer'))).toBe(true);
  });

  it('does not hide the dialogs container from assistive tech', () => {
    expect(doc.getElementById('popovers')!.hasAttribute('aria-hidden')).toBe(false);
  });

  it('has no leftovers of the removed 3-row toolbar', () => {
    for (const gone of ['systems-overflow-popover', 'btn-popover-reset-filters', 'env-separator']) {
      expect(doc.getElementById(gone), `#${gone} should be gone`).toBeNull();
    }
  });
});
