import { describe, it, expect, vi } from 'vitest';
const LINK = 'http://my-pc:8686/secret';
const item = { hash: 'a'.repeat(40), name: 'Author - Book', progress: 1, state: 'stalledUP', ready: true, addedAt: 1, files: [{ name: 'Book/01 Part.mp3', size: 9 }] };
const calls = [];
vi.mock('../src/lib/store.js', () => ({ debrid: { get: () => ({ mydebrid: LINK + '/' }) } }));
vi.mock('../src/lib/edition.js', () => ({ STORE: false }));
vi.mock('../src/lib/mime.js', () => ({ mimeFor: () => 'audio/mpeg' }));
vi.mock('../src/sources/debrid.js', () => ({
  cleanTitle: (s) => s,
  splitAuthor: (s) => ({ author: s.split(' - ')[0], title: s.split(' - ')[1] || s }),
  audioFormat: () => '',
  looksLikeVideo: () => false,
  EBOOK: /\.(epub|pdf)$/i,
}));
vi.mock('../src/lib/http.js', () => ({
  qs: (o) => new URLSearchParams(o).toString(),
  getJson: async (url) => {
    calls.push(url);
    if (url.endsWith('/api/me')) return { name: 'My debrid' };
    if (url.endsWith('/api/list')) return [item, { ...item, hash: 'b'.repeat(40), ready: false, files: [] }];
    if (url.includes('/api/item/')) return item;
    throw new Error('unexpected ' + url);
  },
  sendForm: async (url, method, params) => {
    calls.push(`${method} ${url} ${params.magnet}`);
    return { hash: item.hash };
  },
}));
const m = await import('../src/sources/moredebrid.js');

describe('My debrid', () => {
  it('is a service in the full edition', () => {
    expect(m.MORE.mydebrid.source).toBe('my');
  });
  it('checks the link', async () => {
    expect(await m.verifyMore('mydebrid', LINK)).toBe('My debrid');
    await expect(m.verifyMore('mydebrid', 'just-a-key')).rejects.toThrow(/whole link/);
  });
  it('lists finished downloads with streaming links', async () => {
    const books = await m.moreLibrary('mydebrid');
    expect(books).toHaveLength(1);
    expect(books[0]).toMatchObject({ uid: 'my:' + item.hash, title: 'Book', author: 'Author' });
    const d = await m.moreDetails(books[0]);
    expect(await d.tracks[0].resolve()).toBe(`${LINK}/files/${item.hash}/Book/01%20Part.mp3`);
  });
  it('adds a magnet and plays it when it is there', async () => {
    const b = await m.morePrepare('mydebrid', 'magnet:?xt=urn:btih:' + 'A'.repeat(40), 'A'.repeat(40), 'Book');
    expect(b.uid).toBe('my:' + item.hash);
    expect(calls.some((c) => c.startsWith(`POST ${LINK}/api/add magnet:`))).toBe(true);
  });
  it('says which downloads are ready (for the result chips)', async () => {
    const st = await m.myStatus();
    expect(st).toEqual([
      { hash: 'a'.repeat(40), ready: true, progress: 1, state: 'stalledUP' },
      { hash: 'b'.repeat(40), ready: false, progress: 1, state: 'stalledUP' },
    ]);
  });
});
