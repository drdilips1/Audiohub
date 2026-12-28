// Smart folders: a book is in one when it follows every rule (type, status, length, words, folder).
import { describe, it, expect } from 'vitest';
import { smartMatch } from '../src/lib/smartfolders.js';

const dune = { uid: 'a', kind: 'audio', title: 'Dune', author: 'Frank Herbert' };
const emma = { uid: 'b', kind: 'text', title: 'Emma', author: 'Jane Austen' };
const prog = { a: { percent: 0.4, global: 30000, total: 21 * 3600 }, b: { finished: true, percent: 1 } };

describe('smart folders', () => {
  it('follows every rule', () => {
    expect(smartMatch({ kind: 'audio', status: 'going', len: 'long' }, dune, prog)).toBe(true);
    expect(smartMatch({ kind: 'audio' }, emma, prog)).toBe(false);
    expect(smartMatch({ status: 'done' }, emma, prog)).toBe(true);
    expect(smartMatch({ len: 'short' }, dune, prog)).toBe(false);
    expect(smartMatch({ text: 'herbert dune' }, dune, prog)).toBe(true);
    expect(smartMatch({ tag: 'Classics' }, emma, prog, { b: ['Classics'] })).toBe(true);
    expect(smartMatch({ status: 'new' }, { uid: 'c', title: 'New' }, prog)).toBe(true);
  });
});
