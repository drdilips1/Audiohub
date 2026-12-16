// Discover's "Books in": another language's Audible store, keeping that language's titles.
import { describe, it, expect, vi } from 'vitest';

const urls = [];
const products = [
  { asin: 'A1', title: 'Der Schwarm', language: 'german', authors: [{ name: 'Frank Schätzing' }] },
  { asin: 'A2', title: 'Dune', language: 'english', authors: [{ name: 'Frank Herbert' }] },
  { asin: 'P1', title: 'Dune by Frank Herbert', content_type: 'Podcast', content_delivery_type: 'PodcastEpisode' },
  { asin: 'P2', title: 'Der Schwarm Podcast', content_delivery_type: 'PodcastParent' },
  // Offscript's episode: not typed as a podcast, no narrator, says so in its summary.
  { asin: 'P3', title: 'Dune by Frank Herbert', authors: [{ name: 'Bri & Alli' }], publisher_summary: 'Welcome to Offscript, the podcast where literature meets cinema.' },
  // A real book that mentions podcasts, with a narrator: kept.
  { asin: 'A3', title: 'Podcast Secrets', language: 'english', narrators: [{ name: 'Jane Roe' }], publisher_summary: 'How to start a podcast.' },
];
vi.mock('../src/lib/http.js', () => ({ qs: (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null)).toString(), getJson: vi.fn(async (u) => (urls.push(u), { products })) }));
vi.mock('../src/lib/store.js', () => {
  const mem = (v) => ({ get: () => v, set: (x) => (v = x) });
  return { persisted: (k, v) => mem(v) };
});
const { audible, booksIn } = await import('../src/sources/catalogs.js');

describe('Books in', () => {
  it('English: audible.com, English titles only', async () => {
    const out = await audible.genre('Thriller');
    expect(urls.pop()).toMatch(/^https:\/\/api\.audible\.com\//);
    expect(out.map((b) => b.title)).toEqual(['Dune', 'Podcast Secrets']);
  });
  it('Deutsch: audible.de, German titles, links to audible.de', async () => {
    booksIn.set('de');
    const out = await audible.genre('Thriller');
    expect(urls.pop()).toMatch(/^https:\/\/api\.audible\.de\//);
    expect(out.map((b) => b.title)).toEqual(['Der Schwarm']);
    expect(out[0]).toMatchObject({ market: 'de', link: 'https://www.audible.de/pd/A1' });
    // Opening it asks the German store for its details.
    await audible.details(out[0]);
    expect(urls.pop()).toMatch(/^https:\/\/api\.audible\.de\/1\.0\/catalog\/products\/A1\?/);
  });
});

describe('real books only on recommendation shelves', async () => {
  const { realBook } = await import('../src/sources/catalogs.js');
  it('leaves out summaries, podcast episodes and short pieces', () => {
    expect(realBook({ title: 'The New Silk Roads by Peter Frankopan - Book Summary', duration: 4000, narrator: 'X' })).toBe(false);
    expect(realBook({ title: 'Building atomic habits with James Clear | ReThinking', duration: 2280 * 2, narrator: '' })).toBe(false);
    expect(realBook({ title: 'Offscript', description: 'Welcome to Offscript, the podcast where literature meets cinema.', duration: 6300 })).toBe(false);
    expect(realBook({ title: 'A Short Talk', duration: 600, narrator: 'Y' })).toBe(false);
  });
  it('keeps real books', () => {
    expect(realBook({ title: 'Summary Justice', duration: 30000, narrator: 'A' })).toBe(true);
    expect(realBook({ title: 'Atomic Habits', duration: 19800, narrator: 'James Clear' })).toBe(true);
    expect(realBook({ title: 'Sapiens' })).toBe(true); // no length known: kept
  });
});
