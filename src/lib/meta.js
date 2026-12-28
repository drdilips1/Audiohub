// Metadata lookups for items that arrive without covers or proper titles —
// debrid files, addon results, Goodreads imports. Providers are tried in the
// order configured in Settings until one returns a confident match:
//   Audible catalog → Apple Books → Google Books → Open Library
// Results (including misses) are cached on the device.
import { useEffect, useState } from 'preact/hooks';
import { getJson, qs } from './http.js';
import { persisted, settings } from './store.js';
import { words, mainTitle } from './match.js';
import { stripHtml } from './format.js';
import { audibleRating, audible as audibleCat, googleBooks } from '../sources/catalogs.js';
import { backgroundTurn } from './foreground.js';

export const PROVIDERS = {
  audible: { name: 'Audible', blurb: 'Audiobook covers, narrators, series & runtime' },
  apple: { name: 'iTunes Store / Apple Books', blurb: 'Audiobook covers & descriptions' },
  google: { name: 'Google Books', blurb: 'Covers & descriptions for most books' },
  openlibrary: { name: 'Open Library', blurb: 'Open catalogue, good for older titles' },
  applebooks: { name: 'Apple Books (ebooks)', blurb: 'Print-edition covers for books with no audiobook' },
  goodreads: { name: 'Goodreads covers', blurb: 'The cover Goodreads shows, for almost any book' },
};

const cache = persisted('metaCache', {}, { delay: 3000 });
// Details you picked yourself ("Find cover & details" on a book page): uid -> meta.
export const metaFixes = persisted('metaFixes', {});
export const fixFor = (uid) => (uid && metaFixes.get()[uid]) || null;
export function setFix(uid, meta) {
  metaFixes.set((all) => {
    const next = { ...all };
    if (meta) next[uid] = { ...meta, fixed: true };
    else delete next[uid];
    return next;
  });
}
const MISS_TTL = 3 * 24 * 3600e3;

