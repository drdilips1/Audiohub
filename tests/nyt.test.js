import { describe, it, expect } from 'vitest';
import { titleCase, nytBook } from '../src/lib/nyt.js';
import { mergeLists } from '../src/lib/toplists.js';

describe('NYT best sellers', () => {
  it('turns capitals into a title', () => {
    expect(titleCase('THE WOMEN')).toBe('The Women');
    expect(titleCase('A COURT OF THORNS AND ROSES')).toBe('A Court of Thorns and Roses');
    expect(titleCase("THE HOUSEMAID'S SECRET")).toBe("The Housemaid's Secret");
  });
  it('an entry becomes a book with rank, weeks and cover', () => {
    const b = nytBook({ rank: 2, title: 'JAMES', author: 'Percival Everett', book_image: 'https://x/y.jpg', weeks_on_list: 30, description: 'd' });
    expect(b).toMatchObject({ title: 'James', author: 'Percival Everett', rank: 2, weeks: 30, cover: 'https://x/y.jpg', source: 'top' });
    expect(b.uid).toBe('top:james~everett');
  });
});

describe('lists updated without an app update', () => {
  const own = [
    { id: 'a', title: 'A', items: ['X|Y|2000'] },
    { id: 'b', title: 'B', items: ['P|Q|1999'] },
  ];
  it('a newer list replaces the same id; new lists are added; broken ones ignored', () => {
    const out = mergeLists(own, [{ id: 'b', title: 'B2', items: ['N|M|2026', 'P|Q|1999'] }, { id: 'c', title: 'C', items: ['Z|W|2026'] }, { id: 'd', title: 'D', items: [] }, { title: 'no id', items: ['a|b'] }]);
    expect(out.map((l) => l.id)).toEqual(['a', 'b', 'c']);
    expect(out[1].title).toBe('B2');
  });
  it('nothing fetched: the app’s own lists', () => {
    expect(mergeLists(own, undefined)).toEqual(own);
  });
});
