import { describe, it, expect } from 'vitest';
import { commonStart, cutTracks, pieceTitles, feedOrder } from '../src/lib/madebooks-core.js';

describe('made books', () => {
  it('names a group of files from their shared start', () => {
    expect(commonStart(['Salt Roads 2 - Chapter 1.mp3', 'Salt Roads 2 - Chapter 2.mp3'])).toBe('Salt Roads 2');
    expect(commonStart(['Salt Roads 1 - 01', 'Salt Roads 12 - 01'])).toBe('Salt Roads');
    expect(commonStart(['Salt Roads — CD 1', 'Salt Roads — CD 2'])).toBe('Salt Roads');
    expect(commonStart(['01 Alpha.mp3', '02 Beta.mp3'])).toBe('');
    expect(commonStart(['03 - Night Garden.mp3'])).toBe('Night Garden');
  });
  it('cuts tracks before the chosen files', () => {
    expect(cutTracks([1, 2, 3, 4, 5], [3, 1, 3, 0, 9])).toEqual([[1], [2, 3], [4, 5]]);
    expect(cutTracks([1, 2], [])).toEqual([[1, 2]]);
  });
  it('titles split pieces, falling back to numbered titles', () => {
    const a = [{ title: 'Book One - 01' }, { title: 'Book One - 02' }];
    const b = [{ title: 'Book Two - 01' }, { title: 'Book Two - 02' }];
    expect(pieceTitles('Box set', [a, b])).toEqual(['Book One', 'Book Two']);
    expect(pieceTitles('Box set', [[{ title: '01' }, { title: '02' }], [{ title: '03' }, { title: '04' }]])).toEqual(['Box set', 'Box set · 2']);
  });
  it('orders a feed as a book', () => {
    const ep = (order, date, episode) => ({ order, date, ...(episode ? { episode } : {}) });
    expect(feedOrder([ep(0, 3, 2), ep(1, 2, 1), ep(2, 1, 3)]).map((e) => e.episode)).toEqual([1, 2, 3]);
    expect(feedOrder([ep(0, 30), ep(1, 20), ep(2, 10)]).map((e) => e.order)).toEqual([2, 1, 0]);
    expect(feedOrder([ep(0, 5), ep(1, 5), ep(2, 5)]).map((e) => e.order)).toEqual([0, 1, 2]);
  });
});
