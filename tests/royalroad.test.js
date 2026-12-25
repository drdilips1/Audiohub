import { describe, it, expect } from 'vitest';
import { fictionId } from '../src/sources/royalroad.js';

describe('Royal Road', () => {
  it('story ids only from its own story links', () => {
    expect(fictionId('/fiction/21220/mother-of-learning')).toBe('21220');
    expect(fictionId('https://www.royalroad.com/fiction/21220')).toBe('21220');
    expect(fictionId('/fiction/21220/mother-of-learning/chapter/301778/x')).toBe('');
    expect(fictionId('https://evil.com/fiction/1/x')).toBe('');
  });
});
