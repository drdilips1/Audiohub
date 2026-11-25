import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { rarEntries, isRar } from '../src/lib/cbr.js';
import { comicPages } from '../src/lib/comics.js';

// Real RAR files (from the rarfile project's tests): RAR 4 with folders and non-English names,
// and a solid RAR 5. The unrar program is the one the app bundles.
const wasm = fs.readFileSync(new URL('../node_modules/node-unrar-js/esm/js/unrar.wasm', import.meta.url));
const file = (n) => new Uint8Array(fs.readFileSync(new URL(`./files/${n}`, import.meta.url)));

describe('CBR (RAR) comics', () => {
  it('knows a RAR file by its first bytes', () => {
    expect(isRar(file('rar3-subdirs.rar'))).toBe(true);
    expect(isRar(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]))).toBe(false);
  });
  it('lists every file and unpacks only the ones asked for (RAR 4, folders, accents)', async () => {
    const { names, files } = await rarEntries(file('rar3-subdirs.rar'), (n) => n.endsWith('file1.txt'), wasm);
    expect(names).toContain('sub/üȵĩöḋè/file.txt');
    expect(Object.keys(files)).toEqual(['sub/dir1/file1.txt']);
    expect(new TextDecoder().decode(files['sub/dir1/file1.txt']).trim().length).toBeGreaterThan(0);
  });
  it('reads a solid RAR 5, and a RAR without pictures has no comic pages', async () => {
    const { names, files } = await rarEntries(file('rar5-solid-qo.rar'), () => true, wasm);
    expect(Object.keys(files).length).toBe(names.length);
    expect(comicPages(names)).toEqual([]);
  });
  it('says so when the file is broken', async () => {
    await expect(rarEntries(new Uint8Array([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0, 1, 2]), () => true, wasm)).rejects.toThrow(/can't be opened/);
  });
});
