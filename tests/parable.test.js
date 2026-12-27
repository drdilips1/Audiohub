// Parable (Free to stream): its search and book answers become app books with one seekable file and
// chapters; a mirror that doesn't answer is skipped for the next.
import { describe, it, expect, vi } from 'vitest';

const calls = [];
vi.mock('../src/lib/http.js', () => ({
  getJson: async (url) => {
    calls.push(url);
    if (url.startsWith('https://252537486.xyz')) throw new Error('down');
    if (url.includes('/api/search')) return { total: 1, books: [{ id: '3410809', title: 'Chapterhouse Dune (Dune Chronicles 06)', author: 'Frank Herbert', narrator: 'Simon Vance', duration: 60141.8, cover: '/api/cover/3410809', audio: '/api/audio/3410809' }] };
    return { book: { id: '3410809', title: 'Chapterhouse Dune (Dune Chronicles 06)', author: 'Frank Herbert', duration: 60141.8, cover: '/api/cover/3410809', audio: '/api/audio/3410809', chapters: [{ title: '01', start: 0, duration: 4623 }, { title: '02', start: 4623, duration: 4679 }] } };
  },
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android' } }));

const { parable } = await import('../src/sources/parable.js');

describe('Parable', () => {
  it('searches (next mirror when one is down) and reads the book', async () => {
    const [b] = await parable.search('Chapterhouse Dune Herbert');
    expect(calls[0]).toContain('252537486.xyz');
    expect(b).toMatchObject({ uid: 'par:3410809', source: 'par', title: 'Chapterhouse Dune', author: 'Frank Herbert', cover: 'https://430117728.xyz/api/cover/3410809' });
    const d = await parable.details(b);
    expect(d.tracks).toEqual([{ title: 'Chapterhouse Dune (Dune Chronicles 06)', url: 'https://430117728.xyz/api/audio/3410809', index: 0, duration: 60141.8 }]);
    expect(d.chaptersMeta).toEqual([{ title: '01', start: 0, end: 4623 }, { title: '02', start: 4623, end: 9302 }]);
  });
});
