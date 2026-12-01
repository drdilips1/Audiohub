import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { openZip } from '../src/lib/zipblob.js';

describe('openZip (lazy ZIP from a Blob)', () => {
  const big = 'x'.repeat(400000) + 'end';
  const bytes = zipSync({
    'META-INF/container.xml': strToU8('<container/>'),
    'OEBPS/ch1.xhtml': [strToU8('<p>Hello – “world”</p>'), { level: 6 }],
    'OEBPS/big.txt': [strToU8(big), { level: 6 }],
    'OEBPS/img.png': [new Uint8Array([1, 2, 3, 4]), { level: 0 }],
  });
  it('lists files and reads stored, deflated and big ones', async () => {
    const z = await openZip(new Blob([bytes]));
    expect(z.names.sort()).toEqual(['META-INF/container.xml', 'OEBPS/big.txt', 'OEBPS/ch1.xhtml', 'OEBPS/img.png']);
    expect(await z.text('OEBPS/ch1.xhtml')).toBe('<p>Hello – “world”</p>');
    expect([...(await z.read('OEBPS/img.png'))]).toEqual([1, 2, 3, 4]);
    expect(z.size('OEBPS/big.txt')).toBe(big.length);
    expect((await z.text('OEBPS/big.txt')).slice(-3)).toBe('end');
    expect(await z.read('nope')).toBe(null);
  });
  it('turns down a file that is not a ZIP', async () => {
    await expect(openZip(new Blob([strToU8('not a zip at all')]))).rejects.toThrow(/readable EPUB/);
  });
});
