// @vitest-environment jsdom
// Every <i data-lucide="..."> in panel.html (and in src templates) must exist in PANEL_ICONS,
// otherwise lucide logs "icon name was not found" at runtime and the icon is blank.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { globSync } from 'node:fs';
import { PANEL_ICONS } from '@/panel/utils/lucide-icons';

const toPascal = (n: string): string =>
  n
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');

function collectNames(): Set<string> {
  const root = resolve(__dirname, '../../..');
  const files = [
    resolve(root, 'public/panel.html'),
    ...globSync('src/panel/**/*.ts', { cwd: root }).map((f) => resolve(root, f)),
  ];
  const names = new Set<string>();
  for (const f of files) {
    for (const m of readFileSync(f, 'utf8').matchAll(/data-lucide=["\\']*([a-z0-9-]+)/g)) {
      names.add(m[1]);
    }
  }
  return names;
}

describe('lucide icon registry', () => {
  it('registers every icon referenced via data-lucide', () => {
    const missing = [...collectNames()].filter((n) => !(toPascal(n) in PANEL_ICONS));
    expect(missing).toEqual([]);
  });

  it('includes log-out (read-only session banner)', () => {
    expect(PANEL_ICONS).toHaveProperty('LogOut');
  });
});
