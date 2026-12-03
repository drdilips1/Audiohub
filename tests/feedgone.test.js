import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/sources/podcasts.js', () => ({}));
vi.mock('../src/lib/nav.js', () => ({ nav: {} }));
vi.mock('../src/components/common.jsx', () => ({ toast: () => {} }));
const { feedGone, likelyMoves } = await import('../src/components/feed-gone.jsx');

describe('podcast feed gone', () => {
  it('tells a gone feed from other errors', () => {
    expect(feedGone('HTTP 404 — 404 Not Found')).toBe(true);
    expect(feedGone('HTTP 410 Gone')).toBe(true);
    expect(feedGone('Failed to fetch')).toBe(false);
  });
  it('finds the same show under a new address', () => {
    const show = { title: 'OSHOISOME', feedUrl: 'https://old/feed' };
    const r = likelyMoves(show, [
      { title: 'Oshoisome', feedUrl: 'https://new/feed' },
      { title: 'OSHOISOME', feedUrl: 'https://old/feed' },
      { title: 'Something else', feedUrl: 'https://x/feed' },
    ]);
    expect(r.map((x) => x.feedUrl)).toEqual(['https://new/feed']);
  });
});
