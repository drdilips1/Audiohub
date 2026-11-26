import { describe, it, expect } from 'vitest';
import { shelfStatus, spreadStart, turnSpread, pagePrompt, recapPrompt, comicPage, seriesBook, chapterIndex, seriesPercent, pageList, isComicBook, comicPages, isComicArchive, accessInfo, webSearches, issueList, turnPage, resumePage } from '../src/lib/comics.js';

describe('comicPages', () => {
  it('orders pages like a person would and skips Mac leftovers', () => {
    const names = ['Batman 057/page 10.jpg', 'Batman 057/page 2.jpg', '__MACOSX/Batman 057/._page 1.jpg', 'Batman 057/page 1.jpg', 'ComicInfo.xml', 'Batman 057/._page 3.jpg'];
    expect(comicPages(names)).toEqual(['Batman 057/page 1.jpg', 'Batman 057/page 2.jpg', 'Batman 057/page 10.jpg']);
  });
  it('tells a comic zip from an EPUB', () => {
    expect(isComicArchive(['01.png', '02.png'])).toBe(true);
    expect(isComicArchive(['mimetype', 'META-INF/container.xml', 'OEBPS/cover.jpg'])).toBe(false);
    expect(isComicArchive(['readme.txt'])).toBe(false);
  });
});

describe('isComicBook', () => {
  it('puts CBZs and books from comics sources on the Comics shelf, not ebooks', () => {
    expect(isComicBook({ uid: 'loc:1#ebook', ebookFormat: 'CBZ' })).toBe(true);
    expect(isComicBook({ uid: 'src:2#ebook', ebookFormat: 'PDF', comic: true })).toBe(true);
    expect(isComicBook({ uid: 'src:3#ebook' }, { 'src:3#ebook': { format: 'CBZ' } })).toBe(true);
    expect(isComicBook({ uid: 'loc:4#ebook', ebookFormat: 'EPUB' })).toBe(false);
    expect(isComicBook(null)).toBe(false);
  });
});

describe('accessInfo', () => {
  it('names the kinds of access, and nothing when the source did not say', () => {
    expect(accessInfo('free').label).toBe('Free');
    expect(accessInfo('free_with_account').label).toBe('Free with account');
    expect(accessInfo('subscription').label).toBe('Subscription');
    expect(accessInfo('purchase').label).toBe('Paid');
    expect(accessInfo('unknown')).toBe(null);
    expect(accessInfo('')).toBe(null);
  });
});

describe('webSearches', () => {
  const manifest = {
    webSearch: [
      { name: 'GlobalComix', url: 'https://globalcomix.com/search?q={TITLE}' },
      { name: 'Comics Plus', url: '{library_link}', needs: 'library_link' },
      { name: 'Sneaky', url: 'javascript:alert(1)' },
    ],
  };
  it('fills the title and your own link (kept on this phone)', () => {
    const [gc, cp] = webSearches(manifest, { library_link: 'https://mylibrary.example/comics' }, 'Batman: Year One');
    expect(gc.url).toBe('https://globalcomix.com/search?q=Batman%3A%20Year%20One');
    expect(cp.url).toBe('https://mylibrary.example/comics');
  });
  it('has no link when your detail is missing, and never opens anything but web pages', () => {
    const [, cp, sneaky] = webSearches(manifest, {}, 'Batman');
    expect(cp.url).toBe(null);
    expect(cp.missing).toBe(true);
    expect(sneaky.url).toBe(null);
  });
  it('uses the last link when two were pasted together', () => {
    const [, cp] = webSearches(manifest, { library_link: 'https://audiohub-comics.example/manifest.jsonhttps://mylibrary.example/' }, 'x');
    expect(cp.url).toBe('https://mylibrary.example/');
  });
  it('tells a title search from a site home (shown only in the addon settings)', () => {
    const [gc, cp] = webSearches(manifest, { library_link: 'https://mylibrary.example/comics' }, 'Batman');
    expect(gc.searches).toBe(true);
    expect(cp.searches).toBe(false);
  });
});

describe('issueList', () => {
  it('reads a series’ issues and keeps only ones with a web link', () => {
    const list = issueList(
      {
        issues: [
          { title: 'Batman #162', issue_number: '162', reading_url: 'https://readcomicsonline.ru/comic/batman-2016/162', access_type: 'free' },
          { title: 'Batman #162', issue_number: '162', reading_url: 'https://readcomicsonline.ru/comic/batman-2016/162' },
          { title: 'No link' },
          { title: 'Annual', issue_number: 'annual-1', reading_url: '/comic/batman-2016/annual-1', download_available: true, download_options_url: '/api/x' },
        ],
      },
      'https://readcomicsonline.ru/'
    );
    expect(list.map((i) => i.number)).toEqual(['162', 'annual-1']);
    expect(list[1].url).toBe('https://readcomicsonline.ru/comic/batman-2016/annual-1');
    expect(list[1].downloadsUrl).toBe('https://readcomicsonline.ru/api/x');
    expect(list[0].downloadsUrl).toBe('');
  });
});

