// Goodreads shelves: the feed key is read from your public shelf page (Goodreads answers 404 to a
// feed asked for by profile number alone).
import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/lib/store.js', () => ({ goodreads: { get: () => ({}), set: () => {} } }));
vi.mock('../src/lib/http.js', () => ({ getJson: vi.fn(), getText: vi.fn(), qs: () => '', clearHttpCache: () => {}, BROWSER_HEADERS: {} }));
const { keyFromShelfPage, parseProfile } = await import('../src/sources/goodreads.js');

describe('keyFromShelfPage', () => {
  it('finds the key in the RSS link, however the page writes it', () => {
    expect(keyFromShelfPage('<a href="https://www.goodreads.com/review/list_rss/16459396?key=Ab12_cD-9&amp;shelf=read">RSS</a>', '16459396')).toBe('Ab12_cD-9');
    expect(keyFromShelfPage('<a href="/review/list_rss/16459396?shelf=read&key=XyZ987">', '16459396')).toBe('XyZ987');
  });
  it('nothing from another person’s link or a page without one', () => {
    expect(keyFromShelfPage('<a href="/review/list_rss/111?key=nope">', '16459396')).toBe('');
    expect(keyFromShelfPage('<html><title>Sign in</title></html>', '16459396')).toBe('');
  });
  it('a pasted RSS link keeps its key', () => {
    expect(parseProfile('https://www.goodreads.com/review/list_rss/16459396?key=Ab12&shelf=read')).toEqual({ userId: '16459396', key: 'Ab12' });
  });
});
