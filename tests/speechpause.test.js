import { test, expect } from 'vitest';
import { quietGaps, pauseBefore } from '../src/lib/speechpause.js';

// 20 ms steps: speech (-18 dB) with breaths (-55 dB) where `q` says.
const make = (secs, quiet, start = 100) => {
  const db = [];
  for (let i = 0; i < secs * 50; i++) {
    const t = i / 50;
    db.push(quiet.some(([a, b]) => t >= a && t < b) ? -55 : -18 + ((i * 7) % 5));
  }
  return { start, step: 0.02, db };
};

test('finds the breaths between sentences', () => {
  const g = quietGaps(make(10, [[2, 2.4], [6, 6.1], [7, 7.5]]));
  expect(g.length).toBe(2); // the 0.1 s one is too short
  expect(Math.abs(g[0].from - 102) < 0.03 && Math.abs(g[0].to - 102.4) < 0.03).toBeTruthy();
});

test('starts just before the voice after the last breath', () => {
  const lv = make(10, [[2, 2.4], [7, 7.5]]);
  expect(pauseBefore(lv, 109)).toBe(107.42);
  expect(pauseBefore(lv, 107.2)).toBe(107); // inside the gap: its start
  expect(pauseBefore(lv, 104)).toBe(102.32);
});

test('never goes back further than asked', () => {
  const lv = make(10, [[2, 2.4]]);
  expect(pauseBefore(lv, 109, { back: 4 })).toBe(null);
  expect(pauseBefore(lv, 105, { back: 4 })).toBe(102.32);
});

test('music or a flat recording: no change', () => {
  expect(pauseBefore({ start: 0, step: 0.02, db: Array(500).fill(-20) }, 9)).toBe(null);
  expect(pauseBefore({ start: 0, step: 0.02, db: [] }, 9)).toBe(null);
});
