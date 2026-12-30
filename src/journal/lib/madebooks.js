// Books you make yourself, kept on this phone: several books combined into one, a book split
// into several (files from your phone folders, files you added, finished downloads), and a book
// given as an RSS feed (LibriVox, Audiobookshelf, private feeds). The books they came from are
// hidden from Library until you undo it (book ⋯ menu).
import { persisted, library } from '../../lib/store.js';
import { downloads } from './downloads.js';
import { localCfg } from '../sources/local.js';
import { commonStart, cutTracks, pieceTitles, feedOrder } from '../../lib/madebooks-core.js';

// books: uid -> { uid, source, kind, title, author, cover, duration, tracks, from, group, how, addedAt }
// hidden: uid of a book that's now inside a made one -> the made book's uid (or its split group)
export const madeBooks = persisted('madeBooks', { books: {}, hidden: {} });

const hash = (s) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};
const noExt = (n) => String(n || '').replace(/\.[a-z0-9]{2,4}$/i, '');

export const madeBook = (uid) => madeBooks.get().books[uid] || null;
export const hiddenSet = (m = madeBooks.get()) => new Set(Object.keys(m.hidden || {}));
export const isRss = (uid) => String(uid || '').startsWith('rss:');

/** The files of a book you have on this phone, in order ([{ title, url, duration, size }]), or null. */
export function phoneTracks(book) {
  if (!book || book.kind === 'text') return null;
  const made = madeBook(book.uid);
  if (made && made.how !== 'rss') return made.tracks;
  const d = downloads.get()[book.uid];
  if (d?.status === 'done' && d.tracks?.length) return d.tracks.map((t) => ({ title: t.title, url: t.uri, duration: t.duration || 0, ...(t.offset ? { offset: t.offset } : {}) }));
  const b = (localCfg.get().books || []).find((x) => x.uid === book.uid);
  if (b?.kind === 'audio' && b.files?.length) return b.files.map((f) => ({ title: noExt(f.name), url: f.uri, size: f.size || 0 }));
  return null;
}

/** Can this book be combined / split (its files are on the phone)? */
export const canRemake = (book) => !!phoneTracks(book)?.length;

/** Every book whose files are on the phone, for "Combine with…" (newest first, `except` left out). */
export function remakeable(except = '') {
  const hidden = hiddenSet();
  const seen = new Set([except]);
  const out = [];
  const add = (b) => {
    if (!b?.uid || seen.has(b.uid) || hidden.has(b.uid) || b.kind === 'text' || !canRemake(b)) return;
    seen.add(b.uid);
    out.push(b);
  };
  Object.values(madeBooks.get().books).filter((b) => b.how !== 'rss').sort((a, b) => b.addedAt - a.addedAt).forEach(add);
  Object.values(downloads.get()).filter((d) => d?.status === 'done').sort((a, b) => (b.at || 0) - (a.at || 0)).forEach((d) => add(d.book));
  (localCfg.get().books || []).slice().sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).forEach(add);
  return out;
}

const sumDur = (tracks) => (tracks.every((t) => t.duration > 0) ? tracks.reduce((a, t) => a + t.duration, 0) : 0);

/** Several books (in this order) as one. Returns the new book. */
export function combine(books) {
  const list = books.filter((b) => canRemake(b));
  if (list.length < 2) throw new Error('Pick at least two books to combine');
  const tracks = list.flatMap((b) => phoneTracks(b).map((t) => ({ ...t, title: list.length > 1 && !t.title ? b.title : t.title })));
  const uid = 'made:' + hash(list.map((b) => b.uid).join('|'));
  const book = {
    uid,
    source: 'made',
    kind: 'audio',
    title: commonStart(list.map((b) => b.title)) || list[0].title,
    author: list.find((b) => b.author)?.author || '',
    cover: list.find((b) => b.cover)?.cover || '',
    duration: sumDur(tracks),
    parts: tracks.length,
    tracks,
    from: list.map((b) => b.uid),
    how: 'join',
    addedAt: Date.now(),
  };
  madeBooks.set((m) => ({ books: { ...m.books, [uid]: book }, hidden: { ...m.hidden, ...Object.fromEntries(book.from.map((u) => [u, uid])) } }));
  return book;
}

