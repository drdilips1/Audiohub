// LibriVox results go through the same "is it this book?" check as the other free sites.
import { describe, it, expect } from 'vitest';
import { sameBook } from '../src/sources/wpaudio.js';

describe('LibriVox in Free to stream', () => {
  it('keeps the same book', () => {
    expect(sameBook({ title: 'Pride and Prejudice', author: 'Jane Austen', source: 'ia', via: 'lv' }, 'Pride and Prejudice', 'Jane Austen')).toBe(true);
  });
  it('drops another book by the same author', () => {
    expect(sameBook({ title: 'Emma', author: 'Jane Austen', source: 'ia', via: 'lv' }, 'Pride and Prejudice', 'Jane Austen')).toBe(false);
  });
});
