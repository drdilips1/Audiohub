import { describe, it, expect, beforeAll } from 'vitest';

let cantPlay, markCantPlay;
beforeAll(async () => {
  const mem = {};
  globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = v), removeItem: (k) => delete mem[k], key: () => null, length: 0 };
  globalThis.document ??= { addEventListener() {}, hidden: false };
  globalThis.window ??= globalThis;
  globalThis.addEventListener ??= () => {};
  ({ cantPlay, markCantPlay } = await import('../src/lib/playable.js'));
});

describe("copies that can't play", () => {
  it('a folder of WMA files', () => {
    expect(cantPlay({ uid: 'loc:1', files: [{ name: '01.wma' }, { name: '02.wma' }] })).toBe('WMA files');
  });
  it('one stray WMA among MP3s is fine', () => {
    expect(cantPlay({ uid: 'loc:2', files: [{ name: '01.mp3' }, { name: '02.mp3' }, { name: 'x.wma' }] })).toBe('');
  });
  it('a copy that failed once is remembered', () => {
    expect(cantPlay({ uid: 'tb:9' })).toBe('');
    markCantPlay('tb:9', 'damaged file');
    expect(cantPlay({ uid: 'tb:9' })).toBe('damaged file');
  });
});
