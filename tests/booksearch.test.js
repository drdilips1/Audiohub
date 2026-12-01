import { describe, it, expect } from 'vitest';
import { around, searchChapters, searchLines, searchWords, queryWords } from '../src/lib/booksearch.js';

describe('search inside a book', () => {
  it('splits a query into words', () => {
    expect(queryWords('Dragon-glass!')).toEqual(['dragon', 'glass']);
    expect(queryWords('  ')).toEqual([]);
  });
  it('finds a phrase in running text, blind to case and punctuation between', () => {
    const p = around('He held a blade of Dragon, glass under the moon.', 'dragon glass');
    expect(p.hit).toBe('Dragon, glass');
    expect(p.before).toBe('He held a blade of ');
    expect(around('nothing here', 'dragon')).toBeNull();
  });
  it('shortens long text either side', () => {
    const p = around('a '.repeat(80) + 'needle ' + 'b '.repeat(80), 'needle', 20);
    expect(p.before.startsWith('…')).toBe(true);
    expect(p.after.endsWith('…')).toBe(true);
  });
  it('searches chapters and heard lines', () => {
    expect(searchChapters([{ title: 'The Mines' }, { title: 'Dragon Glass' }], 'glass').map((c) => c.i)).toEqual([1]);
    const lines = [
      { track: 0, start: 5, text: 'the dragon glass' },
      { track: 1, start: 9, text: 'other words' },
    ];
    expect(searchLines(lines, 'Dragon glass')).toHaveLength(1);
    expect(searchLines(lines, '')).toEqual([]);
  });
  it('searches ebook words, the last word as a word start', () => {
    const toks = 'It was dark. The dragon’s glass shone. Then dragonglass again, and dragon glasses.'.split(' ');
    const r = searchWords(toks, 'dragon glass');
    expect(r.map((x) => x.word)).toEqual([11]);
    expect(r[0].parts.hit).toBe('dragon glasses.');
    expect(r[0].share).toBeCloseTo(11 / toks.length);
    expect(r[0].quote.startsWith('dragon glasses.')).toBe(true);
    expect(searchWords(toks, 'dragon’s')).toHaveLength(1);
    expect(searchWords(toks, 'gl')).toHaveLength(0); // too short to count as a word start
  });
});
