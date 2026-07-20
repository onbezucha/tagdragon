// @vitest-environment jsdom
// ═════════════════════════════════════════════════════════════════════════════
// SYSTEMS PILLS TESTS — Row 3 of the toolbar
// ═════════════════════════════════════════════════════════════════════════════

import { vi } from 'vitest';
import type { ParsedRequest } from '@/types/request';

// ─── MOCK COLLECTOR (hoisted before vi.mock calls) ────────────────────────────

const { mockGetAllRequests, mockGetHiddenProviders } = vi.hoisted(() => {
  const state = {
    requests: [] as ParsedRequest[],
    hidden: new Set<string>(),
  };
  const mockGetAllRequests = vi.fn(() => state.requests);
  const mockGetHiddenProviders = vi.fn(() => state.hidden);
  return { mockGetAllRequests, mockGetHiddenProviders, state };
});

// ─── MODULE MOCKS ────────────────────────────────────────────────────────────

vi.mock('@/panel/state', () => ({
  getAllRequests: mockGetAllRequests,
  getHiddenProviders: mockGetHiddenProviders,
}));

// Mock the provider-filter module (toggleProviderByName) to track calls without executing
vi.mock('@/panel/components/provider-filter', () => ({
  toggleProviderByName: vi.fn(),
}));

// ─── DYNAMIC IMPORTS AFTER MOCKS ─────────────────────────────────────────────

let systemsPills: {
  renderSystemsPills: () => void;
  initSystemsPillsActions: (applyFilters: () => void, updateActiveFilters: () => void) => void;
};

// ─── HELPERS ─────────────────────────────────────────────────────────────────

function buildContainer(): HTMLElement {
  // Create the row-3 DOM expected by renderSystemsPills.
  const container = document.createElement('div');
  container.id = 'systems-pills-container';
  document.body.appendChild(container);
  return container;
}

function createRequest(overrides: Partial<ParsedRequest> = {}): ParsedRequest {
  return {
    id: 1,
    provider: 'GA4',
    color: '#e37400',
    url: 'https://www.google-analytics.com/g/collect',
    method: 'GET',
    status: 200,
    timestamp: new Date().toISOString(),
    duration: 0,
    size: 0,
    allParams: {},
    decoded: {},
    postBody: null,
    requestHeaders: {},
    responseHeaders: {},
    ...overrides,
  } as ParsedRequest;
}

// ─── TEST SUITE ──────────────────────────────────────────────────────────────

