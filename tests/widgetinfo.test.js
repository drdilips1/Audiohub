import { describe, it, expect } from 'vitest';
import { widgetInfo } from '../src/lib/lockbuttons.js';

const book = { title: 'Project Hail Mary', author: 'Andy Weir', narrator: 'Ray Porter' };
const chapters = [
  { start: 0, end: 600, title: 'Chapter 1' },
  { start: 600, end: 1800, title: 'The Petrova Line' },
];

describe('widgetInfo', () => {
  it('is null with no book', () => {
    expect(widgetInfo({}, chapters, 0, 1800)).toBe(null);
  });
  it('shows the chapter, its name, time left and progress', () => {
    const w = widgetInfo({ book, playing: true, rate: 1 }, chapters, 1200, 1800);
    expect(w).toMatchObject({ title: 'Project Hail Mary', chapter: 'Ch 2', chapterName: 'The Petrova Line', left: '10 min left', progress: 0.5, speed: '', sleep: '', playing: true });
  });
  it('drops generic chapter names and counts time at speed', () => {
    const w = widgetInfo({ book, rate: 2 }, chapters, 0, 1800);
    expect(w.chapterName).toBe('');
    expect(w.left).toBe('5 min left');
    expect(w.speed).not.toBe('');
  });
  it('shows the sleep timer', () => {
    expect(widgetInfo({ book, sleepEndOfTrack: true }, chapters, 0, 1800).sleep).toBe('End of ch');
    expect(widgetInfo({ book, sleepUntil: 1000 + 9 * 60e3 }, chapters, 0, 1800, 1000).sleep).toBe('9 min');
  });
  it('has no chapter label for a single-file book', () => {
    const w = widgetInfo({ book }, [{ start: 0, end: 3600, title: 'Track 1' }], 1800, 3600);
    expect(w.chapter).toBe('');
    expect(w.left).toBe('30 min left');
  });
});
