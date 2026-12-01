import { describe, it, expect } from 'vitest';
import { toggleLock, nextSpeed, speedLabel, nextSleep, sleepLabel, chapterStep, cleanEq, isFlat, presetOf, LOCK_DEFAULT, EQ_PRESETS } from '../src/lib/lockbuttons.js';

describe('lock-screen buttons', () => {
  it('keeps at most three, dropping the oldest pick', () => {
    expect(toggleLock(undefined, 'bookmark')).toEqual(['sleep', 'ask', 'bookmark']);
    expect(toggleLock(LOCK_DEFAULT, 'sleep')).toEqual(['speed', 'ask']);
    expect(toggleLock([], 'nextch')).toEqual(['nextch']);
  });
  it('steps the speed up and starts over', () => {
    expect(nextSpeed(1)).toBe(1.25);
    expect(nextSpeed(1.3)).toBe(1.5);
    expect(nextSpeed(2)).toBe(0.8);
    expect(speedLabel(1.25)).toBe('1.25×');
    expect(speedLabel(1)).toBe('1×');
  });
  it('cycles the sleep timer off → 15 → 30 → 60 → end of chapter → off', () => {
    const seen = [];
    let s = null;
    for (let i = 0; i < 6; i++) seen.push((s = nextSleep(s)));
    expect(seen).toEqual([15, 30, 60, 'track', null, 15]);
    expect(sleepLabel({ sleepUntil: 1000 + 14.2 * 60e3 }, 1000)).toBe('Sleep: 15 min');
    expect(sleepLabel({ sleepEndOfTrack: true })).toBe('Sleep: end of chapter');
    expect(sleepLabel({})).toBe('Sleep timer');
  });
  it('finds the next / previous chapter', () => {
    const ch = [{ start: 0, end: 100 }, { start: 100, end: 200 }, { start: 200, end: 300 }];
    expect(chapterStep(ch, 150, 1)).toBe(ch[2]);
    expect(chapterStep(ch, 250, 1)).toBe(null);
    expect(chapterStep(ch, 150, -1)).toBe(ch[1]); // well into it: its start
    expect(chapterStep(ch, 102, -1)).toBe(ch[0]); // just started: the one before
    expect(chapterStep(ch, 2, -1)).toBe(ch[0]);
    expect(chapterStep([], 2, 1)).toBe(null);
  });
});

describe('equalizer', () => {
  it('cleans saved gains to ten whole dB in range', () => {
    expect(cleanEq(null)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(cleanEq([20, -20, 1.6, 'x'])).toEqual([12, -12, 2, 0, 0, 0, 0, 0, 0, 0]);
    expect(isFlat(undefined)).toBe(true);
  });
  it('names a preset, or none for your own curve', () => {
    expect(presetOf(EQ_PRESETS[1][1])).toBe('Clear voice');
    expect(presetOf([1, 0, 0, 0, 0, 0, 0, 0, 0, 0])).toBe('');
    expect(presetOf(null)).toBe('Flat');
  });
});
