// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderHeadersTab } from '@/panel/detail-tabs/headers';
import { renderResponse } from '@/panel/detail-tabs/response';
import { renderQueryTree } from '@/panel/detail-tabs/query';
import { renderCategorizedParams } from '@/panel/detail-tabs/decoded';
import type { ParsedRequest } from '@/types/request';
import type { CategorizedParams } from '@/types/categorized';

// Attacker-controlled strings as they could arrive from an inspected page
// (URL params, headers, cookies, response bodies).
const PAYLOADS = [
  '<img src=x onerror="window.__pwned=1">',
  '"><script>window.__pwned=1</script>',
  "' onmouseover='window.__pwned=1' x='",
  '</pre><svg/onload=window.__pwned=1>',
  '`${window.__pwned=1}`',
];

function mount(html: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = html;
  return root;
}

/** Fails if markup from the payload became real elements or event-handler attributes. */
function assertInert(root: HTMLElement): void {
  expect(root.querySelector('script, img, iframe, object, embed')).toBeNull();
  for (const el of Array.from(root.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      expect(attr.name.startsWith('on')).toBe(false);
    }
  }
}

describe('panel renderers neutralise hostile page data', () => {
  it.each(PAYLOADS)('headers tab: %s', (p) => {
    const req = {
      requestHeaders: { [p]: p, cookie: `${p}=${p}` },
      responseHeaders: { 'set-cookie': `${p}=${p}`, [p]: p },
    } as unknown as ParsedRequest;
    assertInert(mount(renderHeadersTab(req)));
  });

  it.each(PAYLOADS)('response tab: %s', (p) => {
    const req = {
      status: 200,
      duration: 1,
      size: 1,
      responseBody: JSON.stringify({ [p]: p, nested: [p] }),
    } as unknown as ParsedRequest;
    assertInert(mount(renderResponse(req)));
    assertInert(mount(renderResponse({ ...req, responseBody: p } as ParsedRequest)));
  });

  it.each(PAYLOADS)('query tree: %s', (p) => {
    assertInert(mount(renderQueryTree({ [p]: p, json: JSON.stringify({ [p]: [p] }) })));
  });

  it.each(PAYLOADS)('decoded tab: %s', (p) => {
    const params = { [p]: p } as Record<string, unknown>;
    const categorized = {
      general: { _meta: { label: p, order: 1 }, ...params },
    } as unknown as CategorizedParams;
    assertInert(mount(renderCategorizedParams(categorized, { color: '#fff' })));
  });
});
