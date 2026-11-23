// The Plus switch: AudioYam never locks anything; the store edition locks only Plus / AI-pass features.
import { describe, it, expect } from 'vitest';
import { hasPlus, PLUS, AI_PASS } from '../src/lib/plus.js';

describe('hasPlus', () => {
  it('AudioYam: every feature is on', () => {
    for (const f of [...PLUS, ...AI_PASS, 'player']) expect(hasPlus(f)).toBe(true);
  });
  it('store edition: free features on, Plus and AI pass only when bought', () => {
    const none = { store: true, have: { plus: false, aiPass: false } };
    expect(hasPlus('player', none)).toBe(true);
    expect(hasPlus('liveText', none)).toBe(false);
    expect(hasPlus('aiNoKey', none)).toBe(false);
    expect(hasPlus('liveText', { store: true, have: { plus: true } })).toBe(true);
    expect(hasPlus('aiNoKey', { store: true, have: { plus: true } })).toBe(false);
    expect(hasPlus('aiNoKey', { store: true, have: { aiPass: true } })).toBe(true);
  });
});
