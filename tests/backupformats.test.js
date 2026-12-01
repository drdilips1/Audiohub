import { describe, it, expect, beforeAll, beforeEach } from 'vitest';

let importBackup, exportBackup, library, progress;
beforeAll(async () => {
  const mem = {};
  globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = v), removeItem: (k) => delete mem[k], key: () => null, length: 0 };
  globalThis.document = { addEventListener() {}, hidden: false };
  globalThis.window = globalThis;
  globalThis.addEventListener ??= () => {};
  globalThis.Audio ??= class { addEventListener() {} play() { return Promise.resolve(); } pause() {} };
  globalThis.navigator ??= {};
  globalThis.location ??= { href: 'http://localhost/', hash: '', search: '', origin: 'http://localhost', pathname: '/' };
  globalThis.history ??= { replaceState() {} };
  ({ importBackup, exportBackup } = await import('../src/lib/sync.js'));
  ({ library, progress } = await import('../src/lib/store.js'));
});

// Account & sync → Import takes both kinds of backup file, so a file from the older
// Settings → Backup ("app": "inkwell") no longer fails with "isn't an Audiohub backup file".
describe('backup files', () => {
  beforeEach(() => {
    library.set({});
    progress.set({});
  });
  it('brings back a file from the older Settings → Backup', () => {
    const old = JSON.stringify({ app: 'inkwell', version: 1, exportedAt: '2026-11-28T10:00:00Z', library: { 'abs:1': { uid: 'abs:1', title: 'Atomic Habits' } }, progress: { 'abs:1': { uid: 'abs:1', position: 120 } } });
    expect(importBackup(old)).toMatch(/brought back/);
    expect(library.get()['abs:1'].title).toBe('Atomic Habits');
    expect(progress.get()['abs:1'].position).toBe(120);
  });
  it('still reads its own files', () => {
    expect(importBackup(exportBackup(false))).toMatch(/brought back/);
  });
  it('refuses anything else', () => {
    expect(() => importBackup('{"hello":1}')).toThrow(/isn't an Audiohub backup/);
    expect(() => importBackup('not json')).toThrow(/isn't an Audiohub backup/);
  });
});
