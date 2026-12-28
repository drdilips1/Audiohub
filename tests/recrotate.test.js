import { describe, it, expect, beforeEach, vi } from 'vitest';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k], clear: () => Object.keys(mem).forEach((k) => delete mem[k]) };

describe('Recommended rotates', () => {
  beforeEach(() => localStorage.clear());
  it('books first shown on an earlier day count as old; today’s stay new', async () => {
    vi.resetModules();
    const day = 864e5;
    localStorage.setItem('inkwell:recSeen', JSON.stringify({ 'old book': Date.now() - 2 * day }));
    const { recOld, noteRecShown } = await import('../src/lib/recseen.js');
    expect(recOld({ title: 'Old Book' })).toBe(true);
    expect(recOld({ title: 'New Book' })).toBe(false);
    noteRecShown([{ title: 'New Book' }]);
    expect(recOld({ title: 'New Book' })).toBe(false);
  });
});
