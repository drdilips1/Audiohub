import { describe, it, expect } from 'vitest';
import { numberIn, chapterKey, chapterAnchors, timeForPara, paraForTime, steadyPlace } from '../src/lib/readlisten.js';

describe('chapter anchors', () => {
  it('reads chapter numbers and names', () => {
    expect(numberIn('Eight')).toBe(8);
    expect(numberIn('twenty-one')).toBe(21);
    expect(numberIn('XII')).toBe(12);
    expect(chapterKey('Chapter Eight - The Quidditch World Cup')).toEqual({ num: 8, name: 'the quidditch world cup' });
    expect(chapterKey('08 - Chapter 8')).toMatchObject({ num: 8, name: '' });
    expect(chapterKey('The Riddle House').name).toBe('the riddle house');
  });
  it('matches audio chapters to ebook headings and places paragraphs inside them', () => {
    const heads = [
      { para: 0, text: 'Contents' },
      { para: 2, text: 'The Riddle House' },
      { para: 10, text: 'The Scar' },
      { para: 20, text: 'The Invitation' },
    ];
    const chapters = [
      { title: 'Opening Credits', start: 0 },
      { title: 'Chapter One - The Riddle House', start: 60 },
      { title: 'Chapter Two - The Scar', start: 1000 },
      { title: 'Chapter Three - The Invitation', start: 2000 },
    ];
    const a = chapterAnchors(heads, chapters);
    expect(a).toEqual([
      { para: 2, start: 60 },
      { para: 10, start: 1000 },
      { para: 20, start: 2000 },
    ]);
    const lengths = Array(30).fill(100);
    expect(timeForPara(lengths, a, 15, 3000)).toBe(1500); // halfway through The Scar
    expect(paraForTime(lengths, a, 1500, 3000)).toBe(15);
    expect(timeForPara(lengths, a, 1, 3000)).toBe(null); // before the first match: whole-book guess
  });
  it('numbered chapters match by number', () => {
    const heads = [1, 2, 3].map((n, i) => ({ para: i * 5, text: `Chapter ${n}` }));
    const chapters = ['01', '02', '03'].map((n, i) => ({ title: `Chapter ${n}`, start: i * 100 }));
    expect(chapterAnchors(heads, chapters).map((x) => x.para)).toEqual([0, 5, 10]);
  });
});

describe('steadyPlace', () => {
  it('follows on, ignores a stray jump, takes a jump found twice', () => {
    expect(steadyPlace(null, 500, 1)).toEqual({ pos: 500, cand: null });
    expect(steadyPlace(500, 510, 1.2)).toEqual({ pos: 510, cand: null });
    expect(steadyPlace(510, 505, 1.2)).toEqual({ pos: 510, cand: null }); // a little back: stays
    expect(steadyPlace(510, 900, 1.2)).toEqual({ pos: 510, cand: 900 });
    expect(steadyPlace(510, 905, 1.2, 900)).toEqual({ pos: 905, cand: null });
  });
});
