import { describe, it, expect } from 'vitest';
import { md5, partialMd5 } from '../src/lib/kosync.js';

describe('KOReader Sync', () => {
  it('md5 matches the RFC 1321 test values', () => {
    expect(md5('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(md5('12345678901234567890123456789012345678901234567890123456789012345678901234567890')).toBe('57edf4a22be3c955ac49da2e2107b67a');
  });
  it("partial md5 reads the same parts as KOReader's util.partialMD5", async () => {
    const bytes = Uint8Array.from({ length: 300000 }, (_, i) => (i * 31 + (i >> 8)) & 255);
    expect(await partialMd5(new Blob([bytes]))).toBe('c79e3a462e9603309f040cfc7f422fb6');
  });
});
