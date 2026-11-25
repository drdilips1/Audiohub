// CBR comics: pictures in a RAR archive (common on GetComics and the Internet Archive). RAR is
// unpacked by node-unrar-js (WebAssembly, MIT licence), loaded only when a CBR is opened.

/**
 * The files in a RAR archive: { names, files } — every file's name, and the bytes of those
 * `want(name)` picks. `wasmBinary` is the unrar program (the app loads it with rarWasm()).
 */
export async function rarEntries(bytes, want, wasmBinary) {
  const { createExtractorFromData } = await import('node-unrar-js');
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  let ex;
  try {
    ex = await createExtractorFromData({ data, wasmBinary });
  } catch (e) {
    throw new Error(`This CBR file can't be opened (${e?.reason || e?.message || 'broken archive'})`);
  }
  const names = [...ex.getFileList().fileHeaders].filter((h) => !h.flags?.directory).map((h) => h.name.replace(/\\/g, '/'));
  if (!names.length) throw new Error("This CBR file can't be opened (no files in it — the download may be broken)");
  const pick = names.filter((n) => want(n));
  const files = {};
  if (pick.length) {
    const wanted = new Set(pick);
    for (const f of ex.extract({ files: (h) => wanted.has(h.name.replace(/\\/g, '/')) }).files) {
      if (f.extraction) files[f.fileHeader.name.replace(/\\/g, '/')] = f.extraction;
    }
  }
  return { names, files };
}

/** A RAR archive starts with "Rar!" followed by 0x1A 0x07. */
export const isRar = (b) => b?.[0] === 0x52 && b[1] === 0x61 && b[2] === 0x72 && b[3] === 0x21 && b[4] === 0x1a && b[5] === 0x07;
