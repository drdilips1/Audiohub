// Debrid cloud libraries — stream the audiobooks already sitting in your
// TorBox or Real-Debrid account, and add new magnets / links to it.
import { STORE } from '../lib/edition.js';
import { mimeFor } from '../lib/mime.js';
import { getJson, sendForm, qs } from '../lib/http.js';
import { logError } from '../lib/report.js';
import { debrid, persisted, cloudNames } from '../lib/store.js';
import { matches } from '../lib/match.js';
import { groupDownloads } from '../lib/rdgroups.js';
import { looksLikeMusic, BOOKISH } from '../lib/music.js';
export { looksLikeMusic };
import { MORE, isMore, moreConnected, connectedMore, morePrepare, moreDetails, verifyMore, myStatus } from './moredebrid.js';

const AUDIO = /\.(mp3|m4a|m4b|aac|flac|ogg|oga|opus|wav|wma|mka|mp4a)$/i;
// Ebook files in the cloud: EPUB opens in the app's reader; the rest go to Kindle or another app.
export const EBOOK = /\.(epub|pdf|mobi|azw3?|fb2|djvu|cbz|cbr)$/i;
const fmtOf = (name) => (EBOOK.exec(name)?.[1] || '').toUpperCase();
const TB = 'https://api.torbox.app/v1/api';
const RD = 'https://api.real-debrid.com/rest/1.0';

const tbKey = () => debrid.get().torbox.trim();
const rdKey = () => debrid.get().realdebrid.trim();
export const tbConnected = () => !!tbKey();
export const rdConnected = () => !!rdKey();

const naturalSort = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
const baseName = (p) => String(p).split('/').pop();

// "Author - Title (Unabridged) [64kbps] {MP3}" -> "Author - Title"
export function cleanTitle(name) {
  return String(name)
    .replace(/\.(zip|rar|7z|m4b|mp3|epub|pdf|mobi|azw3?)$/i, '')
    .replace(/[._]+/g, ' ')
    .replace(/[\[({][^\])}]*[\])}]/g, ' ')
    .replace(/\b(a novel|unabridged|abridged|audiobook|audio ?book|\d{2,3} ?kbps|mp3|m4b|aac|flac|retail|vbr|cbr|epub|pdf|mobi|azw3|ebook)\b/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–]+|[\s\-–]+$/g, '')
    .trim() || String(name);
}

// Music in the same cloud (hidden unless "Show music too" is on): see lib/music.js.
export const showMusic = () => !!debrid.get().showMusic;

// Films and TV in the same cloud (Real-Debrid only gives the item's name):
// "Show.S01E02.1080p.WEB-DL.x265", "Movie (2023) 2160p BluRay", season packs…
const VIDEO = /\b(s\d{1,2}(e\d{1,3})?|season[\s._-]?\d+|\d{3,4}p|4k|uhd|hdr|x26[45]|h\.?26[45]|hevc|av1|web[\s._-]?(dl|rip)|blu[\s._-]?ray|bdrip|brrip|hdtv|dvdrip|remux|imax|nf|amzn|dsnp|hmax|atvp|ddp?\d|dts|aac2|10bit)\b|\.(mkv|avi|mp4|m4v|mov|wmv|iso|ts)$/i;
export const looksLikeVideo = (name) => VIDEO.test(String(name || '').replace(/[._]/g, ' ')) && !/\b(audio ?books?|unabridged|m4b|mp3)\b/i.test(String(name || ''));

// An audiobook packed as an .mp4 (AAC audio in an MP4 box, often with a still cover — 400 MB
// for a whole book): played when the item has no other audio and doesn't look like a film or TV.
const MP4 = /\.(mp4|m4v)$/i;
const fileName = (f) => f.name || f.short_name || f.path || '';
const noExt = (n) => baseName(n).replace(/\.[a-z0-9]{2,4}$/i, '');
export function audioOf(files, itemName = '', nameOf = fileName) {
  const a = (files || []).filter((f) => AUDIO.test(nameOf(f)));
  if (a.length || looksLikeVideo(noExt(itemName))) return a;
  return (files || []).filter((f) => MP4.test(nameOf(f)) && !looksLikeVideo(noExt(nameOf(f))));
}
// In your cloud list, only when the item is clearly a book (an ebook beside it, or a book-like name),
// so films in TorBox don't turn up as audiobooks.
const bookishMp4 = (it) => BOOKISH.test(it.name || '') || (it.files || []).some((f) => EBOOK.test(fileName(f)));
const TRACK_EXT = /\.[a-z0-9]{2,4}$/i;