describe('turnPage', () => {
  it('goes forward on the right, back on the left, and stays inside the book', () => {
    expect(turnPage(0, 10, 'right')).toBe(1);
    expect(turnPage(0, 10, 'left')).toBe(0);
    expect(turnPage(9, 10, 'right')).toBe(9);
  });
  it('right to left (manga): the left side goes forward', () => {
    expect(turnPage(3, 10, 'left', true)).toBe(4);
    expect(turnPage(3, 10, 'right', true)).toBe(2);
  });
  it('resumes at the saved page, never past the end', () => {
    expect(resumePage({ comicPage: 12 }, 32)).toBe(12);
    expect(resumePage({ comicPage: 50 }, 32)).toBe(31);
    expect(resumePage(null, 32)).toBe(0);
  });
});

describe('online chapters', () => {
  it('keeps only web links to pages', () => {
    expect(pageList({ pages: ['https://a/1.png', 'javascript:x', 5, 'http://a/2.jpg'] })).toEqual(['https://a/1.png', 'http://a/2.jpg']);
    expect(pageList(null)).toEqual([]);
  });
});

describe('a series as one book', () => {
  const list = [{ pagesUrl: 'c3' }, { pagesUrl: 'c2' }, { pagesUrl: 'c1' }]; // newest first
  it('is one book per series, the same every time', () => {
    const a = seriesBook({ title: 'Solo Leveling', issuesUrl: 'https://w.example/series?id=S1', direction: 'vertical' });
    expect(a.uid).toBe(seriesBook({ title: 'x', issuesUrl: 'https://w.example/series?id=S1' }).uid);
    expect(a).toMatchObject({ comic: true, kind: 'text', ebookFormat: 'SERIES', ebookUrl: 'https://w.example/series?id=S1', direction: 'vertical' });
  });
  it('opens the chapter asked for, else yours, else chapter 1', () => {
    expect(chapterIndex(list, { want: 'c2', saved: 'c3' })).toBe(1);
    expect(chapterIndex(list, { saved: 'c3' })).toBe(0);
    expect(chapterIndex(list, {})).toBe(2);
    expect(chapterIndex(list, { want: 'gone' })).toBe(2);
    expect(chapterIndex([], {})).toBe(0);
  });
  it('counts progress through the whole series', () => {
    expect(seriesPercent(2, 3, 0, 10)).toBe(0);
    expect(seriesPercent(1, 3, 0, 10)).toBeCloseTo(1 / 3);
    expect(seriesPercent(0, 3, 9, 10)).toBe(1);
  });
});

describe('comicPage', () => {
  it('makes a comic result a page of its own, the same each time', () => {
    const r = { link: 'https://getcomics.org/dc/batman-2026-annual-1-2026/', title: 'Batman 2026 Annual #1 (2026)', publisher: 'DC', cover: 'https://x/c.jpg', year: '2026', blurb: 'The Minotaur…', size: 133169152 };
    const p = comicPage(r);
    expect(p).toMatchObject({ kind: 'discover', comic: true, title: r.title, author: 'DC', cover: r.cover, year: '2026', description: 'The Minotaur…', size: 133169152 });
    expect(p.uid).toBe(comicPage({ ...r, title: 'other' }).uid);
  });
});

describe('the Comics shelf', () => {
  it('sorts comics into reading, plan to read, on hold and completed', () => {
    expect(shelfStatus({ mark: { comicPage: 4 } })).toBe('reading');
    expect(shelfStatus({ mark: { comicChapter: 'c2', comicPage: 0 } })).toBe('reading');
    expect(shelfStatus({ later: true })).toBe('plan');
    expect(shelfStatus({ mark: { comicPage: 4 }, status: 'hold' })).toBe('hold');
    expect(shelfStatus({ mark: { finished: true } })).toBe('completed');
    expect(shelfStatus({})).toBe('');
  });
});

describe('double-page spreads', () => {
  it('keeps the cover alone, then pairs', () => {
    expect([0, 1, 2, 3, 4].map(spreadStart)).toEqual([0, 1, 1, 3, 3]);
  });
  it('turns a spread at a time, and says when a chapter ends', () => {
    expect(turnSpread(0, 10, 'right')).toBe(1);
    expect(turnSpread(1, 10, 'right')).toBe(3);
    expect(turnSpread(4, 10, 'left')).toBe(1);
    expect(turnSpread(1, 10, 'left')).toBe(0);
    expect(turnSpread(9, 10, 'right')).toBe(-1);
    expect(turnSpread(0, 10, 'left')).toBe(-1);
    expect(turnSpread(1, 10, 'left', true)).toBe(3); // manga: left goes forward
  });
});

describe('asking the AI about a page', () => {
  it('stays spoiler-safe and says where the reader is', () => {
    const p = pagePrompt('translate', { title: 'One Piece', where: 'Chapter 1075, page 4' });
    expect(p).toMatch(/Translate every speech bubble/);
    expect(p).toMatch(/Chapter 1075, page 4/);
    expect(p).toMatch(/never mention events, reveals or characters from later/);
    expect(pagePrompt('x', { question: 'Why is he crying?' })).toMatch(/Why is he crying\?/);
  });
  it('recaps only up to the chapter, with what the reader noted', () => {
    const p = recapPrompt({ title: 'Solo Leveling', upTo: 'Chapter 42', notes: ['Jinwoo levels up'] });
    expect(p).toMatch(/up to and including Chapter 42/);
    expect(p).toMatch(/nothing later/);
    expect(p).toMatch(/Jinwoo levels up/);
  });
});
