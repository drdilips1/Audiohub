import { describe, it, expect } from 'vitest';
import { neutral } from '../src/lib/edition.js';

describe('neutral (store edition wording)', () => {
  it('leaves the full edition alone', () => {
    expect(neutral('Looking in TorBox / Real-Debrid…', false)).toBe('Looking in TorBox / Real-Debrid…');
  });
  it('names no service in the store edition', () => {
    expect(neutral('Looking in TorBox / Real-Debrid…', true)).toBe('Looking in your cloud service…');
    expect(neutral('Your TorBox', true)).toBe('Your cloud service');
    expect(neutral('TorBox', true)).toBe('Your cloud service');
    expect(neutral('No seeders — your debrid service may never finish', true)).toBe('No seeders — your cloud service may never finish');
    expect(neutral('Still downloading on Premiumize', true)).toBe('Still downloading on your cloud service');
  });
});
