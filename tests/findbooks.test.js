// Find books: a pasted list read without AI, and a long page cut into pieces the AI can read.
import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/lib/store.js', () => ({ persisted: (k, v) => ({ get: () => v, set: () => {}, subscribe: () => () => {} }), library: { get: () => ({}) }, progress: { get: () => ({}) } }));
vi.mock('../src/lib/downloads.js', () => ({ downloads: { get: () => ({}) } }));
vi.mock('../src/sources/local.js', () => ({ localCfg: { get: () => ({}) } }));
vi.mock('../src/lib/http.js', () => ({ getJson: vi.fn(), getText: vi.fn(), qs: () => '' }));
vi.mock('../src/lib/ai.js', () => ({ askAi: vi.fn(), askAiImage: vi.fn(), aiReady: () => false, canSeeImages: () => false, parseJson: JSON.parse }));
const { booksInList, textPieces, booksInText, pageBooks, linkTitle } = await import('../src/lib/findbooks.js');
const http = await import('../src/lib/http.js');

describe('booksInList (a list pasted from notes or a message)', () => {
  it('reads "by", dashes and numbering', () => {
    const got = booksInList('1. Atomic Habits by James Clear\n2) Dune – Frank Herbert\n- Educated');
    expect(got.map((b) => [b.title, b.author])).toEqual([
      ['Atomic Habits', 'James Clear'],
      ['Dune', 'Frank Herbert'],
      ['Educated', ''],
    ]);
  });
});

describe('textPieces (a long "100 best books" page)', () => {
  it('a short text stays whole', () => {
    expect(textPieces('Atomic Habits. Dune.')).toEqual(['Atomic Habits. Dune.']);
  });
  it('a long one is read in overlapping pieces, all of it, at most 12', () => {
    const text = 'A book worth reading. '.repeat(3000); // ~66,000 characters
    const parts = textPieces(text);
    expect(parts.length).toBeGreaterThan(4);
    expect(parts.length).toBeLessThanOrEqual(12);
    expect(parts.at(-1).endsWith(text.slice(-30))).toBe(true);
    expect(parts.every((p) => p.length <= 14000)).toBe(true);
  });
});

describe('a shared link (without AI)', () => {
  it('never gives back the link itself as a book', async () => {
    http.getText.mockResolvedValueOnce('<html><head><title>Best books</title></head><body><p>Our picks</p><li>Dune by Frank Herbert</li></body></html>');
    const r = await booksInText('Look at this https://example.com/best-books');
    expect(r.books.map((b) => b.title)).toEqual(['Dune']);
    expect(booksInList('https://example.com/x\nDune by Frank Herbert').map((b) => b.title)).toEqual(['Dune']);
  });
  it("reads the page's own book data (schema.org, og:title)", () => {
    const ld = '<script type="application/ld+json">{"@type":"Book","name":"Atomic Habits","author":{"@type":"Person","name":"James Clear"}}</script>';
    expect(pageBooks(ld)).toEqual([{ title: 'Atomic Habits', author: 'James Clear' }]);
    expect(pageBooks('<meta property="og:title" content="Dune by Frank Herbert | Goodreads">')).toEqual([{ title: 'Dune', author: 'Frank Herbert' }]);
  });
  it("a page that won't open: the words shared with it, else the link's own name", async () => {
    http.getText.mockRejectedValueOnce(new Error('HTTP 403'));
    expect((await booksInText('Educated by Tara Westover https://x.com/p/1')).books).toEqual([{ title: 'Educated', author: 'Tara Westover' }]);
    http.getText.mockRejectedValueOnce(new Error('HTTP 403'));
    expect((await booksInText('https://www.amazon.com/Atomic-Habits-James-Clear/dp/0735211299')).books[0].title).toBe('Atomic Habits James Clear');
    expect(linkTitle('https://www.goodreads.com/book/show/44767458-dune')).toBe('dune');
  });
});
