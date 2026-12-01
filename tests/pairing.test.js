import { describe, it, expect } from 'vitest';
import { firstFitting, knownPair } from '../src/lib/pairing.js';

describe('Audiobook + ebook: the ebook that really fits', () => {
  const c = (uid) => ({ uid });
  it('tries in order, skips known misfits and failed downloads, stops at the first fit', async () => {
    const seen = [];
    const r = await firstFitting([c('a'), c('b'), c('c'), c('d')], async (eb) => {
      seen.push(eb.uid);
      if (eb.uid === 'b') throw new Error('download failed');
      return eb.uid === 'c';
    }, { skip: (eb) => eb.uid === 'a' });
    expect(r.eb.uid).toBe('c');
    expect(seen).toEqual(['b', 'c']);
  });
  it('none fit (at most 3 tried) → null', async () => {
    const r = await firstFitting([c('a'), c('b'), c('c'), c('d')], async () => false);
    expect(r).toEqual({ eb: null, tried: ['a', 'b', 'c'] });
  });
  it('a pair already settled (synced) is used without downloading', () => {
    const cands = [c('x'), c('y')];
    expect(knownPair({ book1: { uid: 'y' } }, ['book1'], cands)).toBe(cands[1]);
    expect(knownPair({ tb2: { uid: 'z', picked: true } }, ['book1', 'tb2'], cands)).toEqual({ uid: 'z', picked: true });
    expect(knownPair({ book1: { uid: 'z' } }, ['book1'], cands)).toBe(null);
  });
});
