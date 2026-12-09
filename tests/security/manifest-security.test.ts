// Guards the extension's attack surface: permissions, CSP and web-accessible resources.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const manifest = JSON.parse(readFileSync(resolve(__dirname, '../../manifest.json'), 'utf8')) as {
  permissions?: string[];
  host_permissions?: string[];
  web_accessible_resources?: unknown;
  content_security_policy?: { extension_pages?: string };
  externally_connectable?: unknown;
};

describe('manifest security', () => {
  it('does not expose web-accessible resources (prevents extension fingerprinting by pages)', () => {
    // data-layer-main.js is injected via chrome.scripting.executeScript({ files }),
    // which does not need web_accessible_resources.
    expect(manifest.web_accessible_resources).toBeUndefined();
  });

  it('keeps a strict extension-pages CSP', () => {
    const csp = manifest.content_security_policy?.extension_pages ?? '';
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|https?:\/\//);
  });

  it('is not externally connectable', () => {
    expect(manifest.externally_connectable).toBeUndefined();
  });

  it('requests only the reviewed permission set', () => {
    expect([...(manifest.permissions ?? [])].sort()).toEqual(
      ['cookies', 'declarativeNetRequest', 'scripting', 'storage', 'webRequest'].sort()
    );
    expect(manifest.permissions).not.toContain('tabs');
    expect(manifest.permissions).not.toContain('history');
  });
});
