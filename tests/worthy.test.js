import { describe, it, expect } from 'vitest';
import { worthy, aiVoice } from '../src/sources/catalogs.js';

describe('worthy (top lists)', () => {
  it('drops a 2.8★ book with 6 ratings from top lists', () => {
    expect(worthy({ rating: 2.8, ratings: 6 })).toBe(false);
  });
  it('keeps a well-rated, widely rated book', () => {
    expect(worthy({ rating: 4.6, ratings: 1200, narrator: 'Rosario Dawson' })).toBe(true);
  });
  it('drops computer-voiced books, even well rated', () => {
    expect(aiVoice({ narrator: 'Virtual Voice' })).toBe(true);
    expect(worthy({ rating: 4.8, ratings: 500, narrator: 'Virtual Voice' })).toBe(false);
    expect(worthy({ rating: 4.8, ratings: 0, narrator: 'Virtual Voice' }, { strict: false })).toBe(false);
  });
  it('gentle: keeps new books with few ratings, drops poorly rated ones', () => {
    expect(worthy({ rating: 0, ratings: 0 }, { strict: false })).toBe(true);
    expect(worthy({ rating: 3.1, ratings: 4 }, { strict: false })).toBe(true);
    expect(worthy({ rating: 3.6, ratings: 40 }, { strict: false })).toBe(false);
  });
});
