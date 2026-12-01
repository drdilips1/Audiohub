import { describe, it, expect, beforeAll } from 'vitest';

let titleFit;
beforeAll(async () => {
  const mem = {};
  globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = v), removeItem: (k) => delete mem[k], key: () => null, length: 0 };
  globalThis.document = { addEventListener() {}, hidden: false };
  globalThis.window = globalThis;
  globalThis.addEventListener ??= () => {};
  globalThis.Audio ??= class { addEventListener() {} play() { return Promise.resolve(); } pause() {} };
  globalThis.navigator ??= {};
  globalThis.location ??= { href: 'http://localhost/', hash: '', search: '', origin: 'http://localhost', pathname: '/' };
  ({ titleFit } = await import('../src/lib/booktext.js'));
});

// "Follow the audio" picked an Instaread companion for the real book (29 Nov): summary
// publishers whose names don't say "summary" still go after the book itself.
describe('the book itself before its companions', () => {
  const hit = (title) => ({ r: { title }, file: { name: '' } });
  it('puts summary publishers last', () => {
    expect(titleFit(hit('Educated by Tara Westover'), 'Educated')).toBe(0);
    expect(titleFit(hit('Educated by Tara Westover | Instaread'), 'Educated')).toBeGreaterThanOrEqual(3);
    expect(titleFit(hit('Educated - SuperSummary Study Guide'), 'Educated')).toBeGreaterThanOrEqual(3);
    expect(titleFit(hit('Educated (Shortform)'), 'Educated')).toBeGreaterThanOrEqual(3);
  });
});
