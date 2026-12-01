import { describe, it, expect } from 'vitest';
import { explainFormatError } from '../src/lib/formaterror.js';

const ERR = "This file format can't be played (ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED).";
describe('a file the player can’t read', () => {
  it('says WMA plainly', () => {
    expect(explainFormatError(ERR, 'content://x/document/primary%3AAudiobooks%2FUnlearning%20Shame%2F01.wma')).toMatch(/WMA files, which Android can't play/);
  });
  it('says Audible files, and files still downloading', () => {
    expect(explainFormatError(ERR, 'book.aax')).toMatch(/Audible/);
    expect(explainFormatError(ERR, '01.mp3.part')).toMatch(/still downloading/);
  });
  it('otherwise names the type and suggests another copy', () => {
    expect(explainFormatError(ERR, '01.m4b')).toMatch(/\(\.m4b\).*another copy/);
  });
  it('leaves other errors alone', () => {
    expect(explainFormatError('Network error', 'a.wma')).toBe('Network error');
  });
});

import { friendlyError } from '../src/lib/formaterror.js';
describe('no answer from a place', () => {
  it('names your server, TorBox, or the internet', () => {
    expect(friendlyError('Failed to fetch', { source: 'abs' })).toMatch(/Audiobookshelf server.*server is on/);
    expect(friendlyError('TypeError: Failed to fetch', { source: 'tb' })).toMatch(/TorBox didn't answer/);
    expect(friendlyError('Load failed', { source: 'loc' })).toMatch(/No connection/);
    expect(friendlyError('Something else', { source: 'abs' })).toBe('Something else');
  });
});
