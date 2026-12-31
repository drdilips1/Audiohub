import { describe, it, expect } from 'vitest';
import { stepName, mergeSteps, record, slowest, summary, tipFor } from '../src/lib/playstart.js';

describe('play start timer', () => {
  it('names the player steps', () => {
    expect(stepName('Opening the book…')).toBe('Book details');
    expect(stepName('Getting the audio link…')).toBe('Audio link');
    expect(stepName('Buffering… large files can take a few seconds')).toBe('Player starting');
    expect(stepName('Connecting…')).toBe('Player starting');
    expect(stepName('Your server is slow — also looking for a copy ready in TorBox / Real-Debrid…')).toBe('Server session');
  });
  it('merges repeated steps and drops tiny ones', () => {
    const m = mergeSteps([['Tap', 10], ['Opening the book…', 800], ['Looking on this phone…', 300], ['Opening the book…', 200], ['Connecting…', 1500], ['Buffering…', 500]]);
    expect(m).toEqual([{ name: 'Book details', ms: 1000 }, { name: 'Phone copy check', ms: 300 }, { name: 'Player starting', ms: 2000 }]);
  });
  it('names the slowest step of a slow start, with a tip', () => {
    const r = record({ title: 'Dracula', src: 'tb', total: 6200, steps: [['Opening the book…', 900], ['Getting the audio link…', 4100], ['Connecting…', 1200]] });
    expect(slowest(r)).toEqual({ name: 'Audio link', ms: 4100 });
    expect(tipFor('Audio link')).toMatch(/ahead of time/);
    expect(slowest({ ...r, total: 1200 })).toBe(null);
  });
  it('sums up the kept starts', () => {
    const a = { total: 2000, steps: [['Book details', 500], ['Player starting', 1500]] };
    const b = { total: 6000, steps: [['Audio link', 5000], ['Player starting', 1000]] };
    const s = summary([a, b]);
    expect(s.count).toBe(2);
    expect(s.avg).toBe(4000);
    expect(s.mostTime.name).toBe('Audio link');
    expect(summary([])).toBe(null);
  });
});