describe('systems-pills (Row 3)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    mockGetAllRequests.mockReset();
    mockGetAllRequests.mockReturnValue([]);
    mockGetHiddenProviders.mockReset();
    mockGetHiddenProviders.mockReturnValue(new Set());
  });

  beforeAll(async () => {
    systemsPills = await import('../../../src/panel/components/systems-pills');
  });

  // ─── RENDERING ────────────────────────────────────────────────────────────

  describe('renderSystemsPills', () => {
    it('renders one .systems-pill per unique provider', () => {
      buildContainer();
      const reqs = [
        createRequest({ id: 1, provider: 'GA4' }),
        createRequest({ id: 2, provider: 'Meta Pixel' }),
        createRequest({ id: 3, provider: 'TikTok' }),
      ];
      mockGetAllRequests.mockReturnValue(reqs);

      systemsPills.renderSystemsPills();

      const pills = document.querySelectorAll('.systems-pill');
      expect(pills.length).toBe(3);
    });

    it('limits to MAX_PILLS (12) entries when more providers exist', () => {
      buildContainer();
      const reqs = Array.from({ length: 20 }, (_, i) =>
        createRequest({ id: i + 1, provider: `Provider${i + 1}` })
      );
      mockGetAllRequests.mockReturnValue(reqs);

      systemsPills.renderSystemsPills();

      const pills = document.querySelectorAll('.systems-pill');
      expect(pills.length).toBeLessThanOrEqual(12);
    });

    it('renders empty content when no requests exist', () => {
      buildContainer();
      mockGetAllRequests.mockReturnValue([]);

      systemsPills.renderSystemsPills();

      const container = document.getElementById('systems-pills-container')!;
      expect(container.innerHTML).toBe('');
    });

    it('does nothing when #systems-pills-container is missing', () => {
      // No container created
      mockGetAllRequests.mockReturnValue([createRequest()]);

      // Should not throw
      expect(() => systemsPills.renderSystemsPills()).not.toThrow();
    });

    it('renders provider name in pill', () => {
      buildContainer();
      mockGetAllRequests.mockReturnValue([createRequest({ provider: 'GA4' })]);

      systemsPills.renderSystemsPills();

      const name = document.querySelector('.systems-pill-name')?.textContent;
      expect(name).toBe('GA4');
    });

    it('renders count badge with request count', () => {
      buildContainer();
      mockGetAllRequests.mockReturnValue([
        createRequest({ id: 1, provider: 'GA4' }),
        createRequest({ id: 2, provider: 'GA4' }),
        createRequest({ id: 3, provider: 'GA4' }),
      ]);

      systemsPills.renderSystemsPills();

      const count = document.querySelector('.systems-pill-count')?.textContent;
      expect(count).toBe('3');
    });

    it('escapes special characters in provider names', () => {
      buildContainer();
      mockGetAllRequests.mockReturnValue([createRequest({ provider: 'A&B<"C">D\'E' })]);

      systemsPills.renderSystemsPills();

      // The pill should be present and the dangerous chars escaped in raw HTML.
      // Use outerHTML (the source string) to verify escaping — getAttribute
      // returns the decoded value (browser-normalized).
      const pill = document.querySelector('.systems-pill');
      expect(pill).toBeTruthy();
      const html = pill?.outerHTML ?? '';
      // Raw `<` and `>` should be escaped in the HTML string
      expect(html).toContain('&lt;');
      expect(html).toContain('&gt;');
      // No raw <script>-like tags should appear
      expect(html).not.toMatch(/<script/i);
    });

    it('renders error count badge when requests have status >= 400', () => {
      buildContainer();
      mockGetAllRequests.mockReturnValue([
        createRequest({ id: 1, provider: 'GA4', status: 200 }),
        createRequest({ id: 2, provider: 'GA4', status: 500 }),
      ]);

      systemsPills.renderSystemsPills();

      const errorBadge = document.querySelector('.systems-pill-errors');
      expect(errorBadge?.textContent).toBe('1');
    });

    it('omits error badge when no errors', () => {
      buildContainer();
      mockGetAllRequests.mockReturnValue([createRequest({ provider: 'GA4', status: 200 })]);

      systemsPills.renderSystemsPills();

      const errorBadge = document.querySelector('.systems-pill-errors');
      expect(errorBadge).toBeNull();
    });

    it('applies provider brand color via CSS custom property', () => {
      buildContainer();
      mockGetAllRequests.mockReturnValue([createRequest({ provider: 'GA4' })]);

      systemsPills.renderSystemsPills();

      const pill = document.querySelector('.systems-pill') as HTMLElement;
      const style = pill.getAttribute('style') ?? '';
      // GA4 has a known brand color: #E37400
      expect(style).toContain('--provider-color:');
    });
  });

  // ─── ACTIVE/INACTIVE STATE ────────────────────────────────────────────────

  describe('active state reflects hiddenProviders', () => {
    it('marks provider as inactive when hidden', () => {
      buildContainer();
      mockGetAllRequests.mockReturnValue([
        createRequest({ id: 1, provider: 'GA4' }),
        createRequest({ id: 2, provider: 'Meta Pixel' }),
      ]);
      mockGetHiddenProviders.mockReturnValue(new Set(['GA4']));

      systemsPills.renderSystemsPills();

      const pills = document.querySelectorAll('.systems-pill');
      expect(pills[0].classList.contains('inactive')).toBe(true); // GA4 hidden
      expect(pills[1].classList.contains('active')).toBe(true); // Meta visible
    });

    it('marks all providers as active when none are hidden', () => {
      buildContainer();
      mockGetAllRequests.mockReturnValue([
        createRequest({ id: 1, provider: 'GA4' }),
        createRequest({ id: 2, provider: 'Meta Pixel' }),
      ]);
      mockGetHiddenProviders.mockReturnValue(new Set());

      systemsPills.renderSystemsPills();

      const pills = document.querySelectorAll('.systems-pill');
      pills.forEach((p) => expect(p.classList.contains('active')).toBe(true));
    });
  });

  // ─── INTERACTIONS ─────────────────────────────────────────────────────────

  describe('initSystemsPillsActions', () => {
    it('calls toggleProviderByName with the provider name on pill click', async () => {
      buildContainer();
      mockGetAllRequests.mockReturnValue([createRequest({ id: 1, provider: 'GA4' })]);
      systemsPills.renderSystemsPills();

      // Capture the toggleProviderByName mock
      const { toggleProviderByName } = await import('@/panel/components/provider-filter');
      (toggleProviderByName as ReturnType<typeof vi.fn>).mockClear();

      systemsPills.initSystemsPillsActions(
        () => {},
        () => {}
      );
      const pill = document.querySelector('.systems-pill') as HTMLElement;
      pill.click();

      expect(toggleProviderByName).toHaveBeenCalledWith(
        'GA4',
        expect.any(Function),
        expect.any(Function)
      );
    });

    it('does nothing when container is missing', () => {
      // No container
      expect(() =>
        systemsPills.initSystemsPillsActions(
          () => {},
          () => {}
        )
      ).not.toThrow();
    });
  });
});
