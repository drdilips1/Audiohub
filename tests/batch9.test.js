import { describe, it, expect, beforeAll } from 'vitest';
import { storyGuide, chunks } from '../src/lib/storyguide.js';
import { pieceWords, wordAt, findWord } from '../src/lib/wordlight.js';

describe('story guide (no AI)', () => {
  const t = [
    'Chapter One',
    'Mr. Dursley was the director of a firm called Grunnings. Mrs. Dursley was thin and blonde. They lived at number four, Privet Drive.',
    'Harry Potter woke early. Then Harry looked out. "Get up," said Aunt Petunia. Harry went downstairs to the kitchen.',
    'Ron Weasley met Harry at the station. "Hello," said Ron. Hermione Granger came in. Ron and Hermione argued.',
    'They travelled to Hogwarts. At Hogwarts, Hermione said the ceiling was enchanted. Ron laughed. Harry smiled at Ron. Mr. Dursley was not invited.',
    'Back at Privet Drive, Mr. Dursley shouted at Mrs. Dursley. Harry thought of Hogwarts and Ron and Hermione.',
  ];
  const g = storyGuide(t, { starts: [0, 3] });
  it('finds the people, joins short names to full ones, and who they appear with', () => {
    const names = g.people.map((p) => p.name);
    expect(names.slice(0, 3)).toEqual(['Harry Potter', 'Ron Weasley', 'Hermione Granger']);
    const harry = g.people[0];
    expect(harry).toMatchObject({ count: 6, firstChapter: 1, aka: ['Harry'] });
    expect(harry.with).toContain('Ron Weasley');
    expect(names).toContain('Mr. Dursley');
    expect(names).not.toContain('Then');
    expect(names).not.toContain('They');
  });
  it('places apart from people', () => {
    expect(g.places.map((p) => p.name)).toEqual(['Hogwarts', 'Privet Drive']);
    expect(g.places[1].firstChapter).toBe(1);
  });
  it('only what it is given (nothing past your place)', () => {
    const early = storyGuide(t.slice(0, 3), { starts: [0] });
    expect(early.people.map((p) => p.name)).not.toContain('Hermione Granger');
  });
  it('plain text in pieces', () => {
    expect(chunks('a b c d e', 2)).toEqual(['a b', 'c d', 'e']);
  });
});

describe('read aloud lights each word', () => {
  const text = 'It is a truth, universally acknowledged. A single man';
  it('by the voice’s word times when given', () => {
    const w = pieceWords(text, [
      [0, 'It'],
      [200, 'is'],
      [350, 'a'],
      [450, 'truth'],
      [900, 'universally'],
    ]);
    expect(wordAt(w, 500, 4000).word).toBe('truth');
    expect(wordAt(w, 950, 4000).word).toBe('universally');
  });
  it('by weight (pauses at stops) otherwise', () => {
    const w = pieceWords(text);
    expect(wordAt(w, 0, 3000).word).toBe('It');
    expect(wordAt(w, 2999, 3000).word).toBe('man');
    expect(wordAt(w, 1000, 3000).word).toBe('universally');
    expect(wordAt(w, 1500, 3000).word).toBe('acknowledged'); // the stop after it takes time too
  });
  it('finds the spoken word nearest its place in the paragraph', () => {
    const p = 'The man saw the other man, and the man smiled.';
    expect(findWord(p, 'man', 0)).toEqual([4, 7]);
    expect(findWord(p, 'man', 0.8)).toEqual([35, 38]);
    expect(findWord(p, 'he', 0.5)).toBe(null); // only whole words
  });
});

describe('quote widget', () => {
  let qw;
  beforeAll(async () => {
    const mem = {
      'inkwell:highlights': JSON.stringify({
        b1: [
          { id: 'x', text: 'Short', at: 1, parts: [{ a: 1 }], book: { uid: 'b1', title: 'T' } },
          { id: 'y', text: 'It is our choices that show what we truly are.', at: 5, parts: [{ a: 7 }], book: { uid: 'b1', title: 'Chamber', author: 'J.K. Rowling' } },
        ],
        b2: [{ id: 'z', text: 'Habits are the compound interest of self-improvement.', at: 2, parts: [{ a: 3 }], book: { uid: 'b2', title: 'Atomic Habits' } }],
      }),
    };
    globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = v), removeItem: (k) => delete mem[k], key: () => null, length: 0 };
    globalThis.document = { addEventListener() {}, hidden: false };
    globalThis.window = globalThis;
    globalThis.addEventListener ??= () => {};
    qw = await import('../src/lib/quotewidget.js');
  });
  it('oldest first, long enough, with where to open', () => {
    const q = qw.widgetQuotes();
    expect(q.map((x) => x.id)).toEqual(['z', 'y']);
    expect(q[1]).toMatchObject({ title: 'Chamber', author: 'J.K. Rowling', uid: 'b1' });
    expect(qw.quoteTarget('app.inkwell.books://quote/b1/y')).toEqual({ book: { uid: 'b1', title: 'Chamber', author: 'J.K. Rowling' }, at: 7 });
    expect(qw.quoteTarget('app.inkwell.books://quote/b1/gone')).toBe(null);
  });
  it('ribbon colour, share text, colour filter, iPhone links and Share', () => {
    const q = qw.widgetQuotes();
    expect(q[1].c).toBe('#E8C35A'); // no colour = yellow
    expect(q[1].s).toContain('It is our choices');
    expect(q[1].s).toContain('Chamber');
    expect(qw.widgetQuotes(undefined, 'green')).toEqual([]);
    expect(qw.widgetQuotes(undefined, 'yellow').length).toBe(2);
    expect(qw.quoteTarget('audiohub://quote/b1/y')).toMatchObject({ at: 7 });
    expect(qw.quoteTarget('audiohub://quote/b1/y?share=1').share).toMatchObject({ kind: 'text', title: 'Chamber', quote: 'It is our choices that show what we truly are.' });
    expect(qw.widgetOpts({})).toEqual({ alpha: 5, size: 'm', every: 'day', buttons: true });
    expect(qw.widgetOpts({ qwAlpha: 30, qwSize: 'l', qwEvery: '3h', qwButtons: false })).toEqual({ alpha: 30, size: 'l', every: '3h', buttons: false });
  });
});
