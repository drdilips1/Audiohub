import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/lib/player.js', () => ({ getState: () => ({}), subscribe: () => () => {} }));

describe('heardAt (Follow the audio moves within a sentence)', async () => {
  const { heardAt } = await import('../src/lib/transcript.js');
  const segs = [
    { start: 0, end: 4, text: 'There is so much mystery here.' },
    { start: 4.2, end: 12.2, text: 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen' },
  ];
  it('only the words of the current line up to now, after the line before', () => {
    expect(heardAt(segs, 4.6)).toBe('There is so much mystery here. one two three four');
    expect(heardAt(segs, 8.2)).toBe('There is so much mystery here. one two three four five six seven eight nine');
    expect(heardAt(segs, 12.2)).toContain('sixteen');
  });
  it('short lines whole; between lines the last one for 6 s; then nothing', () => {
    expect(heardAt(segs, 2)).toBe('There is so much mystery here.');
    expect(heardAt(segs, 15)).toContain('sixteen');
    expect(heardAt(segs, 30)).toBe('');
  });
});
