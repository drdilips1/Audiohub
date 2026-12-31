// Audiobookshelf: the whole library, page by page (it stopped at 500 — a library of 800 showed 500).
import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/lib/store.js', () => ({ abs: { get: () => ({}) }, persisted: (k, v) => ({ get: () => v, set: () => {}, subscribe: () => () => {} }) }));
vi.mock('../src/lib/http.js', () => ({ getJson: vi.fn(), sendJson: vi.fn(), qs: () => '', cleanUrl: (u) => u }));

describe('allPages', () => {
  it('keeps asking until every book is in', async () => {
    const { allPages } = await import('../src/sources/audiobookshelf.js');
    const books = Array.from({ length: 812 }, (_, i) => i);
    const pages = [];
    const got = await allPages(async (page) => (pages.push(page), { results: books.slice(page * 500, page * 500 + 500), total: 812 }));
    expect(got.length).toBe(812);
    expect(pages).toEqual([0, 1]);
  });
  it('one short page is the end', async () => {
    const { allPages } = await import('../src/sources/audiobookshelf.js');
    const got = await allPages(async () => ({ results: [1, 2, 3] }));
    expect(got).toEqual([1, 2, 3]);
  });
  it('a later page failing keeps the books already in (tried once more first)', async () => {
    const { allPages } = await import('../src/sources/audiobookshelf.js');
    let calls = 0;
    const got = await allPages(async (page) => {
      calls++;
      if (page === 1) throw new Error('Timed out');
      return { results: Array.from({ length: 500 }, (_, i) => i), total: 900 };
    });
    expect(got.length).toBe(500);
    expect(got.partial).toBe(true);
    expect(calls).toBe(3);
  });
});

// A .vtt / .srt next to the audiobook on the server: the player's transcript, timed from the book's start.
describe('transcriptOf', () => {
  it('finds the transcript in the book folder, VTT first', async () => {
    const { transcriptOf } = await import('../src/sources/audiobookshelf.js');
    const li = { id: 'li1', libraryFiles: [
      { ino: '1', metadata: { ext: '.m4b' } },
      { ino: '2', metadata: { ext: '.srt' } },
      { ino: '3', metadata: { ext: '.VTT' } },
    ] };
    const t = transcriptOf(li).transcript;
    expect(t.url).toContain('/api/items/li1/file/3');
    expect(t.type).toBe('text/vtt');
    expect(t.global).toBe(true);
  });
  it('nothing when the folder has no transcript', async () => {
    const { transcriptOf } = await import('../src/sources/audiobookshelf.js');
    expect(transcriptOf({ id: 'x', libraryFiles: [{ ino: '1', metadata: { ext: '.mp3' } }] })).toEqual({});
    expect(transcriptOf({ id: 'x' })).toEqual({});
  });
});
