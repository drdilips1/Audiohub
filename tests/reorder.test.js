import { describe, it, expect } from 'vitest';
import { reorder, dropIndex } from '../src/lib/reorder.js';

describe('rearranging Up next', () => {
  const q = ['Dune', 'Sapiens', 'Atomic Habits', 'Educated'];
  it('moves a book down or up to any place', () => {
    expect(reorder(q, 0, 2)).toEqual(['Sapiens', 'Atomic Habits', 'Dune', 'Educated']);
    expect(reorder(q, 3, 0)).toEqual(['Educated', 'Dune', 'Sapiens', 'Atomic Habits']);
  });
  it('keeps the list when nothing moves or the place is outside it', () => {
    expect(reorder(q, 1, 1)).toBe(q);
    expect(reorder(q, 9, 0)).toBe(q);
    expect(reorder(q, 1, 99)).toEqual(['Dune', 'Atomic Habits', 'Educated', 'Sapiens']);
  });
  it('lands the dragged row by whole rows', () => {
    expect(dropIndex(0, 130, 60, 4)).toBe(2);
    expect(dropIndex(2, -100, 60, 4)).toBe(0);
    expect(dropIndex(1, 20, 60, 4)).toBe(1);
    expect(dropIndex(3, 500, 60, 4)).toBe(3);
  });
});
