import { describe, it, expect, vi, beforeEach } from 'vitest';

let answers = {};
const asked = [];
vi.mock('../src/lib/http.js', () => ({
  qs: (o) => new URLSearchParams(o).toString(),
  getJson: vi.fn(async (u) => {
    asked.push(u);
    const p = new URL(u).searchParams;
    const a = answers[p.get('action')];
    if (a instanceof Error) throw a;
    return typeof a === 'function' ? a(p) : a;
  }),
}));
vi.mock('../src/lib/store.js', () => {
  const mem = (v) => ({ get: () => v, set: (x) => (v = x) });
  return { persisted: (k, v) => mem(v) };
});
const { translatedTitle } = await import('../src/lib/translations.js');

const HITS = { search: [
  { id: 'Q1', label: 'Project Hail Mary', description: '2021 film project' },
  { id: 'Q2', label: 'Project Hail Mary', description: '2021 novel by Andy Weir' },
] };
const ENTS = { entities: {
  Q1: { labels: { de: { value: 'Projekt Ave Maria (Film)' } } },
  Q2: { labels: { de: { value: 'Der Astronaut' }, en: { value: 'Project Hail Mary' } } },
} };

describe('translated title', () => {
  beforeEach(() => (asked.length = 0));
  it("picks the author's work, in the chosen language", async () => {
    answers = { wbsearchentities: HITS, wbgetentities: ENTS };
    expect(await translatedTitle('Project Hail Mary', 'Andy Weir', 'de')).toBe('Der Astronaut');
    // Kept: the next time asks nothing.
    asked.length = 0;
    expect(await translatedTitle('Project Hail Mary', 'Andy Weir', 'de')).toBe('Der Astronaut');
    expect(asked.length).toBe(0);
  });
  it('finds the author through P50 when the description does not name them', async () => {
    answers = {
      wbsearchentities: { search: [{ id: 'Q5', description: 'book' }] },
      wbgetentities: (p) => (p.get('ids') === 'Q5'
        ? { entities: { Q5: { labels: { fr: { value: 'Le Seigneur des anneaux' } }, claims: { P50: [{ mainsnak: { datavalue: { value: { id: 'Q9' } } } }] } } } }
        : { entities: { Q9: { labels: { en: { value: 'J. R. R. Tolkien' } } } } }),
    };
    expect(await translatedTitle('The Lord of the Rings', 'J.R.R. Tolkien', 'fr')).toBe('Le Seigneur des anneaux');
  });
  it('nothing for English, another author, the same title, or no answer', async () => {
    expect(await translatedTitle('Dune', 'Frank Herbert', 'en')).toBe('');
    answers = { wbsearchentities: HITS, wbgetentities: ENTS };
    expect(await translatedTitle('Project Hail Mary', 'Someone Else', 'es')).toBe('');
    answers = { wbsearchentities: { search: [{ id: 'Q3', description: 'novel by Frank Herbert' }] }, wbgetentities: { entities: { Q3: { labels: { it: { value: 'Dune' } } } } } };
    expect(await translatedTitle('Dune', 'Frank Herbert', 'it')).toBe('');
    answers = { wbsearchentities: new Error('offline') };
    expect(await translatedTitle('Sapiens', 'Yuval Noah Harari', 'pl')).toBe('');
  });
});
