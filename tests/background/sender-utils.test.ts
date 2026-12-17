import { describe, it, expect } from 'vitest';
import {
  isExtensionPageSender,
  isContentScriptSender,
  isSenderAllowedForType,
  EXTENSION_PAGE_ONLY_TYPES,
  CONTENT_SCRIPT_ONLY_TYPES,
} from '@/background/sender-utils';

const ID = 'abcdefghijklmnopabcdefghijklmnop';
const panel = { id: ID };
const content = { id: ID, tab: { id: 5, url: 'https://example.com/' } };
const foreignExtension = { id: 'otherextensionid' };
const foreignExtensionTab = { id: 'otherextensionid', tab: { id: 5 } };
const noId = {};

describe('sender classification', () => {
  it('recognises extension pages', () => {
    expect(isExtensionPageSender(panel, ID)).toBe(true);
    expect(isExtensionPageSender(content, ID)).toBe(false);
    expect(isExtensionPageSender(foreignExtension, ID)).toBe(false);
    expect(isExtensionPageSender(noId, ID)).toBe(false);
  });

  it('recognises the content-script bridge', () => {
    expect(isContentScriptSender(content, ID)).toBe(true);
    expect(isContentScriptSender(panel, ID)).toBe(false);
    expect(isContentScriptSender(foreignExtensionTab, ID)).toBe(false);
  });
});

describe('isSenderAllowedForType', () => {
  it.each([...EXTENSION_PAGE_ONLY_TYPES])('%s: only from extension pages', (type) => {
    expect(isSenderAllowedForType(type, panel, ID)).toBe(true);
    expect(isSenderAllowedForType(type, content, ID)).toBe(false);
    expect(isSenderAllowedForType(type, foreignExtension, ID)).toBe(false);
    expect(isSenderAllowedForType(type, noId, ID)).toBe(false);
  });

  it.each([...CONTENT_SCRIPT_ONLY_TYPES])('%s: only from the content-script bridge', (type) => {
    expect(isSenderAllowedForType(type, content, ID)).toBe(true);
    expect(isSenderAllowedForType(type, panel, ID)).toBe(false);
    expect(isSenderAllowedForType(type, foreignExtensionTab, ID)).toBe(false);
  });

  it('does not interfere with types handled elsewhere', () => {
    expect(isSenderAllowedForType('RELOAD_INSPECTED_TAB', panel, ID)).toBe(true);
  });

  it('rejects messages without a string type', () => {
    expect(isSenderAllowedForType(undefined, panel, ID)).toBe(false);
    expect(isSenderAllowedForType(42, panel, ID)).toBe(false);
  });

  it('covers every message type the background handles', () => {
    const handled = [
      'SET_ADOBE_REDIRECT',
      'CLEAR_ADOBE_REDIRECT',
      'GET_ADOBE_REDIRECT',
      'DATALAYER_PUSH',
      'DATALAYER_SOURCES',
      'DATALAYER_SNAPSHOT_RESPONSE',
      'DATALAYER_SNAPSHOT_REQUEST',
      'INJECT_DATALAYER',
      'CLEAR_COOKIES',
      'UPDATE_POPUP_STATS',
      'UPDATE_POPUP_STATS_BATCH',
      'GET_POPUP_STATS',
      'PAUSE_RECORDING',
      'RESUME_RECORDING',
      'CLEAR_REQUESTS',
    ];
    for (const t of handled) {
      expect(EXTENSION_PAGE_ONLY_TYPES.has(t) || CONTENT_SCRIPT_ONLY_TYPES.has(t)).toBe(true);
    }
  });
});
