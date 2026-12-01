import { describe, it, expect, beforeAll } from 'vitest';
import { inHours, nightLightOn, toggleNightLight, nightEnds, hourLabel } from '../src/lib/nightlight.js';
import { DEFAULT_PRESETS, presetIndex, applyPreset, lookOf, presetsOf } from '../src/lib/readerpresets.js';
import { finishedRows, byYear, yearTotals, timeByBook, starsOf } from '../src/lib/finished.js';

const D = 864e5;
let rt;
beforeAll(async () => {
  const mem = {};
  globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = v), removeItem: (k) => delete mem[k], key: () => null, length: 0 };
  globalThis.document = { addEventListener() {}, hidden: false };
  globalThis.window = globalThis;
  globalThis.addEventListener ??= () => {};
  rt = await import('../src/lib/readtime.js');
});

describe('time left in the chapter and book', () => {
  it('counts words before each paragraph', () => {
    expect(rt.wordPrefix(['One two three.', '', 'Don’t stop — 42 times'])).toEqual([0, 3, 3, 7]);
  });
  it('finds the chapter around a paragraph', () => {
    expect(rt.chapterAround([0, 10, 20], 12, 30)).toEqual([10, 20]);
    expect(rt.chapterAround([5, 10], 2, 30)).toEqual([0, 5]); // before the first heading
    expect(rt.chapterAround([0, 10], 25, 30)).toEqual([10, 30]);
  });
  it('minutes left from your speed', () => {
    const prefix = [0, 100, 300, 600, 1000]; // 4 paragraphs
    expect(rt.timeLeft({ at: 1, prefix, starts: [0, 2], wpm: 100 })).toEqual({ chapter: 2, book: 9 });
    expect(rt.timeLeft({ at: 1, prefix, starts: [], wpm: 100 })).toEqual({ chapter: null, book: 9 });
    expect(rt.timeLeft({ at: 0, prefix: [0], wpm: 100 })).toBe(null);
  });
  it('speed moves slowly and ignores skims and pauses', () => {
    const a = rt.nextSpeed({ wpm: 230, n: 0 }, 300, 60);
    expect(a).toEqual({ wpm: 300, n: 1 });
    const b = rt.nextSpeed(a, 200, 60);
    expect(b.wpm).toBe(250);
    expect(rt.nextSpeed(b, 5000, 60)).toBe(b); // a jump
    expect(rt.nextSpeed(b, 20, 60)).toBe(b); // left alone
    expect(rt.nextSpeed(b, 100, 10)).toBe(b); // too short to say
  });
  it('reads like a person', () => {
    expect(rt.fmtLeft(0.4)).toBe('under 1 min');
    expect(rt.fmtLeft(9.2)).toBe('9 min');
    expect(rt.fmtLeft(160)).toBe('2 h 40 min');
    expect(rt.fmtLeft(120)).toBe('2 h');
  });
});

describe('night light', () => {
  const at = (h) => new Date(2026, 11, 1, h, 30);
  it('hours across midnight', () => {
    expect(inHours(23, 22, 6)).toBe(true);
    expect(inHours(3, 22, 6)).toBe(true);
    expect(inHours(6, 22, 6)).toBe(false);
    expect(inHours(14, 9, 17)).toBe(true);
    expect(hourLabel(22)).toBe('10 pm');
    expect(hourLabel(0)).toBe('12 am');
  });
  it('on by hand, or by itself at night unless turned off till morning', () => {
    expect(nightLightOn({ nightLight: true }, at(12))).toBe(true);
    expect(nightLightOn({ nightLightAuto: true }, at(23))).toBe(true);
    expect(nightLightOn({ nightLightAuto: true }, at(12))).toBe(false);
    const st = { nightLightAuto: true };
    const off = toggleNightLight(st, at(23));
    expect(off.nightLight).toBe(false);
    expect(off.nightLightSkip).toBe(nightEnds(st, at(23)));
    expect(new Date(off.nightLightSkip).getHours()).toBe(6);
    expect(nightLightOn({ ...st, ...off }, at(2))).toBe(false); // still off at 2 am
    expect(nightLightOn({ ...st, ...off }, new Date(2026, 11, 2, 23, 0))).toBe(true); // next night
    expect(toggleNightLight({}, at(12))).toEqual({ nightLight: true });
  });
});

describe('reader presets', () => {
  it('starts with Day, In bed, Big print and spots the one in use', () => {
    expect(presetsOf({}).map((p) => p.name)).toEqual(['Day', 'In bed', 'Big print']);
    const st = { ...applyPreset(DEFAULT_PRESETS[2]) };
    expect(presetIndex(st)).toBe(2);
    expect(presetIndex({ ...st, readerSize: 25 })).toBe(-1);
    expect(presetIndex({ ...st, readerLine: 1.950001 })).toBe(2);
  });
  it('a saved look comes back exactly', () => {
    const st = { readerFont: 'lora', readerSize: 21, readerLine: 2.25, readerMargin: 44, readerJustify: false, readerTheme: 'sepia' };
    const mine = { name: 'Mine', ...lookOf(st) };
    const s2 = { readerPresets: [mine], ...applyPreset(mine) };
    expect(presetIndex(s2)).toBe(0);
    expect(s2.nightLight).toBe(false);
  });
});

describe('finished books', () => {
  const now = new Date(2026, 10, 28).getTime();
  const prog = {
    a: { kind: 'audio', finished: true, finishedAt: now, startedAt: now - 12 * D, total: 20 * 3600, book: { uid: 'a', title: 'Goblet' } },
    b: { kind: 'text', finished: true, updatedAt: now - 30 * D, book: { uid: 'b', title: 'Habits' } },
    c: { kind: 'audio', finished: false, book: { uid: 'c', title: 'Going' } },
    d: { kind: 'audio', finished: true, finishedAt: new Date(2025, 5, 1).getTime(), book: { uid: 'd', title: 'Old' } },
  };
  const day = (t) => new Date(t).toISOString().slice(0, 10);
  const times = timeByBook({ days: { [day(now - 40 * D)]: { b: { b: 7200 } }, [day(now - 35 * D)]: { b: { b: 3600 } } } });
  it('dates, days taken, hours and stars', () => {
    const rows = finishedRows(prog, times, (b) => (b.title === 'Goblet' ? { verdict: 'love' } : null));
    expect(rows.map((r) => r.book.uid)).toEqual(['a', 'b', 'd']);
    expect(rows[0]).toMatchObject({ days: 12, hours: 20, stars: 5, kind: 'audio' });
    expect(rows[1].hours).toBe(3);
    expect(rows[1].days).toBe(10); // from the first day in the reading log
    expect(rows[2].days).toBe(0);
    expect(byYear(rows).map(([y, l]) => [y, l.length])).toEqual([
      [2026, 2],
      [2025, 1],
    ]);
    expect(yearTotals(rows, 2026)).toEqual({ count: 2, hours: 23, avgDays: 11 });
    expect(starsOf({ stars: 3.6 })).toBe(4);
  });
});
