// Audiobooks already on the phone. You pick a folder once (Android asks for that
// folder only); every book folder inside becomes a book and plays in place —
// "CD1 / Disc 2" style subfolders count as part of their book, and loose audio
// files at the top become one book each.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { persisted, useStore } from '../../lib/store.js';
import { cleanTitle, splitAuthor, audioFormat } from './debrid.js';

export const Native = registerPlugin('InkwellLocal');
export const available = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('InkwellLocal');
// iPhone: the books live in the app's own folder (On My iPhone → AudioYam in the Files app);
// Add folder / Add files copy what you choose into it. Its path changes with each app update,
// so it's one folder entry, read afresh when the app starts.
export const isIos = Capacitor.getPlatform() === 'ios';

/**
 * Save text as a file where you choose (Android's "Save to" screen). The text goes over
 * first in pieces, so a big backup never rides along with the screen change (see
 * stageText in InkwellLocalPlugin).
 */
export async function saveTextFile({ name, text, mime }) {
  const PIECE = 256 * 1024;
  for (let i = 0; i === 0 || i < text.length; i += PIECE) await Native.stageText({ text: text.slice(i, i + PIECE), reset: i === 0 });
  return Native.saveFile({ name, mime });
}

export const localCfg = persisted('localBooks', { folders: [], books: [], scannedAt: 0 });
export const connected = () => available && localCfg.get().folders.length > 0;

// iPhone also takes .mp4 (audiobooks are often packed as AAC in an .mp4: they were copied in but
// never listed). Not on Android, where phone folders can hold films.
const AUDIO = isIos ? /\.(mp3|m4b|m4a|aac|flac|ogg|oga|opus|wav|wma|mka|mp4)$/i : /\.(mp3|m4b|m4a|aac|flac|ogg|oga|opus|wav|wma|mka)$/i;
const EBOOK = /\.(epub|pdf|cbz|cbr)$/i; // CBZ / CBR comics open in the comic reader
// Comic files are named "Series - Story #12 (2026)", not "Author - Title": the whole name is the title.
const nameParts = (name, file) => (/\.cb[zr]$/i.test(file || '') ? { author: '', title: cleanTitle(name) } : splitAuthor(cleanTitle(name)));

/**
 * A phone file as the web view can fetch it. Relative, so the request goes to the
 * app's own file server (an absolute localhost URL would be sent to the network).
 */
export const localUrl = (uri) => Capacitor.convertFileSrc(uri).replace(/^https?:\/\/[^/]+/, '');
const DISC = /^(cd|disc|disk|part|vol(ume)?|teil)[\s._-]*\d+/i;
const natural = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
const hash = (s) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

/** Choose a folder (e.g. "Audiobooks") and list the books in it. */
export async function addFolder() {
  if (!available) throw new Error('Books on this phone work in the Android app');
  const f = await Native.pickFolder();
  localCfg.set((c) => ({ ...c, folders: isIos ? [{ uri: f.uri, name: f.name || 'AudioYam folder' }] : [...c.folders.filter((x) => x.uri !== f.uri), { uri: f.uri, name: f.name || 'Folder' }] }));
  const books = await rescan();
  // iPhone: what was picked is copied in first — say when a copy failed instead of nothing at all.
  if (isIos && f.failed) throw new Error(f.added ? `${f.added} added · ${f.failed}` : f.failed);
  return books;
}
export function removeFolder(uri) {
  localCfg.set((c) => ({ ...c, folders: c.folders.filter((x) => x.uri !== uri), books: c.books.filter((b) => b.folder !== uri) }));
}

