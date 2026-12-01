import { describe, it, expect } from 'vitest';
import { slotOf, pickForNow } from '../src/lib/timeofday.js';

const at = (d, h) => new Date(2026, 10, d, h, 15).getTime();
const now = at(30, 22); // 30 Nov, 22:15 → night
const prog = { a: { book: { uid: 'a', title: 'A' }, updatedAt: 1 }, b: { book: { uid: 'b', title: 'B' }, updatedAt: 2 }, f: { book: { uid: 'f' }, finished: true } };

describe('time-of-day suggestions', () => {
  it('slots', () => {
    expect([4, 5, 10, 11, 16, 17, 20, 21, 23].map(slotOf)).toEqual(['night', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'night', 'night']);
  });
  it('picks the book played most nights, past midnight counting for the evening before', () => {
    const history = {
      a: [{ t: at(27, 22), type: 'play' }, { t: at(28, 1), type: 'play' }, { t: at(28, 23), type: 'play' }],
      b: [{ t: at(25, 23), type: 'play' }, { t: at(26, 23), type: 'play' }, { t: at(29, 8), type: 'play' }],
      f: [{ t: at(25, 23), type: 'play' }, { t: at(26, 23), type: 'play' }, { t: at(27, 23), type: 'play' }],
    };
    // a: nights of 27 (22:00 and 1 am) + 28 = 2; b: 25, 26 = 2 → tie → b (newer); f finished.
    expect(pickForNow(history, prog, { now })).toMatchObject({ uid: 'b', days: 2, slot: 'night' });
    expect(pickForNow(history, prog, { now, skip: ['b'] })).toMatchObject({ uid: 'a' });
  });
  it('needs two days, recent ones, and respects Not now for today', () => {
    const history = { a: [{ t: at(29, 22), type: 'play' }, { t: at(29, 23), type: 'play' }], b: [{ t: new Date(2026, 9, 20, 22).getTime(), type: 'play' }, { t: new Date(2026, 9, 21, 22).getTime(), type: 'play' }, { t: at(29, 22), type: 'pause' }] };
    expect(pickForNow(history, prog, { now })).toBe(null);
    const h2 = { a: [{ t: at(28, 22), type: 'play' }, { t: at(29, 22), type: 'play' }] };
    expect(pickForNow(h2, prog, { now, hidden: { a: '2026-10-30' } })).toBe(null);
    expect(pickForNow(h2, prog, { now, hidden: { a: '2026-10-29' } })).toMatchObject({ uid: 'a' });
  });
});
