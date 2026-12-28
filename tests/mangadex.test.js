import { describe, it, expect } from 'vitest';
import { readFeed, readPages } from '../src/sources/mangadex.js';
import { issueList, pageList } from '../src/lib/comics.js';

describe('MangaDex', () => {
  it('feed → one chapter per number, external and empty ones left out, in the reader’s list', () => {
    const d = readFeed({
      data: [
        { id: 'c3', attributes: { chapter: '3', title: 'Dawn', pages: 20 } },
        { id: 'c3b', attributes: { chapter: '3', pages: 20 } },
        { id: 'c2', attributes: { chapter: '2', pages: 0 } },
        { id: 'c1', attributes: { chapter: '1', pages: 18, externalUrl: 'https://x' } },
        { id: 'c0', attributes: { chapter: '0.5', pages: 5 } },
      ],
    });
    const list = issueList(d);
    expect(list.map((c) => c.title)).toEqual(['Chapter 3 · Dawn', 'Chapter 0.5']);
    expect(list[0].pagesUrl).toBe('https://api.mangadex.org/at-home/server/c3');
  });
  it('at-home → picture links (data-saver)', () => {
    const p = readPages({ baseUrl: 'https://s.mangadex.network', chapter: { hash: 'h', data: ['1.png'], dataSaver: ['1.jpg', '2.jpg'] } });
    expect(pageList(p)).toEqual(['https://s.mangadex.network/data-saver/h/1.jpg', 'https://s.mangadex.network/data-saver/h/2.jpg']);
    expect(readPages({})).toEqual({ pages: [] });
  });
});
