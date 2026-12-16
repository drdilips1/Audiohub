// Discover's "Books in": another language's Audible store, keeping that language's titles.
import { describe, it, expect, vi } from 'vitest';

const urls = [];
const products = [
  { asin: 'A1', title: 'Der Schwarm', language: 'german', authors: [{ name: 'Frank Schätzing' }] },
  { asin: 'A2', title: 'Dune', language: 'english', authors: [{ name: 'Frank Herbert' }] },
  { asin: 'P1', title: 'Dune by Frank Herbert', content_type: 'Podcast', content_delivery_type: 'PodcastEpisode' },
  { asin: 'P2', title: 'Der Schwarm Podcast', content_delivery_type: 'PodcastParent' },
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
    expect(out.map((b) => b.title)).toEqual(['Dune']);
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
