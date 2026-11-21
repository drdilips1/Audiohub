// Find books: a pasted list read without AI, and a long page cut into pieces the AI can read.
import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/lib/store.js', () => ({ persisted: (k, v) => ({ get: () => v, set: () => {}, subscribe: () => () => {} }), library: { get: () => ({}) }, progress: { get: () => ({}) } }));
vi.mock('../src/lib/downloads.js', () => ({ downloads: { get: () => ({}) } }));
vi.mock('../src/sources/local.js', () => ({ localCfg: { get: () => ({}) } }));
vi.mock('../src/lib/http.js', () => ({ getJson: vi.fn(), getText: vi.fn(), qs: () => '' }));
vi.mock('../src/lib/ai.js', () => ({ askAi: vi.fn(), askAiImage: vi.fn(), aiReady: () => false, canSeeImages: () => false, parseJson: JSON.parse }));
const { booksInList, textPieces } = await import('../src/lib/findbooks.js');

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
