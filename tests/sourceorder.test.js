// Settings → Sources broke ("reading 'name'") when the default order held a removed source (My debrid).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/sources/index.js', import.meta.url), 'utf8');

describe('source order', () => {
  it('every key in the default order is a source', () => {
    const keys = JSON.parse(/const DEFAULT_ORDER = (\[[^\]]*\])/.exec(src)[1].replace(/'/g, '"'));
    for (const k of keys) expect(new RegExp(`^\\s+'?${k}'?: \\{`, 'm').test(src), k).toBe(true);
  });
  it('unknown keys are skipped', () => {
    expect(src).toMatch(/DEFAULT_ORDER\.filter\(\(k\) => !saved\.includes\(k\) && SOURCES\[k\] && !SOURCES\[k\]\.hidden\)/);
  });
});
