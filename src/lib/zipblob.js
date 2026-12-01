// A ZIP file read lazily from a Blob: only its table of contents up front, then each file
// on demand (a slice of the Blob, inflated). A 500 MB textbook EPUB is never held in memory
// as a whole — before, fetch → ArrayBuffer → unzip-everything crashed the app.
import { inflate, inflateSync } from 'fflate';

const u16 = (d, i) => d.getUint16(i, true);
const u32 = (d, i) => d.getUint32(i, true);
const u64 = (d, i) => u32(d, i) + u32(d, i + 4) * 2 ** 32;
const bytesOf = async (blob, from, to) => new Uint8Array(await blob.slice(from, to).arrayBuffer());
const utf8 = new TextDecoder();
const notZip = () => new Error("This file isn't a readable EPUB");

/** { names, has(name), size(name), read(name) → Uint8Array, text(name) → string } for a ZIP Blob. */
export async function openZip(blob) {
  const size = blob.size;
  const tailFrom = Math.max(0, size - 65557);
  const tail = await bytesOf(blob, tailFrom, size);
  const td = new DataView(tail.buffer);
  let e = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (u32(td, i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw notZip();
  let count = u16(td, e + 10);
  let cdSize = u32(td, e + 12);
  let cdAt = u32(td, e + 16);
  // ZIP64 (over 4 GB or 65535 files): the real numbers are in the ZIP64 end record.
  if ((cdAt === 0xffffffff || count === 0xffff) && e >= 20 && u32(td, e - 20) === 0x07064b50) {
    const at = u64(td, e - 12);
    const z = new DataView((await bytesOf(blob, at, at + 56)).buffer);
    if (u32(z, 0) === 0x06064b50) (count = u64(z, 32)), (cdSize = u64(z, 40)), (cdAt = u64(z, 48));
  }
  if (cdAt + cdSize > size) throw notZip();
  const cd = await bytesOf(blob, cdAt, cdAt + cdSize);
  const d = new DataView(cd.buffer);
  const entries = new Map();
  for (let p = 0, n = 0; n < count && p + 46 <= cd.length && u32(d, p) === 0x02014b50; n++) {
    const nameLen = u16(d, p + 28);
    const extraLen = u16(d, p + 30);
    const ent = { method: u16(d, p + 10), csize: u32(d, p + 20), size: u32(d, p + 24), at: u32(d, p + 42) };
    // ZIP64 extra field: the sizes / offset that didn't fit.
    for (let x = p + 46 + nameLen, end = x + extraLen; x + 4 <= end; ) {
      const id = u16(d, x);
      const len = u16(d, x + 2);
      if (id === 1) {
        let k = x + 4;
        if (ent.size === 0xffffffff) (ent.size = u64(d, k)), (k += 8);
        if (ent.csize === 0xffffffff) (ent.csize = u64(d, k)), (k += 8);
        if (ent.at === 0xffffffff) ent.at = u64(d, k);
      }
      x += 4 + len;
    }
    entries.set(utf8.decode(cd.subarray(p + 46, p + 46 + nameLen)), ent);
    p += 46 + nameLen + extraLen + u16(d, p + 32);
  }
  if (!entries.size) throw notZip();

  async function read(name) {
    const ent = entries.get(name);
    if (!ent) return null;
    const head = new DataView((await bytesOf(blob, ent.at, ent.at + 30)).buffer);
    if (u32(head, 0) !== 0x04034b50) throw notZip();
    const from = ent.at + 30 + u16(head, 26) + u16(head, 28);
    const raw = await bytesOf(blob, from, from + ent.csize);
    if (ent.method === 0) return raw;
    if (ent.method !== 8) throw notZip();
    // Big files inflate in fflate's background worker, so the app keeps moving.
    if (ent.csize < 262144) return inflateSync(raw, { out: new Uint8Array(ent.size) });
    return new Promise((ok, no) => inflate(raw, { size: ent.size }, (err, out) => (err ? no(notZip()) : ok(out))));
  }
  return {
    names: [...entries.keys()],
    has: (name) => entries.has(name),
    size: (name) => entries.get(name)?.size || 0,
    read,
    text: async (name) => {
      const b = await read(name);
      return b ? utf8.decode(b) : '';
    },
  };
}
