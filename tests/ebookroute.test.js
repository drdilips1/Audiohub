// Which ebooks the reader downloads as an EPUB / PDF (clouds, sources, the phone) and which it
// loads as a free library book. A Premiumize EPUB once went the library way: a blank page at 0%.
import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/sources/debrid.js', () => ({ details: vi.fn() }));
vi.mock('../src/lib/http.js', () => ({ getBytes: vi.fn() }));
vi.mock('../src/lib/store.js', () => ({ persisted: (k, v) => ({ get: () => v, set: () => {}, subscribe: () => () => {} }), summarize: (b) => b, progress: { get: () => ({}) } }));
vi.mock('../src/lib/tts.js', () => ({ textBlocks: vi.fn(), speakable: vi.fn() }));
const { isCloudEbook } = await import('../src/lib/epub.js');

describe('isCloudEbook', () => {
  it('every cloud and Easynews ebook is downloaded, not looked up as a library book', () => {
    for (const p of ['tb:t:1', 'rd:abc', 'ad:5', 'pm:f-abc', 'dl:x', 'en:atomic habits', 'src:k', 'loc:f-1']) expect(isCloudEbook({ uid: `${p}#ebook` })).toBe(true);
  });
  it('a free library book, or a cloud audiobook, is not', () => {
    expect(isCloudEbook({ uid: 'gb:1342' })).toBe(false);
    expect(isCloudEbook({ uid: 'pm:f-abc' })).toBe(false);
  });
});
