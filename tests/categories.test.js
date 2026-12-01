import { test, expect } from 'vitest';
import { categoriesFor } from '../src/lib/categories.js';

test('a science book gets Science; a sci-fi novel does not', () => {
  expect(categoriesFor(['Science', 'Biology', 'Evolution']).includes('Science & Biology')).toBeTruthy();
  const sf = categoriesFor(['Science Fiction', 'Space Opera']);
  expect(sf.includes('Sci‑Fi')).toBeTruthy();
  expect(sf.includes('Science & Biology')).toBeFalsy();
});

test('at most two, the best supported first; none without genres', () => {
  const c = categoriesFor(['Psychology', 'Behavioral science', 'Cognitive psychology', 'History']);
  expect(c[0]).toBe('Psychology & Human Behavior');
  expect(c.length <= 2).toBeTruthy();
  expect(categoriesFor([])).toEqual([]);
  expect(categoriesFor(undefined)).toEqual([]);
});