/** Read the folders again (new books, removed books). */
export async function rescan() {
  const books = [];
  const errors = [];
  const before = new Map(localCfg.get().books.map((b) => [b.uid, b]));
  for (const folder of localCfg.get().folders) {
    try {
      const { files = [], covers = [] } = await Native.scan({ uri: folder.uri });
      // Keep covers already made for books that are still there.
      // (iPhone: covers made by the app are made again — their folder moved with the update;
      // a cover you chose yourself stays.)
      const keep = (c) => (isIos && /_capacitor_file_/.test(c || '') ? '' : c || '');
      books.push(...group(folder, files, covers).map((b) => ({ ...b, cover: keep(before.get(b.uid)?.cover), sq: before.get(b.uid)?.sq, coverWhole: before.get(b.uid)?.coverWhole, addedAt: files.some((f) => f.modified) ? b.addedAt : before.get(b.uid)?.addedAt || b.addedAt })));
    } catch (e) {
      errors.push(`${folder.name}: ${e.message}`);
    }
  }
  // Books you deleted from the app stay out (their files are still in the folder).
  const hidden = new Set(localCfg.get().hidden || []);
  books.splice(0, books.length, ...books.filter((b) => !hidden.has(b.uid)));
  books.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  localCfg.set((c) => ({ ...c, books: [...books, ...(c.imported || [])], scannedAt: Date.now(), v: 3 }));
  if (errors.length && !books.length) throw new Error(errors.join(' · '));
  makeCovers();
  return books;
}

// Covers: the folder's cover image, else the art inside the first audio file;
// ebooks: the cover inside the EPUB, or a PDF's first page — made one book at a
// time in the background (books without any get a cover from the online lookup).
let coversRunning = false;
// Android squares audiobook covers itself (the whole cover on a blur of itself); iPhone not yet.
const SQUARE = Capacitor.getPlatform() === 'android';
const toBase64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
};
async function ebookCover(b) {
  if (b.ebookFormat === 'PDF') return { pdf: b.path || b.ebookUri || '' };
  if (/^CB[ZR]$/.test(b.ebookFormat || '')) {
    // A comic's cover is its first page.
    const { comicCover } = await import('../lib/epub.js');
    const img = await comicCover(new Uint8Array(await (await fetch(b.ebookUrl)).arrayBuffer()));
    return img ? { data: toBase64(img) } : {};
  }
  const { epubCover } = await import('../lib/epub.js');
  const img = await epubCover(await (await fetch(b.ebookUrl)).blob()); // read lazily: big textbooks too
  return img ? { data: toBase64(img) } : {};
}
async function makeCovers() {
  if (coversRunning) return;
  coversRunning = true;
  try {
    for (const b of localCfg.get().books) {
      // An audiobook cover the app made before covers were squared (1 Dec): made again, square
      // (Android). A cover you chose, or one found online, stays.
      // (And once more for the cover as it is in the file, which the player shows: 7 Dec.)
      const resquare = SQUARE && b.kind !== 'text' && (!b.sq || !b.coverWhole) && /local-covers/.test(b.cover || '');
      if ((b.cover && !resquare) || b.noCover) continue;
      const path = await coverPath(b);
      if (resquare && !path) continue; // keep the old one
      setCover(b.uid, path ? Capacitor.convertFileSrc(path) : '', !path);
      if (SQUARE && b.kind !== 'text') localCfg.patch({ books: localCfg.get().books.map((x) => (x.uid === b.uid ? { ...x, sq: true } : x)) });
    }
  } finally {
    coversRunning = false;
  }
}

