import { describe, it, expect } from 'vitest';
import { paragraphFraction } from '../src/lib/readlisten.js';

describe('read → listen from this paragraph', () => {
  it('is the share of the text before the paragraph', () => {
    expect(paragraphFraction([100, 100, 200, 600], 2)).toBeCloseTo(0.2);
    expect(paragraphFraction([100, 100, 200, 600], 3)).toBeCloseTo(0.4);
  });
  it('starts at the beginning for the first paragraph', () => {
    expect(paragraphFraction([50, 50], 0)).toBe(0);
  });
  it('never goes past the end', () => {
    expect(paragraphFraction([10], 5)).toBeLessThan(1);
  });
});
