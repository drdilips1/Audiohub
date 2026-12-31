// On screen: films / series of a book from Wikidata, and your add-on's copies put in order.
import { describe, it, expect, vi } from 'vitest';
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'web' }, registerPlugin: () => ({}) }));
vi.mock('../src/lib/store.js', () => ({ addons: { get: () => [] }, settings: { get: () => ({}) }, persisted: (k, v) => { let x = v; return { get: () => x, set: (f) => (x = typeof f === 'function' ? f(x) : f), subscribe: () => () => {} }; } }));
vi.mock('../src/lib/http.js', () => ({ getJson: vi.fn() }));
import { parseAdaptations, adaptationQuery, filmsQuery, describe as tell, rankStreams, isAction, sameTitle, isRetelling, yourBooks, behindBook } from '../src/lib/onscreen.js';

const row = (imdb, year, label, inst = 'Q11424') => ({ imdb: { value: imdb }, year: { value: String(year) }, label: { value: label }, inst: { value: `http://www.wikidata.org/entity/${inst}` } });

describe('adaptations', () => {
  it('one per IMDb ID, oldest year, newest first; series marked', () => {
    const got = parseAdaptations({ results: { bindings: [row('tt0258068', 2003, 'The Quiet American'), row('tt0258068', 2002, 'The Quiet American'), row('tt0052106', 1958, 'The Quiet American'), row('tt1234567', 2020, 'Some Series', 'Q5398426'), { imdb: { value: 'nm123' } }] } });
    expect(got.map((f) => [f.imdb, f.year, f.type])).toEqual([
      ['tt1234567', 2020, 'series'],
      ['tt0258068', 2002, 'movie'],
      ['tt0052106', 1958, 'movie'],
    ]);
  });
  it('same name: articles, accents and punctuation aside', () => {
    expect(sameTitle('Game of Thrones', 'A Game of Thrones')).toBe(true);
    expect(sameTitle('Shōgun', 'Shogun')).toBe(true);
    expect(sameTitle('Pride & Prejudice', 'Pride and Prejudice')).toBe(true);
    expect(sameTitle('Game of Thrones: The Last Watch', 'A Game of Thrones')).toBe(false);
    expect(sameTitle('', '')).toBe(false);
  });
  it("films of the book's series only as TV series when the book has its own", () => {
    const r = (imdb, how, inst = 'Q11424') => ({ imdb: { value: imdb }, how: { value: how }, year: { value: '2001' }, label: { value: imdb }, inst: { value: `http://www.wikidata.org/entity/${inst}` } });
    expect(parseAdaptations({ results: { bindings: [r('tt1', 'b'), r('tt2', 's'), r('tt3', 's', 'Q5398426')] } }).map((f) => f.imdb)).toEqual(['tt1', 'tt3']);
    expect(parseAdaptations({ results: { bindings: [r('tt2', 's'), r('tt3', 's', 'Q5398426')] } }).map((f) => f.imdb)).toEqual(['tt2', 'tt3']);
  });
  it('the films query takes only entity ids', () => {
    const q = filmsQuery(['http://www.wikidata.org/entity/Q43361'], ['http://www.wikidata.org/entity/Q8337"}']);
    expect(q).toContain('(wd:Q43361 "b") (wd:Q8337 "s")');
  });
  it('quotes in a title cannot break the query', () => {
    const q = adaptationQuery('The "Best" Book', 'O"Brien');
    expect(q).toContain('"The \\"Best\\" Book"@en');
    expect(q).toContain('o\\"brien');
  });
});

