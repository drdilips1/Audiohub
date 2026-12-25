import { describe, it, expect } from 'vitest';
import { journalOf, onAccent } from '../src/lib/theme.js';
import { glowFor, contrast } from '../src/lib/glow.js';

describe('Journal design', () => {
  it('old or odd settings fall back: Classic, or Ink', () => {
    expect(journalOf({})).toBe(null);
    expect(journalOf({ design: 'classic', journalPalette: 'paper' })).toBe(null);
    expect(journalOf({ design: 'journal' })).toBe('ink');
    expect(journalOf({ design: 'journal', journalPalette: 'nope' })).toBe('ink');
    expect(journalOf({ design: 'journal', journalPalette: 'yours' })).toBe('yours');
  });
  it('text on an accent: black on light, white on dark', () => {
    expect(onAccent('#f4d58d')).toBe('#000000');
    expect(onAccent('#2a1d55')).toBe('#ffffff');
  });
  it('the glow keeps small text readable, even under a bright yellow cover', () => {
    const ink = { light: false, bg: [16, 17, 18], text: [233, 228, 219], muted: [170, 166, 158], accent: [185, 139, 100] };
    const g = glowFor({ top: [250, 220, 40], bottom: [255, 240, 120] }, ink);
    for (const c of [g.top, g.bottom, g.glint]) expect(contrast(ink.text, c)).toBeGreaterThanOrEqual(4.5);
    // Softened only as much as needed: a dark cover keeps more of its glow.
    expect(g.k).toBeLessThan(1);
    expect(glowFor({ top: [20, 90, 90], bottom: [10, 50, 50] }, ink).k).toBeGreaterThan(g.k);
  });
});
