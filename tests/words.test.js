import { describe, it, expect } from 'vitest';
import { splitWords, joinWords } from '../src/lib/words.js';
import { wordIndex, locate } from '../src/lib/booktext.js';

describe('read-along words for languages without spaces', () => {
  it('keeps plain splitting for spaced text', () => {
    expect(splitWords('The cat sat, quietly.')).toEqual(['The', 'cat', 'sat,', 'quietly.']);
  });
  it('splits Japanese into several words, punctuation on the word before', () => {
    const w = splitWords('吾輩は猫である。名前はまだ無い。');
    expect(w.length).toBeGreaterThan(4);
    expect(w.join('')).toBe('吾輩は猫である。名前はまだ無い。');
  });
  it('joins them back without spaces', () => {
    expect(joinWords(splitWords('吾輩は猫である。名前はまだ無い。'))).toBe('吾輩は猫である。名前はまだ無い。');
    expect(joinWords(['Hello', 'world'])).toBe('Hello world');
  });
  it('finds a heard Chinese line in the book', () => {
    const book = ['从前有一座山，山里有一座庙，庙里有一个老和尚在给小和尚讲故事。', '他说从前有一座山。'];
    const bt = wordIndex(book);
    const r = locate(bt, '庙里有一个老和尚在给小和尚讲故事');
    expect(r).not.toBeNull();
    expect(joinWords(bt.tokens.slice(r.from, r.to))).toContain('老和尚');
  });
});
