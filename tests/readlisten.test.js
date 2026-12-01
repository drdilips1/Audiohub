import { describe, it, expect } from 'vitest';
import { paragraphFraction, sentenceAround } from '../src/lib/readlisten.js';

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

import { paragraphAt } from '../src/lib/readlisten.js';
describe('listen → read: the paragraph the narrator has reached', () => {
  it('finds the paragraph at a share of the text', () => {
    expect(paragraphAt([100, 100, 100, 100], 0)).toBe(0);
    expect(paragraphAt([100, 100, 100, 100], 0.3)).toBe(1);
    expect(paragraphAt([100, 100, 100, 100], 0.99)).toBe(3);
    expect(paragraphAt([100, 300], 0.5)).toBe(1);
    expect(paragraphAt([], 0.5)).toBe(0);
  });
});

describe('sentenceAround', () => {
  const p = 'It is only looking back that it shows. This can be hard to see. Mr. Clear says “small changes add up.” Then more.';
  const pick = (k) => {
    const r = sentenceAround(p, k);
    return r && p.slice(r[0], r[1]);
  };
  it('finds the sentence holding a word', () => {
    expect(pick(0)).toBe('It is only looking back that it shows.');
    expect(pick(9)).toBe('This can be hard to see.');
    expect(pick(13)).toBe('This can be hard to see.');
  });
  it('keeps "Mr." and closing quotes inside the sentence', () => {
    expect(pick(14)).toBe('Mr. Clear says “small changes add up.”');
    expect(pick(21)).toBe('Then more.');
  });
  it('null for a word past the end', () => {
    expect(sentenceAround(p, 99)).toBe(null);
    expect(sentenceAround('', 0)).toBe(null);
  });
});