/** Make one book's cover file (its folder picture, the art in its audio, or the ebook's cover); '' if none. */
async function coverPath(b) {
  try {
    const audio = b.kind !== 'text';
    const from = audio ? { image: b.coverImage || '', audio: b.files?.[0]?.uri || '', square: true } : await ebookCover(b);
    const r = await Native.cover({ key: b.uid.replace(/[:#]/g, '_') + (audio && SQUARE ? '_sq' : ''), ...from });
    // Android also keeps the cover as it is in the file (tall or wide), for the player.
    if (r.whole) localCfg.patch({ books: localCfg.get().books.map((x) => (x.uid === b.uid ? { ...x, coverWhole: Capacitor.convertFileSrc(r.whole) } : x)) });
    return r.path || '';
  } catch {
    return '';
  }
}

/**
 * The cover of a phone book you're about to play, made now instead of waiting its turn in the
 * background (a new install makes hundreds one at a time) — so the player and lock screen have it.
 */
export async function coverNowFor(uid) {
  const b = (localCfg.get().books || []).find((x) => x.uid === uid);
  if (!b || b.cover || b.noCover) return b?.cover || '';
  const path = await coverPath(b);
  if (!path) return '';
  const url = Capacitor.convertFileSrc(path);
  setCover(uid, url);
  return url;
}

/** Set a phone book's cover (made here, or picked with Find cover & details); kept across rescans. */
export function setCover(uid, cover, noCover = false) {
  const put = (list) => (list || []).map((x) => (x.uid === uid ? { ...x, cover, noCover } : x));
  localCfg.set((c) => ({ ...c, books: put(c.books), imported: put(c.imported) }));
}
if (available) setTimeout(makeCovers, 4000); // books scanned before covers existed
// Folders scanned before ebooks were found: look again once, so EPUB / PDF files show up.
if (available && connected() && (localCfg.get().v || 1) < 3) setTimeout(() => rescan().catch(() => {}), 2500); // v3: file dates (newest first)
if (available && isIos && connected()) setTimeout(() => rescan().catch(() => {}), 1500);

function group(folder, files, covers = []) {
  const coverIn = new Map();
  for (const c of covers) if (!coverIn.has(c.dir || '')) coverIn.set(c.dir || '', c.uri);
  const byDir = new Map();
  for (const f of files) {
    if (!AUDIO.test(f.name)) continue;
    const parts = (f.dir || '').split('/').filter(Boolean);
    // "Book/CD1/01.mp3" belongs to "Book".
    while (parts.length && DISC.test(parts[parts.length - 1])) parts.pop();
    const key = parts.length ? parts.join('/') : `file:${f.uri}`; // loose files: one book each
    if (!byDir.has(key)) byDir.set(key, { parts, files: [] });
    byDir.get(key).files.push(f);
  }
  const out = [];
  // Ebooks (EPUB, PDF): each file is a book, read in the app's reader.
  for (const f of files) {
    if (!EBOOK.test(f.name)) continue;
    const parts = (f.dir || '').split('/').filter(Boolean);
    let { author, title } = nameParts(f.name.replace(EBOOK, ''), f.name);
    // "Author/Book.epub" (or Calibre's "Author/Title (12)/Title - Author.epub").
    if (!author && parts.length && !/\.cb[zr]$/i.test(f.name)) author = cleanTitle(parts[parts.length >= 2 && /\(\d+\)$/.test(parts[parts.length - 1]) ? parts.length - 2 : parts.length - 1]);
    const format = EBOOK.exec(f.name)[1].toUpperCase();
    out.push({
      uid: `loc:${hash(folder.uri + '|' + f.uri)}#ebook`,
      source: 'loc',
      kind: 'text',
      title,
      author,
      cover: '',
      format,
      size: Number(f.size) || 0,
      folder: folder.uri,
      ebookName: f.name,
      ebookFormat: format,
      ...(/^CB[ZR]$/.test(format) ? { comic: true } : {}),
      ebookUri: f.uri,
      ebookUrl: localUrl(f.uri),
      addedAt: Number(f.modified) || Date.now(),
    });
  }
  for (const [key, { parts, files: list }] of byDir) {
    list.sort((a, b) => (a.dir || '').localeCompare(b.dir || '', undefined, { numeric: true }) || natural(a, b));
    const name = parts.length ? parts[parts.length - 1] : list[0].name.replace(AUDIO, '');
    let { author, title } = splitAuthor(cleanTitle(name));
    // "Author/Title/" folders: the parent folder is the author.
    if (!author && parts.length >= 2) author = cleanTitle(parts[parts.length - 2]);
    out.push({
      uid: `loc:${hash(folder.uri + '|' + key)}`,
      source: 'loc',
      kind: 'audio',
      title,
      author,
      // The folder's own name ("Andy Weir - Project Hail Mary (2021) [m4b]"): finds what your torrent app downloaded.
      rawName: name,
      cover: '',
      parts: list.length,
      format: audioFormat(list),
      size: list.reduce((a, f) => a + (Number(f.size) || 0), 0),
      folder: folder.uri,
      // A cover image in the book's folder (or its CD1 / Disc 1 folder).
      coverImage: parts.length ? coverIn.get(parts.join('/')) || list.map((f) => coverIn.get(f.dir || '')).find(Boolean) || '' : '',
      files: list.map((f) => ({ uri: f.uri, name: f.name, size: Number(f.size) || 0 })),
      // The newest file's date: when the book arrived on the phone (newest books first).
      addedAt: Math.max(0, ...list.map((f) => Number(f.modified) || 0)) || Date.now(),
    });
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}

/** All books on this phone (scans the first time). */
export async function library() {
  if (!connected()) return [];
  const c = localCfg.get();
  if (!c.scannedAt) return rescan();
  // Newest first (books added from other apps among them).
  return c.books.slice().sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
}

export async function search(q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  return (await library()).filter((b) => words.every((w) => `${b.title} ${b.author}`.toLowerCase().includes(w)));
}

/** Playable details: the files, in order, played straight from the phone. */
export async function details(book) {
  const b = localCfg.get().books.find((x) => x.uid === book.uid) || book;
  // An ebook: nothing to play, the book page offers Read. One in Downloads/Audiohub that was
  // deleted there (Files app): the page offers other places to get it.
  if (b.kind === 'text') {
    if (b.shared) {
      const there = await fetch(b.ebookUrl, { headers: { Range: 'bytes=0-0' } })
        .then((r) => r.ok || r.status === 206)
        .catch(() => false);
      if (!there) throw Object.assign(new Error('This file is no longer in Downloads/Audiohub'), { gone: true });
    }
    return { ...book, ...b, offline: true };
  }
  // Deleted from the folder (e.g. removed in your torrent app): the book page offers other places to get it.
  if (!b.files?.length) throw Object.assign(new Error('This book is no longer in your folder — rescan in Library → On this phone → Folders & files'), { gone: true });
  return {
    ...book,
    ...b,
    offline: true,
    tracks: b.files.map((f, i) => ({ title: f.name.replace(AUDIO, ''), url: f.uri, size: f.size, index: i })),
  };
}

/** Hook for the player: a phone book's cover as it is in the file (its list cover is made square). */
export function useLocalWhole(book) {
  const cfg = useStore(localCfg);
  if (book?.source !== 'loc') return '';
  return cfg.books.find((b) => b.uid === book.uid)?.coverWhole || '';
}

/** Hook for cards: a phone book's cover as soon as it has been made. */
export function useLocalCover(book) {
  const cfg = useStore(localCfg);
  if (book?.source !== 'loc') return '';
  return cfg.books.find((b) => b.uid === book.uid)?.cover || '';
}

// ---- ebooks opened with / shared to AudioYam from other apps -----------------
// Android hands over the file; the app keeps its own copy (files/books) and lists it
// under Library → Ebooks → On this phone.
let openHandler = null;
/** What to do with a book that just arrived (app.jsx opens it in the reader). */
export const onIncoming = (fn) => (openHandler = fn);
function receive(f) {
  // A link, a list or a picture shared to the app: Find books in it.
  if (f?.text || f?.image) return void window.dispatchEvent(new CustomEvent('inkwell-find', { detail: f }));
  // f.path: a copy inside the app; f.uri: a file in Downloads/Audiohub read where it is (one copy).
  if (!f?.path && !f?.uri) return f?.error && openHandler?.(null, f.error);
  const { author, title } = nameParts(String(f.name || 'Book').replace(EBOOK, ''), f.name);
  const at = f.path ? 'file://' + f.path : f.uri;
  const book = {
    uid: `loc:f-${hash(f.path || f.uri)}#ebook`,
    source: 'loc',
    kind: 'text',
    title,
    author,
    cover: '',
    format: f.format,
    size: Number(f.size) || 0,
    ebookName: f.name,
    ebookFormat: f.format,
    ...(/^CB[ZR]$/.test(f.format || '') ? { comic: true } : {}),
    ebookUrl: localUrl(at),
    ebookUri: at,
    path: f.path || '',
    ...(f.uri ? { shared: true } : {}),
    imported: true,
    addedAt: Date.now(),
  };
  localCfg.set((c) => ({
    ...c,
    imported: [book, ...(c.imported || []).filter((b) => b.uid !== book.uid)],
    books: [book, ...(c.books || []).filter((b) => b.uid !== book.uid)],
  }));
  setTimeout(makeCovers, 1500);
  openHandler?.(book);
  return book;
}
if (available) {
  Native.addListener('incoming', receive);
  setTimeout(() => Native.incoming().then(receive).catch(() => {}), 800);
}

/** Pick EPUB / PDF files from the phone to add (Library → On this phone → Add files). */
export async function pickBooks(opts = {}) {
  if (!available) throw new Error('Adding ebook files works in the Android app');
  const r = await Native.pickBook();
  const list = (r?.books || []).filter((f) => f?.path);
  // Files that aren't EPUB / PDF / CBZ (or couldn't be copied): said, not skipped in silence.
  const why = (f) => `${f} isn't an EPUB, PDF, CBZ or CBR`;
  const skipped = (r?.books || []).filter((f) => f?.skipped || f?.error).map((f) => (f.error ? f.error : why(f.skipped)));
  const keep = openHandler;
  openHandler = null; // several files: add them all, don't open each
  let added = [];
  try {
    added = list.map(receive).filter(Boolean);
  } finally {
    openHandler = keep;
  }
  if (skipped.length && !added.length) throw new Error(skipped.join(' · '));
  // One file added: open it at once (it's also in Library → Ebooks → On this phone).
  if (added.length === 1 && !opts.books && keep) setTimeout(() => keep(added[0]), 300);
  if (skipped.length) setTimeout(() => import('../components/common.jsx').then((m) => m.toast(`Not added: ${skipped.join(' · ')}`)), 2500);
  return opts.books ? added : added.length;
}

/**
 * A file the phone's downloader finished (Read / Save of a comic or ebook whose site only gives
 * files to a downloader): copied into the app and added like Add files. The book, not opened.
 */
export async function importDownload(id, name) {
  // Android 10+: read it where Android saved it (Downloads/Audiohub/Comics) — no second copy in the app.
  const { sharedOk } = await import('../../lib/sharedfiles.js');
  const f = await Native.importDownload({ id, name, link: sharedOk });
  const keep = openHandler;
  openHandler = null;
  try {
    return receive(f);
  } finally {
    openHandler = keep;
  }
}

/** Take a folder book out of the app (Delete): its files stay in the folder, a rescan leaves it out. */
export function hideBook(uid) {
  localCfg.set((c) => ({ ...c, hidden: [...new Set([...(c.hidden || []), uid])], books: (c.books || []).filter((b) => b.uid !== uid) }));
}

/** Bring back the folder books you deleted from the app (Settings → Your files on this phone). */
export function unhideAll() {
  localCfg.set((c) => ({ ...c, hidden: [] }));
  return rescan();
}

/** Remove a book that was opened with / shared to AudioYam (its copy too). */
export async function removeImported(uid) {
  const b = (localCfg.get().imported || []).find((x) => x.uid === uid);
  if (!b) return false;
  if (b.shared) await (await import('../../lib/sharedfiles.js')).removeFile(b.ebookUri).catch(() => {});
  else await Native.removeIncoming({ path: b.path }).catch(() => {});
  localCfg.set((c) => ({ ...c, imported: (c.imported || []).filter((x) => x.uid !== uid), books: (c.books || []).filter((x) => x.uid !== uid) }));
  return true;
}

// Once (Android): files you added that the app kept a copy of inside itself move out to
// Downloads/Audiohub/Comics or …/Ebooks — one copy, in the phone's own storage.
setTimeout(async () => {
  try {
    const { sharedOk, adoptFile, folderFor, mimeOf } = await import('../../lib/sharedfiles.js');
    if (!sharedOk || localCfg.get().movedOut) return;
    for (const b of localCfg.get().imported || []) {
      if (b.shared || !b.path) continue;
      const uri = await adoptFile(b.path, { name: b.ebookName || b.path.split('/').pop(), folder: folderFor(b.ebookFormat), mime: mimeOf(b.ebookFormat) });
      const moved = { ...b, path: '', shared: true, ebookUri: uri, ebookUrl: localUrl(uri) };
      const put = (list) => (list || []).map((x) => (x.uid === b.uid ? moved : x));
      localCfg.set((c) => ({ ...c, imported: put(c.imported), books: put(c.books) }));
    }
    localCfg.set((c) => ({ ...c, movedOut: 1 }));
  } catch {
    // Try again next start.
  }
}, 25000);