// Looks like a person's name: 2–4 capitalised words, no digits or title words.
const TITLE_WORDS = /\b(the|of|and|a|an|in|on|to|for|how|why|what|my|your|our|with|from|book|vol|volume|part|series|habits|money|life|world|history|power|art)\b/i;
const nameLike = (s) => {
  const w = String(s).trim().split(/\s+/);
  return w.length >= 2 && w.length <= 4 && w.every((x) => /^[A-Z][\p{L}'.-]*$/u.test(x) || /^[A-Z]\.$/.test(x)) && !TITLE_WORDS.test(s);
};

// "Author - Title", or "Title - Author" when only the second half reads like a name.
export function splitAuthor(title) {
  const m = /^(.+?)\s[-–]\s(.+)$/.exec(title);
  // "Title by Author" ("Hero by Rhonda Byrne").
  const by = !m && /^(.+?)\s+by\s+(.+)$/i.exec(title);
  if (by && nameLike(by[2])) return { author: by[2].trim(), title: by[1].trim() };
  if (!m) return { author: '', title };
  const [, left, right] = m;
  const words = (x) => x.trim().split(/\s+/).length;
  // Only the second half reads like a name, or both do and it's the shorter one.
  if (nameLike(right) && (!nameLike(left) || words(right) < words(left))) return { author: right, title: left };
  return left.length < 40 ? { author: left, title: right } : { author: '', title };
}

/** The audio format of a set of files ("MP3", "M4B"…): the most common extension. */
export function audioFormat(files) {
  const n = {};
  for (const f of files || []) {
    const ext = /\.([a-z0-9]{2,4})$/i.exec(baseName(f.short_name || f.name || f.filename || f.path || f.uri || ''))?.[1];
    if (ext && AUDIO.test('x.' + ext)) n[ext.toUpperCase()] = (n[ext.toUpperCase()] || 0) + 1;
  }
  return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}

function toBook(prefix, source, id, name, files, extra = {}) {
  const clean = cleanTitle(name);
  const format = audioFormat(files) || audioFormat([{ name }]);
  const { author, title } = splitAuthor(clean);
  return {
    uid: `${prefix}:${id}`,
    source,
    kind: 'audio',
    title,
    author,
    cover: '',
    rawName: name,
    parts: files.length,
    ...(format ? { format } : {}),
    ...extra,
  };
}

// ---------------- TorBox ----------------
const tbHeaders = () => ({ Authorization: `Bearer ${tbKey()}` });

// TorBox answers much faster from its own cache; skip it only right after something
// changed (you added an item in the app, or pulled to refresh).
let tbStale = false;
async function tbList(kind, bypass = tbStale) {
  const data = await getJson(`${TB}/${kind}/mylist${bypass ? '?bypass_cache=true' : ''}`, { headers: tbHeaders(), fresh: true });
  return Array.isArray(data?.data) ? data.data : [];
}

const TB_KINDS = [
  ['torrents', 't', 'torrent_id'],
  ['usenet', 'u', 'usenet_id'],
  ['webdl', 'w', 'web_id'],
];

/**
 * How the car fetches a TorBox book's parts itself (app closed): each part's file, in the same
 * order the app plays them. { parts: [{ i, title, tb: { kind, param, id, fileId } }] } or null.
 * `lists`: TorBox lists already fetched (one request per kind for many books).
 */
export async function tbRecipe(book, lists = {}) {
  const [, code, id] = String(book?.uid || '').split(':');
  const k = TB_KINDS.find(([, c]) => c === code);
  if (!k || !id || !tbKey()) return null;
  const [kind, , param] = k;
  lists[kind] ||= await tbList(kind, false).catch(() => []);
  const it = lists[kind].find((x) => String(x.id) === id);
  if (!it || (code === 't' && !(it.download_finished || it.download_present))) return null;
  const files = audioOf(it.files, it.name)
    .map((f) => ({ ...f, name: f.short_name || baseName(f.name) }))
    .sort(naturalSort);
  if (!files.length) return null;
  return { parts: files.map((f, i) => ({ i, title: f.name.replace(TRACK_EXT, ''), tb: { kind, param, id, fileId: f.id } })) };
}
export const torboxKey = () => tbKey();

const memo = {};
const remember = (key, fn) => {
  const hit = memo[key];
  if (hit && Date.now() - hit.t < 60e3) return hit.p;
  const p = fn().catch((e) => {
    delete memo[key];
    throw e;
  });
  memo[key] = { t: Date.now(), p };
  return p;
};
export const forget = () => {
  Object.keys(memo).forEach((k) => delete memo[k]);
  tbStale = true;
};

// Most recent first: whichever is later — added to the cloud, or last played.
// Newest added first (what you played lately is under Continue listening, not moved up here).
const recentFirst = (list) => list.slice().sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
export const torboxLibrary = () => (tbConnected() ? remember('tb', torboxLibraryRaw).then(recentFirst) : Promise.resolve([]));
export const realdebridLibrary = () => (rdConnected() ? remember('rd', realdebridLibraryRaw).then(recentFirst) : Promise.resolve([]));

async function torboxLibraryRaw() {
  const bypass = tbStale;
  const lists = await Promise.all(TB_KINDS.map(([k]) => tbList(k, bypass).catch(() => [])));
  tbStale = false;
  const out = [];
  lists.forEach((items, i) => {
    const [, code] = TB_KINDS[i];
    for (const it of items) {
      const plain = (it.files || []).filter((f) => AUDIO.test(f.name || f.short_name || ''));
      const files = plain.length || !bookishMp4(it) ? plain : audioOf(it.files, it.name);
      const ebooks = files.length ? [] : (it.files || []).filter((f) => EBOOK.test(f.name || f.short_name || ''));
      if (!files.length && !ebooks.length) continue;
      if (files.length && !showMusic() && looksLikeMusic(it.name, it.files || [])) continue;
      const done = code !== 't' || !!(it.download_finished || it.download_present);
      const b = toBook('tb', 'tb', `${code}:${it.id}`, it.name, files.length ? files : ebooks, code === 't' && it.hash ? { hash: String(it.hash).toLowerCase() } : {});
      if (!files.length) Object.assign(b, { kind: 'text', format: fmtOf(ebooks[0].name || ebooks[0].short_name || '') });
      out.push({ ...b, addedAt: Date.parse(it.created_at) || 0, ...(done ? {} : { fetching: Number(it.progress) || 0 }) });
    }
  });
  return out.sort((a, b) => b.addedAt - a.addedAt);
}

// Items prepareMagnet just fetched, so opening them doesn't need another round trip.
const tbSeen = new Map();

async function tbDetails(book) {
  const [, code, id] = book.uid.split(':');
  const [kind, , param] = TB_KINDS.find(([, c]) => c === code);
  let it = tbSeen.get(`${code}:${id}`);
  tbSeen.delete(`${code}:${id}`);
  if (!it && kind === 'torrents') it = await tbOne(id);
  if (!it) it = (await tbList(kind, true)).find((x) => String(x.id) === id);
  // Removed from TorBox, or TorBox dropped it (inactive / expired): the book page offers other places to get it.
  if (!it || /inactive|expired/i.test(it.download_state || '')) throw Object.assign(new Error('This item is no longer in your TorBox account'), { gone: true });
  const done = code !== 't' || !!(it.download_finished || it.download_present);
  const pending = done ? null : { provider: 'torbox', hash: String(it.hash || '').toLowerCase(), progress: Number(it.progress) || 0, state: it.download_state || '' };
  const files = audioOf(it.files, it.name)
    .map((f) => ({ ...f, name: f.short_name || baseName(f.name) }))
    .sort(naturalSort);
  const tbLink = async (f) => {
    const r = await getJson(`${TB}/${kind}/requestdl?` + qs({ token: tbKey(), [param]: id, file_id: f.id, redirect: 'false' }), { fresh: true });
    if (!r?.data) throw new Error(r?.detail || 'TorBox did not return a link');
    return r.data;
  };
  const ebooks = (it.files || [])
    .filter((f) => EBOOK.test(f.name || f.short_name || ''))
    .map((f) => ({ name: f.short_name || baseName(f.name), format: fmtOf(f.short_name || f.name), size: Number(f.size) || 0, resolve: () => tbLink(f) }))
    .sort(naturalSort);
  if (!files.length && ebooks.length)
    return {
      ...book,
      kind: 'text',
      ...(code === 't' && it.hash ? { hash: String(it.hash).toLowerCase() } : {}),
      description: `${ebooks.length} ebook file${ebooks.length === 1 ? '' : 's'} in your TorBox ${kind === 'webdl' ? 'web downloads' : kind}.`,
      fetching: pending,
      tracks: [],
      ebooks,
    };
  const archives = files.length
    ? []
    : (it.files || [])
        .filter((f) => ARCHIVE_FILE.test(f.short_name || f.name || ''))
        .map((f) => ({ name: f.short_name || baseName(f.name), size: Number(f.size) || 0, resolve: async () => ({ url: await tbLink(f), name: f.short_name || baseName(f.name) }) }))
        .sort(naturalSort);
  return {
    ...book,
    ...(code === 't' && it.hash ? { hash: String(it.hash).toLowerCase() } : {}),
    description: archives.length
      ? `${archives.length} archive file${archives.length === 1 ? '' : 's'} in your TorBox — unpacked on the phone to play.`
      : `${files.length} audio file${files.length === 1 ? '' : 's'} in your TorBox ${kind === 'webdl' ? 'web downloads' : kind}.`,
    ebooks,
    archives,
    fetching: pending,
    tracks: files.map((f, i) => ({
      title: f.name.replace(TRACK_EXT, ''),
      mime: mimeFor(f.name),
      index: i,
      size: Number(f.size || f.bytes) || 0, // estimates the part's length before it plays
      // Download links expire, so they're requested right before playback.
      resolve: async () => {
        // Still downloading on TorBox: the link would be a partial file, so report progress instead.
        if (pending) {
          const st = await fetchStatus(book);
          if (!st.ready) throw pendingError(st);
        }
        const r = await getJson(`${TB}/${kind}/requestdl?` + qs({ token: tbKey(), [param]: id, file_id: f.id, redirect: 'false' }), { fresh: true });
        if (!r?.data) throw new Error(r?.detail || 'TorBox did not return a link');
        return r.data;
      },
    })),
  };
}

async function tbAdd(link) {
  const isMagnet = /^magnet:/i.test(link);
  const path = isMagnet ? '/torrents/createtorrent' : '/webdl/createwebdownload';
  const r = await sendForm(TB + path, 'POST', isMagnet ? { magnet: link } : { link }, tbHeaders());
  if (r && r.success === false) throw new Error(r.detail || 'TorBox rejected the link');
  return r?.detail || 'Added to TorBox';
}

/** Upload a .torrent file to TorBox. */
async function tbAddFile(file) {
  const form = new FormData();
  form.append('file', new Blob([await file.arrayBuffer()], { type: 'application/x-bittorrent' }), file.name || 'book.torrent');
  const res = await fetch(TB + '/torrents/createtorrent', { method: 'POST', headers: tbHeaders(), body: form });
  const r = await res.json().catch(() => null);
  if (!res.ok || (r && r.success === false)) throw new Error(r?.detail || `TorBox rejected the file (HTTP ${res.status})`);
  return r?.detail || 'Added to TorBox';
}

/**
 * An NZB (from your Usenet indexer) into TorBox's Usenet downloader. Ready within half a minute
 * (TorBox often has it already): a book stub to open; else it's left downloading there — it shows in
 * Your TorBox when done. Resolves { book } or { pending: true }.
 */
export async function sendNzbToTorbox(nzbUrl, name, onStatus) {
  if (!tbConnected()) throw new Error('Connect TorBox in Settings to send Usenet downloads there');
  onStatus?.('Sending to TorBox Usenet…');
  const form = new FormData();
  form.append('link', nzbUrl);
  if (name) form.append('name', String(name).slice(0, 200));
  const res = await fetch(TB + '/usenet/createusenetdownload', { method: 'POST', headers: tbHeaders(), body: form });
  const r = await res.json().catch(() => null);
  if (!res.ok || r?.success === false) throw new Error(r?.detail || `TorBox didn't take the NZB (HTTP ${res.status})`);
  const id = r?.data?.usenetdownload_id || r?.data?.id;
  forget();
  if (!id) return { pending: true };
  for (let i = 0; i < 12; i++) {
    const data = await getJson(`${TB}/usenet/mylist?` + qs({ id, bypass_cache: 'true' }), { headers: tbHeaders(), fresh: true }).catch(() => null);
    const it = (Array.isArray(data?.data) ? data.data[0] : data?.data) || null;
    if (it && (it.download_finished || it.download_present) && (it.files || []).length) {
      forget();
      return { book: toBook('tb', 'tb', `u:${it.id}`, it.name || name, it.files || []) };
    }
    onStatus?.(`TorBox is fetching it… ${it?.progress ? Math.round(it.progress * 100) + '%' : ''}`.trim());
    await sleep(2500);
  }
  return { pending: true };
}

// ---------------- Real-Debrid ----------------
const rdHeaders = () => ({ Authorization: `Bearer ${rdKey()}` });

// Links sent to Real-Debrid from a topic (Rapidgator, Nitroflare… — hosts TorBox doesn't take).
// Real-Debrid has no "folder" for these, so the app keeps the group: the topic's title and its
// host links. Each play asks Real-Debrid for fresh direct links (they expire).
export const rdSent = persisted('rdSent', []); // [{ id, title, author, links, files: [{ name, size }], at }]
const SENT_AUDIO = /\.(mp3|m4b|m4a|aac|ogg|opus|flac|wav)$/i;

/** Send host links to Real-Debrid as one book in Your Real-Debrid. Returns { files, playable }. */
export async function sendToRd(links, { title = '', author = '' } = {}) {
  const files = [];
  const ok = [];
  let err = '';
  for (const l of links) {
    try {
      const f = await unrestrict(l);
      files.push({ name: f.name, size: f.size, link: l });
      ok.push(l);
    } catch (e) {
      err = e.message;
    }
  }
  if (!files.length) throw new Error(err || 'Real-Debrid could not open these links');
  const id = Date.now().toString(36);
  rdSent.set((all) => [{ id, title: title || files[0].name, author, links: ok, files, at: Date.now() }, ...all.filter((x) => x.title !== title)].slice(0, 100));
  return { files, uid: `rd:l:${id}`, playable: files.filter((f) => SENT_AUDIO.test(f.name) || EBOOK.test(f.name)).length, audio: files.filter((f) => SENT_AUDIO.test(f.name)).length };
}
export const forgetSent = (id) => rdSent.set((all) => all.filter((x) => x.id !== id));

function sentBooks() {
  return rdSent.get().map((x) => {
    const audio = x.files.some((f) => SENT_AUDIO.test(f.name));
    const ebook = !audio && x.files.some((f) => EBOOK.test(f.name));
    return { uid: `rd:l:${x.id}`, source: 'rd', kind: ebook ? 'text' : 'audio', title: x.title, author: x.author || '', cover: '', parts: x.files.length, addedAt: x.at };
  });
}

// Real-Debrid's own Downloads list as books (for another phone that didn't send them), by uid.
const rdDownloaded = new Map();

/** Books from Real-Debrid's Downloads list that this phone doesn't keep itself. */
async function downloadBooks() {
  const list = [];
  for (let page = 1; page <= 3; page++) {
    const got = await getJson(`${RD}/downloads?limit=500&page=${page}`, { headers: rdHeaders(), fresh: true }).catch(() => []);
    if (!Array.isArray(got) || !got.length) break;
    list.push(...got);
    if (got.length < 500) break;
  }
  const known = new Set(rdSent.get().flatMap((x) => x.links || []));
  return groupDownloads(list, known).map((g) => {
    const uid = `rd:d:${g.key.slice(0, 80)}`;
    rdDownloaded.set(uid, g);
    const audio = g.files.some((f) => SENT_AUDIO.test(f.name));
    return { uid, source: 'rd', kind: audio ? 'audio' : 'text', title: g.title, author: '', cover: '', rawName: g.files[0].name, parts: g.files.length, addedAt: g.at };
  });
}

/** Real-Debrid's torrents, all of them (it gives a page at a time). */
// Archives (.zip / .rar / .7z, split .r00 / .partN.rar): not streamable, but the phone can
// download and unpack them, then play (lib/unpack.js — AudioYam issue #14, 29 Nov).
const ARCHIVE_FILE = /\.(zip|rar|7z|r\d\d)$|\.part\d+\.rar$/i;

async function rdTorrents() {
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const got = await getJson(`${RD}/torrents?limit=500&page=${page}`, { headers: rdHeaders(), fresh: true });
    if (!Array.isArray(got) || !got.length) break;
    all.push(...got);
    if (got.length < 500) break;
  }
  return all;
}

function sentDetails(book) {
  const x = rdSent.get().find((s) => `rd:l:${s.id}` === book.uid) || rdDownloaded.get(book.uid);
  if (!x) throw Object.assign(new Error('This one is no longer in your Real-Debrid list — send it again from its topic'), { gone: true });
  const fresh = async (f) => (await unrestrict(f.link)).url;
  const files = x.files.filter((f) => SENT_AUDIO.test(f.name)).sort(naturalSort);
  const ebooks = x.files.filter((f) => EBOOK.test(f.name)).map((f) => ({ name: f.name, format: fmtOf(f.name), size: f.size, resolve: () => fresh(f) }));
  if (!files.length && !ebooks.length) {
    const archives = x.files.filter((f) => ARCHIVE_FILE.test(f.name)).sort(naturalSort).map((f) => ({ name: f.name, size: f.size || 0, resolve: async () => ({ url: await fresh(f), name: f.name }) }));
    if (!archives.length) throw new Error('These files can’t be played here.');
    return { ...book, description: `${archives.length} archive file${archives.length === 1 ? '' : 's'} sent to your Real-Debrid — unpacked on the phone to play.`, tracks: [], archives };
  }
  const where = 'sent to your Real-Debrid';
  if (!files.length) return { ...book, kind: 'text', description: `${ebooks.length} ebook file${ebooks.length === 1 ? '' : 's'} ${where}.`, tracks: [], ebooks };
  return {
    ...book,
    description: `${files.length} audio file${files.length === 1 ? '' : 's'} ${where}.`,
    ebooks,
    tracks: files.map((f, i) => ({ title: f.name.replace(AUDIO, ''), mime: mimeFor(f.name), index: i, size: f.size || 0, resolve: () => fresh(f) })),
  };
}

async function realdebridLibraryRaw() {
  // Books sent from this phone, then Real-Debrid's Downloads list (books another phone sent).
  const sent = [...sentBooks(), ...(await downloadBooks())];
  const items = await rdTorrents().catch((e) => {
    if (sent.length) return [];
    throw e;
  });
  // The list endpoint has no file names, so show finished torrents whose name looks
  // like an audiobook; the detail view filters to audio files.
  return (items || [])
    .filter((t) => t.status === 'downloaded')
    .filter((t) => AUDIO.test(t.filename) || !/\.(mkv|avi|mp4|iso|exe|apk)$/i.test(t.filename))
    .filter((t) => !looksLikeVideo(t.filename))
    .filter((t) => showMusic() || !looksLikeMusic(t.filename))
    .map((t) => ({ ...toBook('rd', 'rd', t.id, t.filename, t.links || [], t.hash ? { hash: String(t.hash).toLowerCase() } : {}), addedAt: Date.parse(t.added) || 0 }))
    .concat(sent);
}

async function rdDetails(book) {
  if (book.uid.startsWith('rd:l:')) return sentDetails(book);
  if (book.uid.startsWith('rd:d:')) {
    if (!rdDownloaded.has(book.uid)) await downloadBooks(); // opened before the library loaded
    return sentDetails(book);
  }
  const id = book.uid.slice(3);
  let info;
  try {
    info = await getJson(`${RD}/torrents/info/${id}`, { headers: rdHeaders(), fresh: true });
  } catch (e) {
    // Deleted from Real-Debrid (it answers 404 "unknown_ressource").
    if (e.status === 404 || /404|unknown_ressource/i.test(e.message || '')) throw Object.assign(new Error('This one is no longer in your Real-Debrid list'), { gone: true });
    throw e;
  }
  if (/dead|error|virus/i.test(info?.status || '')) throw Object.assign(new Error('Real-Debrid dropped this one'), { gone: true });
  // Links map 1:1 onto the selected files, in file order.
  const selected = (info.files || []).filter((f) => f.selected).sort((a, b) => a.id - b.id);
  // Fewer links than files means Real-Debrid packed them into one archive: nothing to stream.
  const packedLinks = (info.links || []).length > 0 && (info.links || []).length < selected.length;
  const linked = (packedLinks ? [] : selected).map((f, i) => ({ name: baseName(f.path), link: (info.links || [])[i], size: Number(f.bytes) || 0 }));
  const files = audioOf(linked.filter((f) => f.link), info.filename || '').sort(naturalSort);
  const rdLink = async (f) => {
    const r = await sendForm(`${RD}/unrestrict/link`, 'POST', { link: f.link }, rdHeaders());
    if (!r?.download) throw new Error('Real-Debrid did not return a link');
    return r.download;
  };
  const ebooks = linked
    .filter((f) => f.link && EBOOK.test(f.name))
    .map((f) => ({ name: f.name, format: fmtOf(f.name), size: f.size, resolve: () => rdLink(f) }))
    .sort(naturalSort);
  if (!files.length && ebooks.length)
    return {
      ...book,
      kind: 'text',
      ...(info.hash ? { hash: String(info.hash).toLowerCase() } : {}),
      description: `${ebooks.length} ebook file${ebooks.length === 1 ? '' : 's'} in your Real-Debrid cloud.`,
      tracks: [],
      ebooks,
    };
  if (!files.length) {
    // Same book ready in TorBox? Play that copy instead.
    const hash = String(info.hash || book.hash || '').toLowerCase();
    if (hash && tbConnected()) {
      const tb = (await tbList('torrents').catch(() => [])).find((t) => String(t.hash || '').toLowerCase() === hash && (t.download_finished || t.download_present));
      if (tb) return tbDetails({ ...book, uid: `tb:t:${tb.id}`, source: 'tb', hash });
    }
    const packed = packedLinks || selected.some((f) => /\.(rar|zip|7z)$/i.test(f.path));
    // Archived on Real-Debrid: TorBox keeps the separate files, so fetch it there instead.
    if (packed && hash && tbConnected()) {
      try {
        const stub = await prepareMagnet('torbox', { hash, title: info.filename || book.title });
        return tbDetails({ ...book, uid: stub.uid, source: 'tb', hash, parts: stub.parts });
      } catch (e) {
        if (e.pending) {
          const err = new Error(`Real-Debrid packed this one into an archive, so it's being fetched from TorBox instead (${Math.round((e.pending.progress || 0) * 100)}%). Try again in a little while.`);
          err.pending = e.pending;
          throw err;
        }
        throw e;
      }
    }
    // Packed: the phone downloads and unpacks it (names come with each link).
    if (packed && (info.links || []).length) {
      const archives = info.links.map((l, i) => ({ name: `part${i + 1}`, size: 0, resolve: async () => { const u = await unrestrict(l); return { url: u.url, name: u.name }; } }));
      return { ...book, ...(info.hash ? { hash: String(info.hash).toLowerCase() } : {}), description: `Packed in an archive by Real-Debrid — unpacked on the phone to play.`, tracks: [], archives };
    }
    throw new Error(
      packed
        ? 'Real-Debrid packed this one into an archive (.rar/.zip), which can’t be streamed. Connect TorBox (it keeps the files separate) or add a different version.'
        : info.status && info.status !== 'downloaded'
          ? `Real-Debrid hasn’t finished this one yet (${info.status}${info.progress != null ? ` · ${info.progress}%` : ''}).`
          : 'This Real-Debrid torrent has no audio files (it may be an ebook or a video).'
    );
  }
  return {
    ...book,
    ...(info.hash ? { hash: String(info.hash).toLowerCase() } : {}),
    description: `${files.length} audio file${files.length === 1 ? '' : 's'} in your Real-Debrid cloud.`,
    ebooks,
    tracks: files.map((f, i) => ({
      title: f.name.replace(TRACK_EXT, ''),
      mime: mimeFor(f.name),
      index: i,
      size: Number(f.size || f.bytes) || 0, // estimates the part's length before it plays
      resolve: async () => {
        const r = await sendForm(`${RD}/unrestrict/link`, 'POST', { link: f.link }, rdHeaders());
        if (!r?.download) throw new Error('Real-Debrid did not return a link');
        return r.download;
      },
    })),
  };
}

/** Upload a .torrent file to Real-Debrid, then pick all its files. */
async function rdAddFile(file) {
  const res = await fetch(`${RD}/torrents/addTorrent`, { method: 'PUT', headers: { ...rdHeaders(), 'Content-Type': 'application/x-bittorrent' }, body: new Uint8Array(await file.arrayBuffer()) });
  const r = await res.json().catch(() => null);
  if (!res.ok || !r?.id) throw new Error(r?.error ? `Real-Debrid: ${r.error}` : `Real-Debrid rejected the file (HTTP ${res.status})`);
  await sendForm(`${RD}/torrents/selectFiles/${r.id}`, 'POST', { files: 'all' }, rdHeaders()).catch(() => {});
  return 'Added to Real-Debrid';
}

/** Add a .torrent file to TorBox or Real-Debrid. */
export async function addTorrentFile(provider, file) {
  if (!file) throw new Error('No file chosen');
  if (!/\.torrent$/i.test(file.name || '') && file.type !== 'application/x-bittorrent') throw new Error('Choose a .torrent file');
  if (isMore(provider)) throw new Error(`For ${MORE[provider].name}, paste the magnet link instead`);
  return provider === 'torbox' ? tbAddFile(file) : rdAddFile(file);
}

/** A file-host link (Rapidgator…) through Real-Debrid: { url, name, size } of a fast direct link. */
export async function unrestrict(link) {
  const r = await sendForm(`${RD}/unrestrict/link`, 'POST', { link }, rdHeaders());
  if (!r?.download) throw new Error(r?.error ? `Real-Debrid: ${r.error}` : 'Real-Debrid could not open that link');
  return { url: r.download, name: r.filename || 'file', size: Number(r.filesize) || 0 };
}

async function rdAdd(link) {
  if (/^magnet:/i.test(link)) {
    const r = await sendForm(`${RD}/torrents/addMagnet`, 'POST', { magnet: link }, rdHeaders());
    if (!r?.id) throw new Error('Real-Debrid rejected the magnet');
    await sendForm(`${RD}/torrents/selectFiles/${r.id}`, 'POST', { files: 'all' }, rdHeaders()).catch(() => {});
    return 'Added to Real-Debrid';
  }
  const r = await sendForm(`${RD}/unrestrict/link`, 'POST', { link }, rdHeaders());
  if (!r?.download) throw new Error('Real-Debrid could not unrestrict that link');
  return 'Link unrestricted';
}

// ---------------- shared ----------------
function pendingError(st) {
  const e = new Error(`${providerName(st.provider)} is still downloading this (${Math.round((st.progress || 0) * 100)}%)`);
  e.pending = st;
  return e;
}

/**
 * Live download status of a library item: { provider, ready, progress (0..1), state }.
 * Web/usenet downloads and anything we can't look up count as ready.
 */
export async function fetchStatus(book) {
  const [src, code, id] = book.uid.split(':');
  if (src === 'tb') {
    if (code !== 't') return { provider: 'torbox', ready: true, progress: 1 };
    const data = await getJson(`${TB}/torrents/mylist?` + qs({ id, bypass_cache: 'true' }), { headers: tbHeaders(), fresh: true });
    const it = Array.isArray(data?.data) ? data.data[0] : data?.data;
    if (!it) return { provider: 'torbox', ready: true, progress: 1 };
    return { provider: 'torbox', ready: !!(it.download_finished || it.download_present), progress: Number(it.progress) || 0, state: it.download_state || '', hash: String(it.hash || '').toLowerCase() };
  }
  if (src === 'rd') {
    const info = await getJson(`${RD}/torrents/info/${code}`, { headers: rdHeaders(), fresh: true });
    return { provider: 'realdebrid', ready: info.status === 'downloaded', progress: (Number(info.progress) || 0) / 100, state: info.status || '', hash: String(info.hash || '').toLowerCase() };
  }
  return { ready: true, progress: 1 };
}

export async function verify(provider, key) {
  key = key.trim();
  if (isMore(provider)) return verifyMore(provider, key);
  if (provider === 'torbox') {
    const r = await getJson(`${TB}/user/me`, { headers: { Authorization: `Bearer ${key}` }, fresh: true });
    return r?.data?.email || 'TorBox account';
  }
  const r = await getJson(`${RD}/user`, { headers: { Authorization: `Bearer ${key}` }, fresh: true });
  return `${r?.username || 'Real-Debrid'}${r?.type ? ` · ${r.type}` : ''}`;
}

export const addLink = (provider, link) => {
  if (!isMore(provider)) return provider === 'torbox' ? tbAdd(link.trim()) : rdAdd(link.trim());
  // AllDebrid, Premiumize, Debrid-Link: magnet links here.
  if (!/^magnet:/i.test(link.trim())) return Promise.reject(new Error('Paste a magnet link (magnet:?…)'));
  return addMagnetOnly(provider, { magnet: link.trim() });
};

/**
 * Is this cloud item an audiobook (has audio files)? TorBox items already list
 * their files; Real-Debrid's list has only a name, so its file list is checked.
 * Used to keep ebooks out of auto-send to qBittorrent.
 */
export async function hasAudio(book) {
  if (book.kind === 'text' || EBOOK.test(book.rawName || '')) return false;
  if (book.uid?.startsWith('tb:') || /^rd:[ld]:/.test(book.uid || '')) return book.kind === 'audio'; // file-host books: no torrent to ask about
  const info = await getJson(`${RD}/torrents/info/${book.uid.slice(3)}`, { headers: rdHeaders(), fresh: true });
  return audioOf(info.files, info.filename || '').length > 0;
}

export function details(book) {
  if (/^(ad|pm|dl|my):/.test(book.uid || '')) return moreDetails(book);
  return book.uid.startsWith('tb:') ? tbDetails(book) : rdDetails(book);
}

/** Can this book be deleted from your cloud by the app (TorBox, Real-Debrid)? */
export const cloudDeletable = (book) => /^tb:[tuw]:|^rd:(l:)?[^:]+$/.test(book?.uid || '') && !/^rd:d:/.test(book?.uid || '');

/** Delete a book from your TorBox / Real-Debrid (the files there go too). */
export async function deleteFromCloud(book) {
  const uid = String(book?.uid || '');
  const tb = /^tb:([tuw]):(.+)$/.exec(uid);
  if (tb) {
    const [path, idKey] = { t: ['/torrents/controltorrent', 'torrent_id'], u: ['/usenet/controlusenetdownload', 'usenet_id'], w: ['/webdl/controlwebdownload', 'webdl_id'] }[tb[1]];
    const res = await fetch(TB + path, { method: 'POST', headers: { ...tbHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ [idKey]: Number(tb[2]) || tb[2], operation: 'delete' }) });
    if (!res.ok) throw new Error(`TorBox didn't delete it (HTTP ${res.status})`);
  } else if (uid.startsWith('rd:l:')) {
    forgetSent(uid.slice(5)); // sent from a topic: only this phone kept it
  } else if (/^rd:[^:]+$/.test(uid)) {
    const res = await fetch(`${RD}/torrents/delete/${uid.slice(3)}`, { method: 'DELETE', headers: rdHeaders() });
    if (!res.ok && res.status !== 404) throw new Error(`Real-Debrid didn't delete it (HTTP ${res.status})`);
  } else throw new Error("This one can't be deleted from here — remove it on the service's website");
  forget();
}

