// Cloud storage (WebDAV, Dropbox): the parts with no network — reading a WebDAV folder listing
// and turning a folder tree of files into books (a folder of audio files is one book; an EPUB
// or PDF is an ebook). Like phone folders, but in your own cloud (user, 30 Nov).

export const AUDIO_FILE = /\.(mp3|m4b|m4a|aac|flac|ogg|oga|opus|wav|mka)$/i;
export const EBOOK_FILE = /\.(epub|pdf)$/i;

const decode = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const text = (block, name) => {
  const m = new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${name}>`, 'i').exec(block);
  return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : '';
};

/** A PROPFIND (Depth: 1) answer → [{ url, name, dir, size }], the folder itself left out. */
export function parsePropfind(xml, folderUrl) {
  const base = new URL(folderUrl);
  const self = decode(base.pathname).replace(/\/+$/, '');
  const out = [];
  for (const [, block] of String(xml || '').matchAll(/<(?:\w+:)?response\b[^>]*>([\s\S]*?)<\/(?:\w+:)?response>/gi)) {
    const href = text(block, 'href').replace(/&amp;/g, '&');
    if (!href) continue;
    const url = new URL(href, base).href;
    const path = decode(new URL(url).pathname).replace(/\/+$/, '');
    if (path === self) continue;
    const dir = /<(?:\w+:)?collection\b/i.test(text(block, 'resourcetype') || block);
    const name = path.split('/').pop() || '';
    if (!name || name.startsWith('.')) continue;
    out.push({ url: dir && !url.endsWith('/') ? url + '/' : url, name, dir, size: Number(text(block, 'getcontentlength')) || 0 });
  }
  return out;
}

const tidy = (s) => String(s || '').replace(/[._]+/g, ' ').replace(/\s*\[[^\]]*\]\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
const natural = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

/**
 * Files found under your folders ([{ id, name, folder, folderName, parentName, size }]) → books.
 * Audio files in one folder are one book (named after the folder; "Disc 1" / "CD 2" folders join
 * their parent's book); each EPUB / PDF is an ebook. `prefix`: 'wd' or 'dbx'.
 */
export function groupBooks(files, prefix) {
  const books = new Map();
  const ebooks = [];
  for (const f of files) {
    if (EBOOK_FILE.test(f.name)) {
      ebooks.push({ uid: `${prefix}:${f.id}#ebook`, source: prefix, kind: 'text', title: tidy(f.name.replace(EBOOK_FILE, '')), author: '', cover: '', ebookName: f.name, ebookFormat: /pdf$/i.test(f.name) ? 'PDF' : 'EPUB', file: f.id, size: f.size || 0 });
      continue;
    }
    if (!AUDIO_FILE.test(f.name)) continue;
    // Disc / CD / Part folders belong to the book above them.
    const disc = /^(disc|disk|cd|part)\s*\d+$/i.test(String(f.folderName || '').trim());
    const key = disc ? f.parent || f.folder : f.folder;
    const title = tidy(disc ? f.parentName : f.folderName) || tidy(f.name.replace(AUDIO_FILE, ''));
    if (!books.has(key)) books.set(key, { uid: `${prefix}:${key}`, source: prefix, kind: 'audio', title, author: '', cover: '', files: [], size: 0 });
    const b = books.get(key);
    b.files.push({ id: f.id, name: f.name, size: f.size || 0, disc: disc ? f.folderName : '' });
    b.size += f.size || 0;
  }
  const out = [...books.values()].map((b) => ({ ...b, files: b.files.sort((x, y) => (x.disc || '').localeCompare(y.disc || '', undefined, { numeric: true }) || natural(x, y)), parts: b.files.length }));
  return [...out, ...ebooks].sort((a, b) => a.title.localeCompare(b.title));
}
