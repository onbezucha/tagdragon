// @vitest-environment jsdom
// Security regression: values coming from the inspected page (dataLayer event names)
// must never be injected into the filter popover as raw HTML.

import * as dlState from '@/panel/datalayer/state';
import {
  initDlFilterPopover,
  toggleDlFilterPopover,
  closeDlFilterPopover,
} from '@/panel/components/dl-filter-popover';

const PAYLOAD = '<img src=x data-pwned="1"><b id="pwned">x</b>';

describe('dl-filter-popover — HTML injection', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="dl-filter-popover"><div class="popover-body"></div><span id="dl-filter-count"></span></div>
      <button id="btn-dl-filter-popover-close"></button>
      <button id="btn-dl-filter-reset"></button>`;
    initDlFilterPopover({ doApplyFilters: () => {}, updateDlFilterChips: () => {} });
  });

  afterEach(() => {
    closeDlFilterPopover(); // module keeps its open/closed state between tests
    dlState.setDlFilterEventName('');
    dlState.setDlFilterHasKey('');
    dlState.setDlFilterSource('');
  });

  it('escapes a page-controlled event name shown as the active filter value', () => {
    dlState.setDlFilterEventName(PAYLOAD);
    toggleDlFilterPopover();

    const value = document.getElementById('cfg-dl-event-value');
    expect(value?.textContent).toBe(PAYLOAD);
    expect(document.querySelector('[data-pwned]')).toBeNull();
    expect(document.getElementById('pwned')).toBeNull();
  });

  it('escapes the "has key" filter value', () => {
    dlState.setDlFilterHasKey(PAYLOAD);
    toggleDlFilterPopover();

    expect(document.getElementById('cfg-dl-haskey-value')?.textContent).toBe(PAYLOAD);
    expect(document.getElementById('pwned')).toBeNull();
  });

  it('still shows "All" when no filter is set', () => {
    toggleDlFilterPopover();
    expect(document.getElementById('cfg-dl-event-value')?.textContent).toBe('All');
  });
});
