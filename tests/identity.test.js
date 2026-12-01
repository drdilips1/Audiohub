import { describe, it, expect } from 'vitest';
import { catalogIdentity } from '../src/lib/identity.js';

describe("a library book under its catalogue name", () => {
  const abs = { uid: 'abs:1', source: 'abs', kind: 'audio', title: 'Misbehaving - The Making of Behavorial Economics', author: 'Richard H. Thaler' };
  it('takes the clean title when it is plainly the same book', () => {
    expect(catalogIdentity(abs, { title: 'Misbehaving: The Making of Behavioral Economics', author: 'Richard H. Thaler' }).title).toBe('Misbehaving: The Making of Behavioral Economics');
  });
  it('keeps its own when the lookup found another book or another author', () => {
    expect(catalogIdentity(abs, { title: 'Nudge', author: 'Richard H. Thaler' })).toBe(abs);
    expect(catalogIdentity(abs, { title: 'Misbehaving', author: 'Someone Else' })).toBe(abs);
  });
  it("leaves catalogue and free-library books alone", () => {
    const au = { ...abs, source: 'au' };
    expect(catalogIdentity(au, { title: 'Misbehaving' })).toBe(au);
  });
  it('a phone folder named after the series is not the author', () => {
    const loc = { uid: 'loc:1', source: 'loc', kind: 'audio', title: 'Hero', author: 'The Secret' };
    expect(catalogIdentity(loc, { title: 'Hero', author: 'Rhonda Byrne', series: 'The Secret #4' })).toMatchObject({ title: 'Hero', author: 'Rhonda Byrne' });
    expect(catalogIdentity(loc, { title: 'Hero', author: 'Rhonda Byrne', series: 'Secret Lives' })).toBe(loc);
  });
});