/** Turn a release name into a search string: drop brackets, formats, uploader noise. */
export function queryFor(book) {
  const raw = book.rawName || [book.title, book.author].filter(Boolean).join(' ');
  return String(raw)
    .replace(/\.(m4b|mp3|m4a|flac|zip|rar|epub|pdf)$/i, '')
    .replace(/[._]+/g, ' ')
    .replace(/[\[({][^\])}]*[\])}]/g, ' ')
    .replace(/\|/g, ' ')
    .replace(/\b(a novel|a memoir|unabridged|abridged|audiobook|audio ?book|english|retail|\d{2,3} ?kbps|vbr|cbr|mp3|m4b|aac|flac|read by|narrated by|\d{3,4}p|web|dl)\b/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const keyFor = (q) => words(q).join(' ');

// A hit is trusted when most of its title words appear in what we searched for.
function plausible(query, title) {
  const q = new Set(words(query));
  const t = words(String(title).replace(/[:(].*$/, ''));
  if (!t.length) return false;
  return t.filter((w) => q.has(w)).length / t.length >= 0.6;
}

const hiRes = (u) => (u ? u.replace(/^http:/, 'https:') : '');

const lookups = {
  async audible(q) {
    const d = await getJson(
      'https://api.audible.com/1.0/catalog/products?' +
        qs({
          keywords: q,
          num_results: 5,
          products_sort_by: 'Relevance',
          response_groups: 'contributors,product_desc,product_attrs,media,series,category_ladders,rating',
          image_sizes: '500,1024',
        }),
      { timeout: 12000 }
    );
    const p = (d.products || []).find((x) => plausible(q, x.title));
    if (!p) return null;
    const img = p.product_images || {};
    return {
      title: p.title,
      subtitle: p.subtitle || '',
      author: (p.authors || []).map((a) => a.name).slice(0, 2).join(', '),
      narrator: (p.narrators || []).map((a) => a.name).slice(0, 2).join(', '),
      cover: img['1024'] || img['500'] || '',
      description: stripHtml(p.publisher_summary || p.merchandising_summary || ''),
      publisher: p.publisher_name || '',
      series: p.series?.[0] ? `${p.series[0].title}${p.series[0].sequence ? ` #${p.series[0].sequence}` : ''}` : '',
      runtime: p.runtime_length_min ? p.runtime_length_min * 60 : 0,
      year: (p.release_date || '').slice(0, 4),
      genres: [...new Set((p.category_ladders || []).flatMap((l) => (l.ladder || []).map((x) => x.name)).filter(Boolean))],
      asin: p.asin,
      ...audibleRating(p),
      source: 'Audible',
    };
  },
  async apple(q) {
    const d = await getJson('https://itunes.apple.com/search?' + qs({ term: q, media: 'audiobook', limit: 5 }), { timeout: 12000 });
    const r = (d.results || []).find((x) => plausible(q, x.collectionName || x.trackName));
    if (!r) return null;
    return {
      title: (r.collectionName || r.trackName || '').replace(/\s*\((unabridged|abridged)\)\s*$/i, ''),
      author: r.artistName || '',
      cover: hiRes((r.artworkUrl100 || r.artworkUrl60 || '').replace(/\/\d+x\d+bb\./, '/600x600bb.')),
      description: stripHtml(r.description || ''),
      year: (r.releaseDate || '').slice(0, 4),
      source: 'Apple Books',
    };
  },
  async google(q) {
    const d = await getJson('https://www.googleapis.com/books/v1/volumes?' + qs({ q, maxResults: 5, printType: 'books' }), { timeout: 12000 });
    const v = (d.items || []).map((i) => i.volumeInfo || {}).find((x) => plausible(q, x.title));
    if (!v) return null;
    const links = v.imageLinks || {};
    return {
      title: v.title,
      subtitle: v.subtitle || '',
      author: (v.authors || []).slice(0, 2).join(', '),
      cover: hiRes((links.extraLarge || links.large || links.medium || links.thumbnail || '').replace(/&edge=curl/, '').replace(/zoom=1/, 'zoom=2')),
      description: stripHtml(v.description || ''),
      year: (v.publishedDate || '').slice(0, 4),
      genres: v.categories || [],
      source: 'Google Books',
    };
  },
  async applebooks(q) {
    const d = await getJson('https://itunes.apple.com/search?' + qs({ term: q, media: 'ebook', limit: 5 }), { timeout: 12000 });
    const r = (d.results || []).find((x) => plausible(q, x.trackName));
    if (!r) return null;
    return {
      title: r.trackName || '',
      author: r.artistName || '',
      cover: hiRes((r.artworkUrl100 || r.artworkUrl60 || '').replace(/\/\d+x\d+bb\./, '/600x600bb.')),
      description: stripHtml(r.description || ''),
      year: (r.releaseDate || '').slice(0, 4),
      genres: r.genres || [],
      source: 'Apple Books',
    };
  },
  // Goodreads' cover for a title (through bookcover.longitood.com, a small open service).
  async goodreads(q) {
    const t = mainTitle(q.replace(/\s+by\s+.*$/i, ''));
    const d = await getJson('https://bookcover.longitood.com/bookcover?' + qs({ book_title: t }), { timeout: 12000 });
    if (!d?.url) return null;
    return { title: t, author: '', cover: hiRes(d.url), source: 'Goodreads' };
  },
  async openlibrary(q) {
    const d = await getJson('https://openlibrary.org/search.json?' + qs({ q, limit: 5, fields: 'key,title,author_name,cover_i,first_publish_year,subject' }), { timeout: 12000 });
    const w = (d.docs || []).find((x) => plausible(q, x.title));
    if (!w) return null;
    return {
      title: w.title,
      author: (w.author_name || []).slice(0, 2).join(', '),
      cover: w.cover_i ? `https://covers.openlibrary.org/b/id/${w.cover_i}-L.jpg` : '',
      year: w.first_publish_year || '',
      genres: (w.subject || []).slice(0, 15),
      source: 'Open Library',
    };
  },
};

export function enabledProviders() {
  const st = settings.get().metaProviders || {};
  // Providers added since the order was saved come at the end.
  const saved = settings.get().metaOrder || [];
  const order = [...saved, ...Object.keys(PROVIDERS).filter((k) => !saved.includes(k))];
  return order.filter((k) => lookups[k] && st[k] !== false);
}

// Small queue so a page of 30 covers doesn't fire 120 requests at once.
// Covers come first; extra details for books that already have a cover (e.g. the author
// of a phone book) wait until no cover is waiting, one at a time.
let active = 0;
const queue = [];
const later = [];
const pending = new Map();
function schedule(fn, low = false, urgent = false) {
  // The book you're opening or playing: straight away, never behind a page of tile covers
  // (owner, 29 Dec: instant copies took 2 minutes to start — Play waited at the back of this queue).
  if (urgent) return Promise.resolve().then(fn);
  return new Promise((resolve, reject) => {
    (low ? later : queue).push({ fn, resolve, reject });
    pump();
  });
}
function pump() {
  while ((active < 3 && queue.length) || (active === 0 && later.length)) {
    const { fn, resolve, reject } = queue.length ? queue.shift() : later.shift();
    active++;
    backgroundTurn()
      .then(fn)
      .then(resolve, reject)
      .finally(() => {
        active--;
        pump();
      });
  }
}

/** Best metadata for a book (merged across providers); null when nothing matched. */
export function lookup(book, { fresh = false, urgent = false } = {}) {
  const q = queryFor(book);
  const key = keyFor(q);
  if (!key) return Promise.resolve(null);
  const hit = cache.get()[key];
  // Entries saved before genres were collected are refreshed once.
  const stale = hit?.v && (!Array.isArray(hit.v.genres) || (hit.v.source === 'Audible' && !hit.v.asin));
  if (!fresh && !stale && hit && (hit.v || Date.now() - hit.t < MISS_TTL)) return Promise.resolve(hit.v);
  if (pending.has(key) && !urgent) return pending.get(key);
  const p = schedule(async () => {
    let merged = null;
    for (const name of enabledProviders()) {
      let r = null;
      try {
        r = await lookups[name](q);
      } catch {}
      if (!r) continue;
      const genres = [...new Set([...(merged?.genres || []), ...(r.genres || [])])];
      merged = merged ? { ...r, ...Object.fromEntries(Object.entries(merged).filter(([, v]) => v)) } : r;
      merged.genres = genres;
      if (merged.cover && merged.description) break;
    }
    // Saved copy: description shortened (the book page loads the full one from its source).
    const saved = merged?.description?.length > 900 ? { ...merged, description: merged.description.slice(0, 900) + '…' } : merged;
    cache.set((c) => ({ ...c, [key]: { t: Date.now(), v: saved } }));
    return merged;
  }, !!book.cover, urgent).finally(() => pending.get(key) === p && pending.delete(key));
  pending.set(key, p);
  return p;
}

// Sources whose items benefit from lookups.
const ENRICH = new Set(['loc', 'tb', 'rd', 'addon', 'gr']);
// Any book of yours without a cover gets one looked up too (not podcasts).
export const wantsMeta = (book) => !!book && ((ENRICH.has(book.source) && (!book.cover || book.source === 'tb' || book.source === 'rd')) || (!book.cover && book.source !== 'pod' && !!book.title));
/** Metadata already found for a book (no lookup), e.g. to sort phone books by author. */
export const metaNow = (book) => fixFor(book?.uid) || (wantsMeta(book) ? cache.get()[keyFor(queryFor(book))]?.v || null : null);

/** Hook: enriched fields for cards (cover / tidy title / author). */
export function useMeta(book) {
  const [meta, setMeta] = useState(() => fixFor(book?.uid) || (wantsMeta(book) ? cache.get()[keyFor(queryFor(book))]?.v || null : null));
  useEffect(() => {
    const fix = fixFor(book?.uid);
    if (fix) return setMeta(fix);
    if (!wantsMeta(book)) return setMeta(null);
    let alive = true;
    lookup(book).then((m) => alive && setMeta(m));
    return () => (alive = false);
  }, [book?.uid]);
  // A cover picked with "Find cover & details" (book page or press-and-hold) shows at once.
  useEffect(() => metaFixes.subscribe(() => fixFor(book?.uid) && setMeta(fixFor(book?.uid))), [book?.uid]);
  return meta;
}

export function clearMetaCache() {
  cache.set({});
}

// ---- Finding missing covers for a whole list at once (Library) -------------------
const bare = (t) => String(t || '').replace(/^[\s\-–—_.,:;]+/, '').replace(/\.(epub|pdf|m4b|mp3|mobi|azw3?)$/i, '');
/**
 * A file or folder name as words to search with: "SayNothing-1" → "Say Nothing",
 * "CATCH22" → "CATCH 22", "the_book_thief (Unabridged) 01" → "the book thief".
 */
export function searchTitle(t) {
  return mainTitle(bare(t))
    .replace(/[_.]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z]{3,})(\d{1,4})\b/g, '$1 $2')
    .replace(/\s*[-–—]\s*\d{1,2}$/, '')
    .replace(/\s+(part|cd|disc|book|vol)\s*\d{1,2}$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
// Letters and digits only: "Catch-22" and "CATCH22" are the same.
const squash = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
// Cover addresses that didn't load (a server's "no picture", a phone file that's gone): the
// book shows its made-up title cover, so it counts as missing one. Kept a week, then tried again.
const brokenCovers = persisted('brokenCovers', {}, { delay: 3000 }); // address -> when
const coverKey = (u) => String(u || '').replace(/([?&])token=[^&]*&?/, '$1');
// A failure only counts when the same place answered with other covers just now — not when
// your server is out of reach (away from home) or the phone is offline.
const hostOf = (u) => {
  try {
    return new URL(u, location.href).host;
  } catch {
    return '';
  }
};
const hostOk = new Map(); // host -> when a cover from it last loaded
export function coverLoaded(url) {
  if (url && !/^data:/.test(url)) hostOk.set(hostOf(url), Date.now());
}
export function coverFailed(url) {
  if (!url || /^data:/.test(url)) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (!(Date.now() - (hostOk.get(hostOf(url)) || 0) < 10 * 60e3)) return;
  const k = coverKey(url);
  if (brokenCovers.get()[k]) return;
  brokenCovers.set((m) => ({ ...m, [k]: Date.now() }));
}
const isBroken = (u) => {
  const t = u && brokenCovers.get()[coverKey(u)];
  return !!t && Date.now() - t < 7 * 864e5;
};
/** The cover a book shows now (its own, one found for it, or one you picked), or ''. */
export const coverNow = (book) => {
  if (!book) return '';
  const fix = fixFor(book.uid)?.cover;
  if (fix) return fix;
  const own = book.cover && !isBroken(book.cover) ? book.cover : '';
  return own || (wantsMeta(book) ? cache.get()[keyFor(queryFor(book))]?.v?.cover || '' : '');
};

/** Does a search result look like this book? Most of the title's words, and the author's surname when both are known. */
export function sameBook(want, hit) {
  // A file name often carries the author ("Atul Gawande - Better"): the title's words without them.
  const aw = new Set(words(want.author || ''));
  const t = new Set(words(mainTitle(bare(want.title))).filter((w) => !aw.has(w)));
  const h = words(String(hit.title || '').replace(/[:(].*$/, ''));
  if (!t.size || !h.length) return false;
  const shared = h.filter((w) => t.has(w)).length;
  // Spelled differently but the same letters ("SayNothing" / "Say Nothing", "Catch22" / "Catch-22").
  const a = squash(mainTitle(bare(want.title)));
  const b = squash(String(hit.title || '').replace(/[:(].*$/, ''));
  const same = a.length >= 5 && b.length >= 5 && (a === b || (a.length >= 8 && (a.startsWith(b) || b.startsWith(a))));
  if (!same && shared / Math.max(t.size, h.length) < 0.5) return false;
  const sn = words(String(want.author || '').split(',')[0]).pop();
  return !sn || !hit.author || words(hit.author).includes(sn);
}

/**
 * Look up covers for every book here that has none — the same search as "Find cover & details"
 * on a book page (Audible, then Google Books, with the book's clean title and author), taking
 * the first result that is the same book. Two at a time with a short pause, so the services
 * don't turn requests away; nothing is remembered as "not found", so trying again really tries
 * again. Found covers are kept for good (like picking one by hand).
 * onProgress(done, total, found); onFound(book, cover). Resolves { found, total }.
 */
export async function findMissingCovers(books, onProgress = () => {}, onFound = () => {}) {
  const todo = books.filter((b) => b && b.source !== 'pod' && !coverNow(b));
  let done = 0;
  let found = 0;
  const one = async (b) => {
    const title = searchTitle(b.title);
    const author = String(b.author || '').split(',')[0].trim();
    for (const term of [`${title} ${author}`.trim(), title]) {
      if (!title) break;
      // Every place "Find cover & details" looks: Audible, Apple, Goodreads, Google Books, Open Library.
      const all = await searchCovers(term).catch(() => []);
      // The title alone: the same title exactly is enough, whatever the (often guessed, from a
      // folder's name) author says.
      const hit =
        all.find((m) => m?.cover && sameBook({ title, author }, m)) ||
        (term === title ? all.find((m) => m?.cover && squash(searchTitle(m.title)) === squash(title) && squash(title).length >= 5) : null);
      if (hit) {
        setFix(b.uid, { ...(fixFor(b.uid) || {}), cover: hiRes(hit.cover) });
        onFound(b, hiRes(hit.cover), hit);
        found++;
        break;
      }
      if (!author || term === title) break; // the title alone was already tried
    }
    onProgress(++done, todo.length, found);
    await new Promise((r) => setTimeout(r, 400));
  };
  const queue = [...todo];
  await Promise.all(
    Array.from({ length: 2 }, async () => {
      while (queue.length) await one(queue.shift());
    })
  );
  return { found, total: todo.length };
}

/**
 * The same search as findMissingCovers, but nothing is saved: for each book, its best guess
 * (`pick`, or null) and the other covers found (`options`), to look over before saving.
 * onProgress(done, total, found). Resolves [{ book, pick, options }].
 */
export async function guessCovers(books, onProgress = () => {}) {
  const todo = books.filter((b) => b && b.source !== 'pod' && !coverNow(b));
  const out = [];
  let done = 0;
  let found = 0;
  const one = async (b) => {
    const title = searchTitle(b.title);
    const author = String(b.author || '').split(',')[0].trim();
    let pick = null;
    let options = [];
    for (const term of [`${title} ${author}`.trim(), title]) {
      if (!title) break;
      const all = (await searchCovers(term).catch(() => [])).filter((m) => m?.cover);
      for (const m of all) if (!options.some((o) => o.cover === m.cover)) options.push({ ...m, cover: hiRes(m.cover) });
      pick =
        options.find((m) => sameBook({ title, author }, m)) ||
        (term === title ? options.find((m) => squash(searchTitle(m.title)) === squash(title) && squash(title).length >= 5) : null) ||
        null;
      if (pick || !author || term === title) break;
    }
    if (pick) found++;
    out.push({ book: b, pick, options: options.slice(0, 12) });
    onProgress(++done, todo.length, found);
    await new Promise((r) => setTimeout(r, 400));
  };
  const queue = [...todo];
  await Promise.all(
    Array.from({ length: 2 }, async () => {
      while (queue.length) await one(queue.shift());
    })
  );
  // In the order they were given (the screen's order).
  return todo.map((b) => out.find((x) => x.book === b)).filter(Boolean);
}

// ---- Missing covers, fully automatic ----------------------------------------------------
// For each book without a cover (or showing its typed title instead): Apple audiobooks, then
// Apple Books, then Audible, then Google Books — the first that is clearly this book is saved
// at once. Several books at a time; a book with nothing found isn't asked about again for a day.
const coverMiss = persisted('coverMiss2', {}, { delay: 3000 }); // uid -> when nothing was found
// Books whose cover shows as a typed title (no picture, or one that doesn't load): uid -> when.
export const typedCovers = persisted('typedCovers', {}, { delay: 3000 });
export function markTyped(uid, typed) {
  if (!uid) return;
  const has = !!typedCovers.get()[uid];
  if (typed === has) return;
  typedCovers.set((m) => {
    const next = { ...m };
    if (typed) next[uid] = Date.now();
    else delete next[uid];
    const keys = Object.keys(next);
    if (keys.length > 3000) for (const k of keys.sort((a, b) => next[a] - next[b]).slice(0, keys.length - 3000)) delete next[k];
    return next;
  });
}
const MISS_WAIT = 24 * 3600e3;
const appleCovers = async (term, media) => {
  const d = await getJson('https://itunes.apple.com/search?' + qs({ term, media, limit: 8 }), { timeout: 9000 });
  return (d.results || []).map((r) => ({
    title: String(r.collectionName || r.trackName || '').replace(/\s*\((unabridged|abridged)\)\s*$/i, ''),
    author: r.artistName || '',
    cover: hiRes((r.artworkUrl100 || '').replace(/\/\d+x\d+bb\./, '/600x600bb.')),
  }));
};
const COVER_PLACES = [
  (t) => appleCovers(t, 'audiobook'),
  (t) => appleCovers(t, 'ebook'),
  (t) => audibleCat.search(t).then((l) => l.slice(0, 8)),
  (t) => googleBooks.search(t).then((l) => l.slice(0, 8)),
];
/** Letters to change to turn one word into the other (small words only). */
function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** Clearly this book: the same book by the usual test, or the same title letters by the same surname. */
function coverFits(want, hit) {
  if (!hit?.cover) return false;
  if (sameBook(want, hit)) return true;
  const a = squash(mainTitle(searchTitle(want.title)));
  const b = squash(String(hit.title || '').replace(/[:(].*$/, ''));
  const aw = words(String(want.author || '').split(',')[0]);
  const sn = aw[aw.length - 1];
  const hitAuthor = words(hit.author || '');
  // The surname, or one spelled a little differently ("issacson" / "Isaacson"): the same first letters.
  const byThem = !sn || hitAuthor.includes(sn) || (sn.length >= 5 && hitAuthor.some((w) => w[0] === sn[0] && editDistance(w, sn) <= 2));
  if (byThem && a.length >= 4 && b.length >= 4 && (a === b || a.startsWith(b) || b.startsWith(a))) return true;
  // A shortened title ("Half blood", with "Harry Potter" as the author): all its words in the
  // found title, and the "author" either the real one or words of the series name in the title.
  const tw = words(mainTitle(searchTitle(want.title)));
  const hw = new Set(words(hit.title || ''));
  if (tw.length >= 2 && tw.every((w) => hw.has(w))) return byThem || (aw.length && aw.every((w) => hw.has(w)));
  return false;
}
/** The first good cover for a book, from the places in order ('' when none). */
export async function firstCover(b) {
  const title = searchTitle(b.title);
  if (!title) return '';
  const author = String(b.author || '').split(',')[0].trim();
  const want = { title, author };
  for (const place of COVER_PLACES)
    for (const term of author ? [`${title} ${author}`, title] : [title]) {
      const hits = await place(term).catch(() => []);
      const hit = hits.find((h) => coverFits(want, h));
      if (hit) return hiRes(hit.cover);
    }
  return '';
}
/** Books still without a cover (and not just looked up with nothing found). */
export const needsCover = (b, phoneCover = '') =>
  b && b.source !== 'pod' && b.kind !== 'pod' && ((!coverNow(b) && !phoneCover) || !!typedCovers.get()[b.uid]) && Date.now() - (coverMiss.get()[b.uid] || 0) > MISS_WAIT;
/**
 * Find and save covers for these books, four at a time. onFound(book, cover) saves each one
 * as it's found; onProgress(done, total, found).
 */
export async function autoCovers(books, onFound, onProgress = () => {}) {
  const queue = [...books];
  let done = 0;
  let found = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const b = queue.shift();
        const cover = await firstCover(b).catch(() => '');
        if (cover) {
          found++;
          setFix(b.uid, { ...(fixFor(b.uid) || {}), cover });
          onFound?.(b, cover);
        } else coverMiss.set((m) => ({ ...m, [b.uid]: Date.now() }));
        onProgress(++done, books.length, found);
      }
    })
  );
  return { found, total: books.length };
}

// ---- Square audiobook covers ---------------------------------------------------
// A book whose cover is a tall (print) cover gets the square audiobook cover from Apple
// Books (then Audible) when one exists: it fills a square tile without being cut.
const squares = persisted('squareCovers', {}, { delay: 3000 }); // key -> { t, u }
const squarePending = new Map();
const SQUARE_MISS = 7 * 24 * 3600e3;
const squareKey = (book) => keyFor(`${mainTitle(book?.title || '')} ${String(book?.author || '').split(',')[0]}`);
/** The square audiobook cover already found for this book ('' none / not looked up). */
export const squareNow = (book) => squares.get()[squareKey(book)]?.u || '';
export function squareCover(book) {
  const key = squareKey(book);
  if (!key || !book?.title) return Promise.resolve('');
  const hit = squares.get()[key];
  if (hit && (hit.u || Date.now() - hit.t < SQUARE_MISS)) return Promise.resolve(hit.u || '');
  if (squarePending.has(key)) return squarePending.get(key);
  const title = mainTitle(book.title);
  const q = [title, String(book.author || '').split(',')[0]].filter(Boolean).join(' ');
  const p = schedule(async () => {
    let u = '';
    try {
      const d = await getJson('https://itunes.apple.com/search?' + qs({ term: q, media: 'audiobook', limit: 8 }), { timeout: 12000 });
      const r = (d.results || []).find((x) => plausible(title, x.collectionName || x.trackName) && plausible(x.collectionName || x.trackName, title));
      if (r?.artworkUrl100) u = r.artworkUrl100.replace(/^http:/, 'https:').replace(/\/\d+x\d+bb\./, '/600x600bb.');
    } catch {}
    if (!u) {
      try {
        const d = await getJson('https://api.audible.com/1.0/catalog/products?' + qs({ keywords: q, num_results: 5, products_sort_by: 'Relevance', response_groups: 'media', image_sizes: '500' }), { timeout: 12000 });
        const r = (d.products || []).find((x) => plausible(title, x.title) && plausible(x.title, title));
        u = r?.product_images?.['500'] || '';
      } catch {}
    }
    squares.set((c) => {
      const next = { ...c, [key]: { t: Date.now(), u } };
      const keys = Object.keys(next);
      if (keys.length > 600) keys.slice(0, keys.length - 500).forEach((k) => delete next[k]);
      return next;
    });
    return u;
  }, true).finally(() => squarePending.delete(key));
  squarePending.set(key, p);
  return p;
}
/** Hook: the square audiobook cover for a book with a tall cover (when `want`), else ''. */
export function useSquareCover(book, want) {
  const [u, setU] = useState(() => (book ? squareNow(book) : ''));
  useEffect(() => {
    // Another book in the same place (a list that moved up): never keep the last one's cover.
    setU(book ? squareNow(book) : '');
    if (!book || !want || settings.get().squareCovers === false) return;
    let alive = true;
    squareCover(book).then((x) => alive && x && setU(x));
    return () => (alive = false);
  }, [book?.uid, book?.title, want]);
  return settings.get().squareCovers === false ? '' : u;
}

// ---- "Find cover & details": many places at once -------------------------------
/** Candidates for a book's cover & details from every source: [{ title, author, cover, … from }]. */
export async function searchCovers(term) {
  const t = String(term || '').trim();
  if (!t) return [];
  const safe = (p) => p.catch(() => []);
  const apple = (media, from) =>
    safe(
      getJson('https://itunes.apple.com/search?' + qs({ term: t, media, limit: 6 }), { timeout: 12000 }).then((d) =>
        (d.results || []).map((r) => ({
          title: String(r.collectionName || r.trackName || '').replace(/\s*\((unabridged|abridged)\)\s*$/i, ''),
          author: r.artistName || '',
          cover: hiRes((r.artworkUrl100 || '').replace(/\/\d+x\d+bb\./, '/600x600bb.')),
          description: stripHtml(r.description || ''),
          year: (r.releaseDate || '').slice(0, 4),
          from,
        }))
      )
    );
  const [au, ap, ab, gb, ol, gr] = await Promise.all([
    safe(audibleCat.search(t)).then((l) => l.slice(0, 6).map((b) => ({ ...b, from: 'Audible' }))),
    apple('audiobook', 'Apple audiobook'),
    apple('ebook', 'Apple Books'),
    safe(googleBooks.search(t)).then((l) => l.slice(0, 5).map((b) => ({ ...b, from: 'Google Books' }))),
    safe(
      getJson('https://openlibrary.org/search.json?' + qs({ q: t, limit: 5, fields: 'title,author_name,cover_i,first_publish_year' }), { timeout: 12000 }).then((d) =>
        (d.docs || []).filter((w) => w.cover_i).map((w) => ({ title: w.title, author: (w.author_name || []).slice(0, 2).join(', '), cover: `https://covers.openlibrary.org/b/id/${w.cover_i}-L.jpg`, year: w.first_publish_year || '', from: 'Open Library' }))
      )
    ),
    lookups.goodreads(t).then((r) => (r ? [{ ...r, from: 'Goodreads' }] : []), () => []),
  ]);
  // Interleaved, so the first screen shows a few from each place.
  const lists = [au, ap, gr, ab, gb, ol];
  const out = [];
  for (let i = 0; i < 8; i++) for (const l of lists) if (l[i]?.cover && l[i]?.title) out.push(l[i]);
  return out.slice(0, 30);
}

// ---- Cover sources for the whole library (Ink & Echo): every book's cover from one place ----
export const COVER_SOURCES = {
  apple: { name: 'Apple Books audiobooks', note: 'Square audiobook covers', find: (t) => appleCovers(t, 'audiobook') },
  audible: { name: 'Audible', note: 'Square audiobook covers', find: (t) => audibleCat.search(t).then((l) => l.slice(0, 8)) },
  print: { name: 'Apple Books print editions', note: 'Tall book covers', find: (t) => appleCovers(t, 'ebook') },
  google: { name: 'Google Books', note: 'Tall book covers, most books', find: (t) => googleBooks.search(t).then((l) => l.slice(0, 8)) },
};
const restyleUndo = persisted('coverRestyleUndo', null); // { at, src, was: { uid: the book's details before, or null } }
export const lastRestyle = () => restyleUndo.get();

/** One book's cover from one source ('' if that source has no good match). */
export async function coverFrom(b, src) {
  const title = searchTitle(b.title);
  const find = COVER_SOURCES[src]?.find;
  if (!title || !find) return '';
  const author = String(b.author || '').split(',')[0].trim();
  const want = { title, author };
  for (const term of author ? [`${title} ${author}`, title] : [title]) {
    const hit = (await find(term).catch(() => [])).find((h) => coverFits(want, h));
    if (hit?.cover) return hiRes(hit.cover);
  }
  return '';
}

/** Gives every book a cover from `src` (books it has no match for keep theirs); Undo puts them back. */
export async function restyleCovers(books, src, onProgress = () => {}) {
  const was = {};
  const queue = books.filter((b) => b?.uid && b.title && b.source !== 'pod' && b.kind !== 'pod');
  let done = 0;
  let found = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const b = queue.shift();
        const cover = await coverFrom(b, src).catch(() => '');
        if (cover) {
          was[b.uid] = fixFor(b.uid) || null;
          setFix(b.uid, { ...(fixFor(b.uid) || {}), cover });
          found++;
        }
        onProgress(++done, books.length, found);
      }
    })
  );
  if (found) restyleUndo.set({ at: Date.now(), src, was });
  return { found, total: books.length };
}

/** Puts back the covers from before the last whole-library change. */
export function undoRestyle() {
  const u = restyleUndo.get();
  if (!u) return 0;
  for (const [uid, before] of Object.entries(u.was)) setFix(uid, before);
  restyleUndo.set(null);
  return Object.keys(u.was).length;
}
