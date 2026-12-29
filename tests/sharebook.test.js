import { describe, it, expect } from 'vitest';
import { shareText } from '../src/lib/sharebook.js';

describe('sharing a book', () => {
  it('title, author, narrator, length, stars, about and a public link', () => {
    const t = shareText({ title: 'James', author: 'Percival Everett', narrator: 'Dominic Hoffman', duration: 28140, year: 2024, description: '<p>A brilliant retelling.</p>' }, { rating: 4.42, count: 312000, from: 'Goodreads', url: 'https://www.goodreads.com/book/show/1' });
    expect(t).toContain('📚 James by Percival Everett');
    expect(t).toContain('Audiobook · read by Dominic Hoffman · 7h 49m · 2024');
    expect(t).toContain('★ 4.4 on Goodreads (312k ratings)');
    expect(t).toContain('A brilliant retelling.');
    expect(t).toContain('https://www.goodreads.com/book/show/1');
  });
  it('never shares a link to your own server or cloud', () => {
    const t = shareText({ title: 'Dune', author: 'Frank Herbert', link: 'https://my-server.local:13378/item/abc' }, null);
    expect(t).not.toContain('my-server');
    expect(t).toContain('https://www.goodreads.com/search?q=Dune%20Frank%20Herbert');
  });
});

import { lowRated } from '../src/lib/ratings.js';
describe('home suggestions: nothing under 3.5 stars', () => {
  it('hides rated books under the bar, keeps the rest and the unrated', () => {
    expect(lowRated({ title: 'X' }, 3.5, { rating: 3.2 })).toBe(true);
    expect(lowRated({ title: 'X' }, 3.5, { rating: 3.5 })).toBe(false);
    expect(lowRated({ title: 'X', rating: 3.1 }, 3.5, null)).toBe(true);
    expect(lowRated({ title: 'X' }, 3.5, null)).toBe(false);
    expect(lowRated({ title: 'X' }, 0, { rating: 2 })).toBe(false);
  });
});