/** A service's name for messages ("TorBox", "Real-Debrid", "AllDebrid"…). */
export const providerName = (p) => (STORE ? cloudNames.get()[p] || 'Your cloud service' : p === 'torbox' ? 'TorBox' : p === 'realdebrid' ? 'Real-Debrid' : MORE[p]?.name || 'your debrid service');

export async function search(term) {
  const [a, b] = await Promise.all([torboxLibrary().catch(() => []), realdebridLibrary().catch(() => [])]);
  return [...a, ...b].filter((x) => matches(term, `${x.title} ${x.author} ${x.rawName || ''}`));
}

// ---------------- magnet → stream ----------------
const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
function base32ToHex(s) {
  let bits = '';
  for (const c of s.toLowerCase()) {
    const v = B32.indexOf(c);
    if (v < 0) return '';
    bits += v.toString(2).padStart(5, '0');
  }
  let hex = '';
  for (let i = 0; i + 4 <= bits.length; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}

/** Info-hash (lowercase hex) from a magnet link or a raw hash. */
export function infoHash(magnet, hash) {
  let h = String(hash || '').trim();
  if (!h) h = (/xt=urn:btih:([a-z0-9]+)/i.exec(magnet || '') || [])[1] || '';
  if (/^[a-z2-7]{32}$/i.test(h)) h = base32ToHex(h);
  return /^[a-f0-9]{40}$/i.test(h) ? h.toLowerCase() : '';
}

export function magnetFor(magnet, hash, name) {
  if (magnet) return magnet;
  const h = infoHash('', hash);
  return h ? `magnet:?xt=urn:btih:${h}${name ? `&dn=${encodeURIComponent(name)}` : ''}` : '';
}

export const preferredProvider = (pref) =>
  pref === 'realdebrid' && rdConnected() ? 'realdebrid' : pref === 'torbox' && tbConnected() ? 'torbox' : moreConnected(pref) ? pref : tbConnected() ? 'torbox' : rdConnected() ? 'realdebrid' : connectedMore()[0] || null;

/** Every debrid service you've connected, the preferred one first. */
export const connectedProviders = (pref) => [preferredProvider(pref), tbConnected() && 'torbox', rdConnected() && 'realdebrid', ...connectedMore()].filter((p, i, a) => p && a.indexOf(p) === i);

/** Which of these hashes TorBox can stream instantly (one batched call). */
export async function torboxCached(hashes) {
  const list = [...new Set(hashes.filter(Boolean))];
  if (!tbConnected() || !list.length) return new Set();
  try {
    const r = await getJson(`${TB}/torrents/checkcached?` + qs({ hash: list.join(','), format: 'list', list_files: 'false' }), { headers: tbHeaders() });
    const data = r?.data;
    const found = Array.isArray(data) ? data.map((d) => d.hash) : data && typeof data === 'object' ? Object.keys(data) : [];
    return new Set(found.map((h) => String(h).toLowerCase()));
  } catch {
    return new Set();
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tbAudioCount = (it) => audioOf(it.files, it.name).length;

// One torrent by id: much faster than listing the whole account.
async function tbOne(id) {
  const data = await getJson(`${TB}/torrents/mylist?` + qs({ id, bypass_cache: 'true' }), { headers: tbHeaders(), fresh: true }).catch((e) => {
    logError('TorBox (file list)', e); // shows in Settings → Report a problem
    return null;
  });
  return (Array.isArray(data?.data) ? data.data[0] : data?.data) || null;
}

async function tbEnsure(magnet, hash, onStatus) {
  // The (60s-cached) account list usually already knows whether we have it.
  const items = await remember('tb-status', async () => tbList('torrents')).catch(() => []);
  let it = hash ? items.find((t) => String(t.hash || '').toLowerCase() === hash) : null;
  if (it) return (await tbOne(it.id)) || it;
  onStatus?.('Adding to TorBox…', null);
  let r;
  try {
    // TorBox can take a while to answer for torrents it doesn't have cached.
    r = await sendForm(`${TB}/torrents/createtorrent`, 'POST', { magnet }, tbHeaders(), { timeout: 60000 });
  } catch (e) {
    if (!e.timeout) throw e;
    // Slow answer, but it usually did add it: look for it before giving up.
    for (let i = 0; i < 3; i++) {
      await sleep(2000);
      const found = hash && (await tbList('torrents').catch(() => [])).find((t) => String(t.hash || '').toLowerCase() === hash);
      if (found) {
        forget();
        return (await tbOne(found.id)) || found;
      }
    }
    throw new Error('TorBox is slow to answer — it may still be adding it. Check again in a minute.');
  }
  if (r && r.success === false && !/already|duplicate/i.test(`${r.error} ${r.detail}`)) throw new Error(r.detail || 'TorBox rejected the magnet');
  forget();
  const id = r?.data?.torrent_id;
  if (id) {
    for (let i = 0; i < 6; i++) {
      it = await tbOne(id);
      if (it?.files?.length || it?.download_finished || it?.download_present) break;
      await sleep(700);
    }
    return it || { id, name: r.data.name || '', files: [] };
  }
  // Older API responses without an id: fall back to finding it by hash.
  for (let i = 0; i < 4 && !it; i++) {
    await sleep(1000);
    it = (await tbList('torrents')).find((t) => String(t.hash || '').toLowerCase() === hash);
  }
  return it;
}

async function rdEnsure(magnet, hash, onStatus) {
  const list = await rdTorrents();
  let t = (list || []).find((x) => String(x.hash || '').toLowerCase() === hash);
  if (!t) {
    onStatus?.('Adding to Real-Debrid…', null);
    const r = await sendForm(`${RD}/torrents/addMagnet`, 'POST', { magnet }, rdHeaders());
    if (!r?.id) throw new Error('Real-Debrid rejected the magnet');
    t = { id: r.id };
    forget();
  }
  return t;
}

/**
 * Put a magnet into the user's debrid account (reusing it when it's already
 * there) and wait briefly until it can stream. Resolves to a book stub whose
 * details list the audio files; throws a friendly "still downloading" error
 * when the service needs more time.
 */
export async function prepareMagnet(provider, { magnet, hash, title }, onStatus, { ebook = false } = {}) {
  const h = infoHash(magnet, hash);
  const m = magnetFor(magnet, h, title);
  if (!m) throw new Error('This result has no magnet link');
  // AllDebrid, Premiumize, Debrid-Link (sources/moredebrid.js).
  if (isMore(provider)) return morePrepare(provider, m, h, title, onStatus);

  if (provider === 'torbox') {
    let it = await tbEnsure(m, h, onStatus);
    const ready = (x) => x?.download_finished || x?.download_present;
    // An ebook torrent has no audio: its EPUB / PDF is what we wait for.
    const usable = (x) => tbAudioCount(x) || (ebook && (x.files || []).some((f) => EBOOK.test(f.name || f.short_name || ''))) || (!ebook && (x.files || []).some((f) => ARCHIVE_FILE.test(f.name || f.short_name || '')));
    let misses = 0;
    for (let i = 0; i < 16 && !(ready(it) && usable(it)); i++) {
      if (!ready(it) && i >= 8) break; // really downloading: hand over to "play when ready"
      // Ready and its files are listed, but none fit (an ebook, a .zip, .aax…): say so now, not after half a minute.
      if (ready(it) && (it.files || []).length) break;
      onStatus?.(ready(it) ? 'Getting the file list…' : 'TorBox is fetching it…', ready(it) ? 1 : Number(it?.progress) || 0);
      await sleep(i < 6 ? 1000 : 2500);
      const fresh = await tbOne(it.id);
      if (fresh) (it = fresh), (misses = 0);
      else if (++misses >= 3) throw new Error("TorBox isn't answering right now — try again in a minute (status.torbox.app)");
    }
    if (!ready(it)) {
      forget();
      const e = new Error(`Downloading on TorBox (${Math.round((it?.progress || 0) * 100)}%)`);
      e.pending = { provider, hash: String(it?.hash || h).toLowerCase(), progress: Number(it?.progress) || 0 };
      throw e;
    }
    if (!usable(it)) {
      const names = (it.files || []).map((f) => f.name || f.short_name || '');
      logError('TorBox', `${ebook ? 'ebook' : 'audio'} not found in "${it.name || title || ''}" — files: ${names.slice(0, 6).join(', ') || 'none listed'}`);
      if (!names.length) throw new Error("TorBox hasn't listed this torrent's files yet — try again in a minute");
      if (!ebook && names.some((n) => EBOOK.test(n))) throw new Error('This one is an ebook, not an audiobook — use Read instead');
      const kinds = [...new Set(names.map((n) => (/\.([a-z0-9]{2,5})$/i.exec(n)?.[1] || '').toUpperCase()).filter(Boolean))].slice(0, 4).join(', ');
      throw new Error(`${ebook ? 'That torrent has no ebook files' : 'That torrent has no playable audio files'}${kinds ? ` (it has ${kinds})` : ''}`);
    }
    forget();
    tbSeen.set(`t:${it.id}`, it);
    return toBook('tb', 'tb', `t:${it.id}`, it.name || title, it.files || []);
  }

  let t = await rdEnsure(m, h, onStatus);
  for (let i = 0; i < 12; i++) {
    const info = await getJson(`${RD}/torrents/info/${t.id}`, { headers: rdHeaders(), fresh: true });
    if (info.status === 'waiting_files_selection') {
      await sendForm(`${RD}/torrents/selectFiles/${t.id}`, 'POST', { files: 'all' }, rdHeaders()).catch(() => {});
    } else if (info.status === 'downloaded') {
      forget();
      return toBook('rd', 'rd', t.id, info.filename || title, info.links || []);
    } else if (/error|dead|virus|magnet_error/.test(info.status)) {
      throw new Error(`Real-Debrid could not fetch this torrent (${info.status})`);
    }
    onStatus?.('Real-Debrid is fetching it…', (Number(info.progress) || 0) / 100);
    await sleep(i < 4 ? 1000 : 2500);
  }
  forget();
  const e = new Error('Downloading on Real-Debrid');
  e.pending = { provider, hash: h, progress: 0 };
  throw e;
}

/**
 * Direct download links for a result: puts it in the account (or reuses it),
 * waits briefly until the service has it, then lists every file with a
 * resolver for its link. TorBox can also zip the whole folder.
 * Resolves { provider, name, files: [{ name, size, resolve }], zip? }.
 */
export async function downloadLinks(provider, { magnet, hash, title }, onStatus) {
  const h = infoHash(magnet, hash);
  const m = magnetFor(magnet, h, title);
  if (!m) throw new Error('This result has no magnet link');
  // Another service: its files once it has them, each link fetched when tapped.
  if (isMore(provider)) {
    const stub = await morePrepare(provider, m, h, title, onStatus).catch((e) => {
      throw e.pending ? new Error(`Still downloading on ${MORE[provider].name} — links work once it's finished`) : e;
    });
    const d = await moreDetails(stub);
    const files = [...(d.tracks || []).map((t) => ({ name: t.title, size: t.size, resolve: t.resolve })), ...(d.ebooks || [])];
    return { provider, name: stub.rawName || title, files, zip: null };
  }
  if (provider === 'torbox') {
    let it = await tbEnsure(m, h, onStatus);
    const ready = (x) => x?.download_finished || x?.download_present;
    for (let i = 0; i < 10 && !ready(it); i++) {
      onStatus?.('TorBox is fetching it…', Number(it?.progress) || 0);
      await sleep(i < 5 ? 1000 : 2500);
      it = (await tbOne(it.id)) || it;
    }
    forget();
    if (!ready(it)) throw new Error(`Still downloading on TorBox (${Math.round((Number(it?.progress) || 0) * 100)}%) — links work once it's finished`);
    const link = (extra) => async () => {
      const r = await getJson(`${TB}/torrents/requestdl?` + qs({ token: tbKey(), torrent_id: it.id, redirect: 'false', ...extra }), { fresh: true });
      if (!r?.data) throw new Error(r?.detail || 'TorBox did not return a link');
      return r.data;
    };
    const files = (it.files || [])
      .map((f) => ({ name: f.short_name || baseName(f.name), size: Number(f.size) || 0, resolve: link({ file_id: f.id }) }))
      .sort(naturalSort);
    return { provider, name: it.name || title, files, zip: files.length > 1 ? link({ zip_link: 'true' }) : null };
  }
  const t = await rdEnsure(m, h, onStatus);
  for (let i = 0; i < 12; i++) {
    const info = await getJson(`${RD}/torrents/info/${t.id}`, { headers: rdHeaders(), fresh: true });
    if (info.status === 'waiting_files_selection') {
      await sendForm(`${RD}/torrents/selectFiles/${t.id}`, 'POST', { files: 'all' }, rdHeaders()).catch(() => {});
    } else if (info.status === 'downloaded') {
      forget();
      const selected = (info.files || []).filter((f) => f.selected).sort((a, b) => a.id - b.id);
      const links = info.links || [];
      // Fewer links than files: Real-Debrid packed them into archive(s).
      const rows = links.length === selected.length ? selected.map((f, i) => ({ name: baseName(f.path), size: Number(f.bytes) || 0, link: links[i] })) : links.map((l, i) => ({ name: `${info.filename || title}${links.length > 1 ? ` (part ${i + 1})` : ''} [archive]`, size: 0, link: l }));
      const files = rows
        .map((f) => ({
          name: f.name,
          size: f.size,
          resolve: async () => {
            const r = await sendForm(`${RD}/unrestrict/link`, 'POST', { link: f.link }, rdHeaders());
            if (!r?.download) throw new Error('Real-Debrid did not return a link');
            return r.download;
          },
        }))
        .sort(naturalSort);
      return { provider, name: info.filename || title, files, zip: null };
    } else if (/error|dead|virus|magnet_error/.test(info.status)) {
      throw new Error(`Real-Debrid could not fetch this torrent (${info.status})`);
    }
    onStatus?.('Real-Debrid is fetching it…', (Number(info.progress) || 0) / 100);
    await sleep(i < 4 ? 1000 : 2500);
  }
  forget();
  throw new Error('Still downloading on Real-Debrid — links work once it has finished');
}

/** Add without waiting. */
export async function addMagnetOnly(provider, { magnet, hash, title }) {
  const h = infoHash(magnet, hash);
  const m = magnetFor(magnet, h, title);
  if (!m) throw new Error('This result has no magnet link');
  if (isMore(provider)) {
    await morePrepare(provider, m, h, title).catch((e) => {
      if (!e.pending) throw e;
    });
    return `Added to ${MORE[provider].name}`;
  }
  if (provider === 'torbox') await tbEnsure(m, h);
  else {
    const t = await rdEnsure(m, h);
    await sendForm(`${RD}/torrents/selectFiles/${t.id}`, 'POST', { files: 'all' }, rdHeaders()).catch(() => {});
  }
  forget();
  return provider === 'torbox' ? 'Added to TorBox' : 'Added to Real-Debrid';
}

/**
 * Status of everything already in the user's debrid accounts, keyed by
 * info-hash: { provider, ready, progress (0..1), state, seeds }.
 */
// One entry per hash (TorBox first, as before) plus .both = { torbox, realdebrid }.
function setBoth(out, hash, provider, st) {
  const cur = out.get(hash);
  const both = { ...(cur?.both || {}), [provider]: st };
  out.set(hash, { ...(cur && cur.provider === 'torbox' ? cur : st), both });
}

export async function accountStatus() {
  const out = new Map();
  const jobs = [];
  if (tbConnected())
    jobs.push(
      remember('tb-status', async () => tbList('torrents'))
        .then((items) => {
          for (const t of items) {
            if (!t.hash) continue;
            setBoth(out, String(t.hash).toLowerCase(), 'torbox', {
              provider: 'torbox',
              ready: !!(t.download_finished || t.download_present),
              progress: Number(t.progress) || 0,
              state: t.download_state || '',
              seeds: t.seeds,
            });
          }
        })
        .catch(() => {})
    );
  if (rdConnected())
    jobs.push(
      remember('rd-status', rdTorrents)
        .then((items) => {
          for (const t of items || []) {
            if (!t.hash) continue;
            setBoth(out, String(t.hash).toLowerCase(), 'realdebrid', {
              provider: 'realdebrid',
              ready: t.status === 'downloaded',
              progress: (Number(t.progress) || 0) / 100,
              state: t.status || '',
              seeds: t.seeders,
            });
          }
        })
        .catch(() => {})
    );
  if (moreConnected('mydebrid'))
    jobs.push(
      remember('my-status', myStatus)
        .then((items) => {
          for (const t of items) if (t.hash) setBoth(out, t.hash, 'mydebrid', { provider: 'mydebrid', ...t });
        })
        .catch(() => {})
    );
  await Promise.all(jobs);
  return out;
}

/**
 * Seeders of torrents whose source didn't say (AudiobookBay): TorBox looks the hash up on
 * the BitTorrent network. hash -> number (missing when it couldn't tell). A few at a time.
 */
const seedCache = new Map();
export async function torrentSeeds(hashes) {
  const out = {};
  if (!tbConnected()) return out;
  const todo = [...new Set(hashes.map((h) => String(h || '').toLowerCase()).filter(Boolean))].slice(0, 12);
  await Promise.all(
    todo.map(async (h) => {
      if (seedCache.has(h)) return (out[h] = seedCache.get(h));
      try {
        const r = await getJson(`${TB}/torrents/torrentinfo?` + qs({ hash: h, timeout: 8 }), { headers: tbHeaders(), timeout: 12000, fresh: true });
        const n = Number(r?.data?.seeds ?? r?.data?.seeders);
        // 0 can just mean TorBox couldn't reach the swarm in time: only a real count is used.
        if (Number.isFinite(n) && n > 0) seedCache.set(h, n), (out[h] = n);
      } catch {}
    })
  );
  return out;
}