/** One book as several, cut before each file index in `cuts`. Returns the new books. */
export function split(book, cuts) {
  const tracks = phoneTracks(book);
  if (!tracks?.length) throw new Error("This book's files aren't on the phone");
  const pieces = cutTracks(tracks, cuts);
  if (pieces.length < 2) throw new Error('Tap between two files to start a new book');
  const titles = pieceTitles(book.title, pieces);
  const group = 'made:' + hash(book.uid + '|' + cuts.join(','));
  const now = Date.now();
  const made = pieces.map((p, i) => ({
    uid: `${group}-${i + 1}`,
    source: 'made',
    kind: 'audio',
    title: titles[i],
    author: book.author || '',
    cover: book.cover || '',
    duration: sumDur(p),
    parts: p.length,
    tracks: p,
    from: [book.uid],
    group,
    how: 'split',
    addedAt: now - i, // in order, the first on top
  }));
  madeBooks.set((m) => ({ books: { ...m.books, ...Object.fromEntries(made.map((b) => [b.uid, b])) }, hidden: { ...m.hidden, [book.uid]: group } }));
  return made;
}

/** A book on this phone by its id (made, downloaded or in a phone folder), or null. */
export function phoneBook(uid) {
  return madeBook(uid) || downloads.get()[uid]?.book || (localCfg.get().books || []).find((b) => b.uid === uid) || null;
}

/** Undo a combine / split: the made book(s) go, the books they came from are back. */
export function undoMade(uid) {
  const b = madeBook(uid);
  if (!b) return;
  const group = b.group || uid;
  madeBooks.set((m) => ({
    books: Object.fromEntries(Object.entries(m.books).filter(([k, x]) => k !== uid && !(b.group && x.group === b.group))),
    hidden: Object.fromEntries(Object.entries(m.hidden).filter(([, v]) => v !== group)),
  }));
}

// ---- a book from an RSS feed -------------------------------------------------------------

/** The book a parsed feed gives ({ podcast, episodes } from podcasts.parseFeed). */
export function bookFromFeed(feedUrl, { podcast, episodes }) {
  const eps = feedOrder(episodes);
  if (!eps.length) throw new Error('No audio files in that feed');
  const tracks = eps.map((e) => ({ title: e.title, url: e.url, duration: e.duration || 0, size: e.size || 0, ...(/\.(m4b|m4a|mp3|ogg|opus|aac|flac)(?:$|\?)/i.exec(e.url) ? { ext: RegExp.$1.toLowerCase() } : {}) }));
  return {
    uid: 'rss:' + encodeURIComponent(feedUrl),
    source: 'rss',
    kind: 'audio',
    title: podcast.title || 'Book',
    author: podcast.author || '',
    cover: podcast.cover || '',
    description: podcast.description || '',
    duration: sumDur(tracks),
    parts: tracks.length,
    tracks,
    feedUrl,
    how: 'rss',
    addedAt: Date.now(),
  };
}

/** Keep a feed's book on this phone and in your Library. */
export function keepFeedBook(book) {
  madeBooks.set((m) => ({ ...m, books: { ...m.books, [book.uid]: book } }));
  library.set((lib) => (lib[book.uid] ? lib : { ...lib, [book.uid]: { uid: book.uid, source: 'rss', kind: 'audio', title: book.title, author: book.author, cover: book.cover, duration: book.duration, addedAt: Date.now() } }));
}

/** Playable details of a made / feed book (a feed book not on this phone yet — from another device — is read again). */
export async function madeDetails(book) {
  let b = madeBook(book.uid);
  if (!b && isRss(book.uid)) {
    const feedUrl = decodeURIComponent(book.uid.slice(4));
    const { readFeed } = await import('../sources/podcasts.js');
    b = bookFromFeed(feedUrl, await readFeed(feedUrl));
    madeBooks.set((m) => ({ ...m, books: { ...m.books, [b.uid]: b } }));
  }
  if (!b) throw new Error('This book was made on another phone — combine / split it here again');
  return { ...book, ...b, tracks: b.tracks.map((t, i) => ({ ...t, index: i })), ...(b.how === 'rss' ? {} : { offline: true }) };
}