describe('streams', () => {
  it('reads quality, size and whether it is ready', () => {
    const d = tell({ name: '[TB+] Torrentio\n1080p', title: 'The.Quiet.American.2002.1080p.BluRay.x265\n💾 8.2 GB', url: 'https://x/y.mkv' });
    expect(d).toMatchObject({ quality: '1080p', size: '8.2 GB', ready: true, kind: 'BluRay', where: 'TorBox' });
    expect(d.extra).toContain('HEVC');
    expect(tell({ name: '[RD download] Torrentio 4k', title: '31 GB', url: 'https://x' }).ready).toBe(false);
    expect(tell({ name: 'Torrentio', infoHash: 'abc' })).toMatchObject({ ready: false, torrent: true });
  });
  it("the owner's fixed order: Comet TB 1080, 720, AIOStreams TB 1080, 720, then the same for RD; not ready last", () => {
    const st = (addon, svc, q, url) => ({ addon, name: `[${svc}⚡] ${addon} ${q}`, title: `Film ${q}`, url });
    const r = rankStreams([
      st('Torrentio', 'TB', '1080p', 'other'),
      st('AIOStreams', 'RD', '720p', 'aio-rd-720'),
      st('Comet', 'RD', '1080p', 'comet-rd-1080'),
      st('AIOStreams', 'TB', '1080p', 'aio-tb-1080'),
      { addon: 'Comet', name: '[TB download] Comet 1080p', url: 'not-ready' },
      st('Comet', 'TB', '720p', 'comet-tb-720'),
      st('Comet', 'TB', '4k', 'comet-tb-4k'),
      st('AIOStreams', 'TB', '720p', 'aio-tb-720'),
      st('Comet', 'TB', '1080p', 'comet-tb-1080'),
      st('Comet', 'RD', '720p', 'comet-rd-720'),
      st('AIOStreams', 'RD', '1080p', 'aio-rd-1080'),
    ]);
    expect(r.map((x) => x.s.url)).toEqual(['comet-tb-1080', 'comet-tb-720', 'comet-tb-4k', 'aio-tb-1080', 'aio-tb-720', 'other', 'comet-rd-1080', 'comet-rd-720', 'aio-rd-1080', 'aio-rd-720', 'not-ready']);
    expect(r[0].top).toBe(true);
    expect(r[1].top).toBe(false);
  });
  it('10 GB and over after the smaller copies (a big 1080p remux after a 720p)', () => {
    const r = rankStreams([
      { addon: 'Comet', name: '[TB⚡] Comet 1080p', title: 'Film.1080p.REMUX\n💾 24.5 GB', url: 'remux' },
      { addon: 'Comet', name: '[TB⚡] Comet 720p', title: 'Film.720p\n💾 3 GB', url: 'small-720' },
      { addon: 'Comet', name: '[TB⚡] Comet 1080p', behaviorHints: { videoSize: 9 * 1024 ** 3 }, url: 'nine-gb' },
      { addon: 'Comet', name: '[RD⚡] Comet 1080p', title: '800 MB', url: 'rd-small' },
    ]);
    expect(r.map((x) => x.s.url)).toEqual(['nine-gb', 'small-720', 'rd-small', 'remux']);
    expect(r[0].d.size).toBe('9.0 GB');
    expect(r.find((x) => x.s.url === 'remux').top).toBe(false);
  });
  it('a "sync library" button is not a film', () => {
    expect(isAction({ name: '[TB] Comet', description: 'Sync debrid account library now', url: 'https://c/sync' })).toBe(true);
    expect(isAction({ name: 'Torrentio 1080p', title: 'Film.2021.1080p', url: 'https://x' })).toBe(false);
  });
});

describe('timeline, Watchroom, Discover', () => {
  it('retellings: the name does not carry the book title', () => {
    expect(isRetelling('Bride & Prejudice', 'Pride and Prejudice')).toBe(true);
    expect(isRetelling('Lost in Austen', 'Pride and Prejudice')).toBe(true);
    expect(isRetelling('Pride & Prejudice', 'Pride and Prejudice')).toBe(false);
    expect(isRetelling('Dune: Part Two', 'Dune')).toBe(false);
    expect(isRetelling('The Lord of the Rings: The Fellowship of the Ring', 'The Fellowship of the Ring')).toBe(false);
  });
  it('your books: finished or started, newest first, with an author', () => {
    const b = (t, a = 'X') => ({ title: t, author: a, uid: t });
    const got = yourBooks({
      a: { book: b('Old'), finished: true, updatedAt: 1 },
      b: { book: b('New'), percent: 0.4, updatedAt: 3 },
      c: { book: b('Barely'), percent: 0.01, updatedAt: 4 },
      d: { book: b('No author', ''), finished: true, updatedAt: 5 },
    });
    expect(got.map((x) => x.book.title)).toEqual(['New', 'Old']);
    expect(got[1].finished).toBe(true);
  });
  it('a book behind a film opens like any book', () => {
    expect(behindBook({ title: 'The Godfather', author: 'Mario Puzo' })).toMatchObject({ uid: 'want:the godfather', kind: 'discover', title: 'The Godfather', author: 'Mario Puzo' });
  });
});
