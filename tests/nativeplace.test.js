import { describe, it, expect } from 'vitest';
import { adoptPlace } from '../src/lib/nativeplace.js';

// The iPhone's own player kept listening with the screen locked; the app's saved place is
// from when the screen went off.
describe('the place the iPhone player kept', () => {
  const saved = { track: 0, time: 600, global: 600, total: 36000, percent: 600 / 36000, updatedAt: 1000000 };
  it('is taken when newer: same part, the whole-book point moves on with it', () => {
    const p = adoptPlace(saved, { bookId: 'b', part: 0, time: 4200, at: 1000000 + 3600e3 });
    expect(p.time).toBe(4200);
    expect(p.global).toBe(4200);
    expect(p.updatedAt).toBe(1000000 + 3600e3);
    expect(p.percent).toBeCloseTo(4200 / 36000);
  });
  it('moves to the part it was in', () => {
    const p = adoptPlace({ ...saved, track: 2, time: 100, global: 7300 }, { part: 4, time: 50, at: 2000000 });
    expect(p.track).toBe(4);
    expect(p.time).toBe(50);
  });
  it("is ignored when the app's own place is as new or newer", () => {
    expect(adoptPlace(saved, { part: 0, time: 4200, at: 1000500 })).toBe(null);
    expect(adoptPlace(saved, { part: 0, time: 4200, at: 900000 })).toBe(null);
  });
  it('is ignored when empty or at the very start', () => {
    expect(adoptPlace(saved, {})).toBe(null);
    expect(adoptPlace(saved, { part: 0, time: 0.5, at: 5000000 })).toBe(null);
    expect(adoptPlace(null, { part: 0, time: 50, at: 5000000 })).toBe(null);
  });
});
