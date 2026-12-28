// Library widget: which books it shows.
import { describe, it, expect, vi } from 'vitest';
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'web', isPluginAvailable: () => false }, registerPlugin: () => ({}) }));
const { shelfBooks } = await import('../src/lib/shelfwidget.js');

describe('library widget', () => {
  it('shows started, unfinished books, newest first, up to four', () => {
    const p = (t, at, extra = {}) => ({ book: { title: t, cover: 'https://c/' + t }, percent: 0.3, updatedAt: at, ...extra });
    const all = { a: p('A', 1), b: p('B', 5), c: p('C', 3, { finished: true }), d: p('D', 4), e: p('E', 2), f: p('F', 6, { percent: 0 }), 'pe:x': p('Ep', 9), g: p('G', 0) };
    expect(shelfBooks(all).map((b) => b.title)).toEqual(['B', 'D', 'E', 'A']);
  });
});
