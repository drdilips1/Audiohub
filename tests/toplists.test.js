import { describe, it, expect } from 'vitest';
import { LISTS } from '../src/lib/toplists-data.js';
import { bookOf, booksOf, tagsOf, statusMap, titleKey, builderQuery, builderPick } from '../src/lib/toplists.js';

describe('top lists data', () => {
  it('every line has a title, an author and a year', () => {
    for (const l of LISTS)
      for (const line of l.items) {
        const [t, a, y] = line.split('|');
        expect(t, `${l.id}: ${line}`).toBeTruthy();
        expect(a, `${l.id}: ${line}`).toBeTruthy();
        expect(y, `${l.id}: ${line}`).toMatch(/^\d{4}$/);
      }
  });
  it('top-100 lists: at most 100 books (ranked ones exactly 100), no repeats', () => {
    for (const l of LISTS.filter((x) => x.kind !== 'prize')) {
      expect(l.items.length, l.id).toBeLessThanOrEqual(101); // TIME's fantasy list has 101
      if (l.ranked || l.id === 'time100' || l.id === 'time-nonfiction') expect(l.items.length, l.id).toBe(100);
      expect(new Set(l.items.map((x) => x.split('|')[0] + x.split('|')[1])).size, l.id).toBe(l.items.length);
    }
  });
  it('prize lists run newest first', () => {
    for (const l of LISTS.filter((x) => x.kind === 'prize')) {
      const ys = l.items.map((x) => Number(x.split('|')[2]));
      expect(ys, l.id).toEqual([...ys].sort((a, b) => b - a));
    }
  });
  it('list ids are unique', () => {
    expect(new Set(LISTS.map((l) => l.id)).size).toBe(LISTS.length);
  });
});

describe('top list books', () => {
  const ml = LISTS.find((l) => l.id === 'ml-novels');
  const booker = LISTS.find((l) => l.id === 'booker');
  it('ranked lists number their books; prize books carry the award year', () => {
    const b = booksOf(ml)[0];
    expect(b).toMatchObject({ title: 'Ulysses', author: 'James Joyce', year: '1922', rank: 1, source: 'top' });
    const p = bookOf(booker.items[0], booker, 0);
    expect(p.rank).toBe(0);
    expect(p.prizeYear).toMatch(/^\d{4}$/);
    expect(p.year).toBe('');
  });
  it('the same book on two lists gets the same id', () => {
    const time = LISTS.find((l) => l.id === 'time100');
    const a = booksOf(time).find((b) => b.title === 'The Great Gatsby');
    const b = booksOf(ml).find((x) => x.title === 'The Great Gatsby');
    expect(a.uid).toBe(b.uid);
  });
  it('tags: fiction / nonfiction / prize / sci-fi', () => {
    expect([...tagsOf(LISTS.find((l) => l.id === 'hugo'))].sort()).toEqual(['fiction', 'prize', 'scifi']);
    expect(tagsOf(LISTS.find((l) => l.id === 'pulitzer-nonfiction')).has('nonfiction')).toBe(true);
    expect(tagsOf(LISTS.find((l) => l.id === 'ml-nonfiction')).has('fiction')).toBe(false);
  });
});

describe('where you are with a book', () => {
  it('finished or read elsewhere beats started beats yours', () => {
    const m = statusMap({
      library: { a: { title: 'Dune' }, b: { title: 'Beloved' } },
      progress: { x: { book: { title: 'Dune' }, finished: false }, y: { book: { title: 'Beloved' }, finished: true } },
      alreadyRead: { k: { title: 'Lolita' } },
    });
    expect(m.get(titleKey({ title: 'Dune' }))).toBe('started');
    expect(m.get(titleKey({ title: 'Beloved' }))).toBe('read');
    expect(m.get(titleKey({ title: 'Lolita' }))).toBe('read');
  });
});

describe('best rated by genre & years', () => {
  it('asks Open Library by subject, years and rating', () => {
    const u = decodeURIComponent(builderQuery('fantasy', '2010-2019').replace(/\+/g, ' '));
    expect(u).toContain('subject:"fantasy"');
    expect(u).toContain('first_publish_year:[2010 TO 2019]');
    expect(u).toContain('sort=rating');
    expect(decodeURIComponent(builderQuery('history', ''))).not.toContain('first_publish_year:[');
  });
  it('keeps well-rated books with enough ratings, in order', () => {
    const docs = [
      { key: '/works/A', title: 'A', ratings_average: 4.6, ratings_count: 120, author_name: ['X'] },
      { key: '/works/B', title: 'B', ratings_average: 4.8, ratings_count: 3 },
      { key: '/works/C', title: 'C', ratings_average: 3.9, ratings_count: 400 },
      { key: '/works/D', title: 'D', ratings_average: 4.2, ratings_count: 90, cover_i: 7 },
    ];
    const out = builderPick(docs, 4);
    expect(out.map((b) => b.title)).toEqual(['A', 'D']);
    expect(out[0]).toMatchObject({ uid: 'ol:A', source: 'ol', rank: 1 });
    expect(out[1].cover).toContain('/7-L.jpg');
  });
});
