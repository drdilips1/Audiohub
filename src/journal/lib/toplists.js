// Top lists (Discover → Lists, Home's "From the canon"): famous lists shipped in the app, the
// prize winners, and "best rated by genre & years" from Open Library. Each book also gets marks:
// 🎧 an audiobook exists (Audible has it), 📖 a free ebook (Open Library's public copy) — looked
// up only for books on screen, or for the whole list when you sort or filter by them.
import { persisted } from '../../lib/store.js';
import { getJson, qs } from '../../lib/http.js';
import { words, mainTitle } from '../../lib/match.js';
import { audibleStars, tileRating } from './ratings.js';

let data = null;
// The lists also update without an app update (new prize winners, new lists): a list file kept in
// the repo, looked at once a week. A list there replaces the app's own with the same id.
export const LISTS_URL = 'https://raw.githubusercontent.com/drdilips1/Audiohub/lists/toplists.json';
const remote = persisted('topListsRemote', { t: 0, lists: [] }, { delay: 500 });
const WEEK = 7 * 864e5;
const goodList = (l) => l && typeof l.id === 'string' && typeof l.title === 'string' && Array.isArray(l.items) && l.items.length > 0 && l.items.every((x) => typeof x === 'string' && x.includes('|'));
/** The app's lists with the newer ones from the list file on top (same id: the file's wins). */
export function mergeLists(own, extra = []) {
  const fresh = (extra || []).filter(goodList);
  const byId = new Map(fresh.map((l) => [l.id, l]));
  return [...own.map((l) => byId.get(l.id) || l), ...fresh.filter((l) => !own.some((o) => o.id === l.id))];
}
function refreshRemote() {
  if (Date.now() - (remote.get().t || 0) < WEEK) return;
  getJson(LISTS_URL, { timeout: 20000 })
    .then((d) => Array.isArray(d?.lists) && remote.set({ t: Date.now(), lists: d.lists.filter(goodList) }))
    .catch(() => remote.set((r) => ({ ...r, t: Date.now() - WEEK + 864e5 }))); // try again tomorrow
}
/** The lists (loaded on first use: the app doesn't carry them until you open Lists). */
export const loadLists = () => {
  refreshRemote();
  return (data ||= import('../../lib/toplists-data.js').then((m) => m.LISTS)).then((own) => mergeLists(own, remote.get().lists));
};

export const TAGS = [
  ['', 'All'],
  ['fiction', 'Fiction'],
  ['nonfiction', 'Nonfiction'],
  ['prize', 'Prizes'],
  ['scifi', 'Sci-fi & fantasy'],
  ['mystery', 'Mystery & thriller'],
  ['ya', 'Young adult'],
  ['kids', 'Children'],
  ['new', 'New books'],
];
export function tagsOf(list) {
  const t = new Set([list.kind]);
  if (list.kind === 'prize') t.add(list.nonfiction ? 'nonfiction' : 'fiction');
  if (list.kind === 'genre') t.add('fiction');
  if (list.kind === 'reader') t.add(list.nonfiction ? 'nonfiction' : 'fiction');
  if (list.genre) t.add(list.genre);
  if (list.kind === 'year') t.add('new');
  return t;
}

const slug = (s) => words(s).join('-');
/** A list line as a book: opened like any book (the app finds copies to play or read). */
export function bookOf(line, list, i) {
  const [title, author, year] = String(line).split('|');
  return {
    uid: `top:${slug(title)}~${slug(author).split('-').pop() || ''}`,
    source: 'top',
    kind: 'discover',
    title,
    author: author || '',
    year: list?.kind === 'prize' ? '' : year || '',
    prizeYear: list?.kind === 'prize' ? year || '' : '',
    rank: list?.ranked ? i + 1 : 0,
    cover: coverOf({ title, author }),
  };
}
export const booksOf = (list) => list.items.map((x, i) => bookOf(x, list, i));

// ---- read / started / yours -----------------------------------------------------
export const titleKey = (b) => words(mainTitle(b?.title || '')).join(' ');
/** Where you are with each title: 'read' (finished, rated or read elsewhere) · 'started' · 'have'. */
export function statusMap({ progress = {}, library = {}, alreadyRead = {}, myRatings = {} } = {}) {
  const m = new Map();
  const put = (b, s) => {
    const k = titleKey(b);
    if (!k) return;
    const rank = { have: 1, started: 2, read: 3 };
    if (!m.has(k) || rank[s] > rank[m.get(k)]) m.set(k, s);
  };
  for (const b of Object.values(library)) put(b, 'have');
  for (const p of Object.values(progress)) if (p?.book) put(p.book, p.finished ? 'read' : 'started');
  for (const r of Object.values(alreadyRead)) put(r, 'read');
  for (const r of Object.values(myRatings)) if (r?.verdict && r.verdict !== 'listening') put(r, 'read');
  return m;
}

// ---- formats: 🎧 audiobook · 📖 free ebook ------------------------------------------
const fmtCache = persisted('topFormats', {}, { delay: 2500 }); // key -> { a, e, c, min, t }
const KEEP = 30 * 864e5;
const fkey = (b) => `${titleKey(b)}|${words(b?.author || '').slice(-1)[0] || ''}`;
export const formatsNow = (b) => {
  const hit = fmtCache.get()[fkey(b)];
  return hit && Date.now() - hit.t < KEEP ? hit : null;
};
function coverOf(b) {
  const c = formatsNow(b)?.c;
  return c ? `https://covers.openlibrary.org/b/id/${c}-L.jpg` : '';
}
// Open Library, a few at a time (it's slow and easily overloaded).
let olBusy = 0;
const olWait = [];
async function olLimited(fn) {
  if (olBusy >= 3) await new Promise((r) => olWait.push(r));
  olBusy++;
  try {
    return await fn();
  } finally {
    olBusy--;
    olWait.shift()?.();
  }
}
const pending = new Map();
/** { a: audiobook exists, e: free ebook, c: cover id, min: listening minutes } — cached a month. */
export function formatsOf(b) {
  const k = fkey(b);
  const now = formatsNow(b);
  if (now) return Promise.resolve(now);
  if (pending.has(k)) return pending.get(k);
  const run = (async () => {
    const last = words(b.author || '').slice(-1)[0] || '';
    const [au, ol] = await Promise.all([
      audibleStars(b).catch(() => undefined),
      olLimited(() => getJson('https://openlibrary.org/search.json?' + qs({ title: mainTitle(b.title), author: last, limit: 5, fields: 'title,cover_i,ebook_access,author_name' }), { timeout: 20000 })).catch(() => undefined),
    ]);
    if (au === undefined && ol === undefined) return null; // offline: ask again next time
    // Only Open Library's entries for this very book (same title, same author).
    const want = titleKey(b);
    const docs = (ol?.docs || []).filter((d) => titleKey(d) === want && (!last || (d.author_name || []).some((n) => words(n).includes(last))));
    const v = {
      a: au ? 1 : au === null ? 0 : -1, // -1: couldn't ask
      e: docs.some((d) => d.ebook_access === 'public') ? 1 : ol ? 0 : -1,
      c: docs.find((d) => d.cover_i)?.cover_i || 0,
      min: Number(au?.min) || 0,
      t: Date.now(),
    };
    fmtCache.set((c) => ({ ...c, [k]: v }));
    return v;
  })().finally(() => pending.delete(k));
  pending.set(k, run);
  return run;
}

/** Look up every book of a list (for sorting / filtering), a few at a time; onStep(done, total). */
export async function checkAll(books, { stars = false, onStep = () => {}, alive = () => true } = {}) {
  let done = 0;
  const q = [...books];
  const work = async () => {
    while (q.length && alive()) {
      const b = q.shift();
      await Promise.all([formatsOf(b), stars ? tileRating(b).catch(() => null) : null]);
      onStep(++done, books.length);
    }
  };
  await Promise.all(Array.from({ length: 3 }, work));
}

// ---- best rated by genre & years (Open Library) --------------------------------------
export const GENRES = [
  ['fiction', 'Fiction'],
  ['fantasy', 'Fantasy'],
  ['science fiction', 'Science fiction'],
  ['mystery', 'Mystery'],
  ['thrillers', 'Thriller'],
  ['romance', 'Romance'],
  ['horror', 'Horror'],
  ['historical fiction', 'Historical fiction'],
  ['young adult fiction', 'Young adult'],
  ['biography', 'Biography'],
  ['history', 'History'],
  ['science', 'Science'],
  ['psychology', 'Psychology'],
  ['self-help', 'Self-help'],
  ['business', 'Business'],
  ['philosophy', 'Philosophy'],
  ['true crime', 'True crime'],
];
export const YEARS = [
  ['', 'All time'],
  ['2020-2029', '2020s'],
  ['2010-2019', '2010s'],
  ['2000-2009', '2000s'],
  ['1990-1999', '1990s'],
  ['1980-1989', '1980s'],
  ['1950-1979', '1950–79'],
  ['1800-1949', 'Before 1950'],
];
export const MIN_STARS = [0, 3.5, 4, 4.3];

/** The Open Library query for a genre, a span of years ("2010-2019") and a minimum average. */
export function builderQuery(genre, years = '') {
  const parts = [`subject:"${genre}"`];
  const [from, to] = String(years).split('-');
  if (from && to) parts.push(`first_publish_year:[${from} TO ${to}]`);
  return 'https://openlibrary.org/search.json?' + qs({ q: parts.join(' '), sort: 'rating', limit: 100, fields: 'key,title,author_name,cover_i,first_publish_year,ratings_average,ratings_count,ebook_access' });
}
/** Keep books with enough ratings at or above the minimum; Open Library's order (best rated first). */
export function builderPick(docs, minStars = 0, minCount = 20) {
  return (docs || [])
    .filter((d) => d.key && d.title && (Number(d.ratings_count) || 0) >= minCount && (Number(d.ratings_average) || 0) >= minStars)
    .map((d, i) => ({
      uid: 'ol:' + d.key.replace('/works/', ''),
      source: 'ol',
      kind: 'discover',
      title: d.title,
      author: (d.author_name || []).slice(0, 2).join(', '),
      year: d.first_publish_year || '',
      cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : '',
      rank: i + 1,
    }));
}
export async function bestRated(genre, years, minStars) {
  const d = await olLimited(() => getJson(builderQuery(genre, years), { timeout: 30000 }));
  const picked = builderPick(d.docs, minStars);
  for (const x of d.docs || [])
    if (x.ebook_access === 'public') {
      const b = picked.find((p) => p.uid === 'ol:' + x.key.replace('/works/', ''));
      if (b) fmtCache.set((c) => (c[fkey(b)] ? c : { ...c, [fkey(b)]: { a: -1, e: 1, c: x.cover_i || 0, min: 0, t: 0 } }));
    }
  return picked;
}

// ---- Home: from the canon -------------------------------------------------------------
const week = () => Math.floor(Date.now() / (7 * 864e5));
function seeded(seed) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
/** Unread books from the famous lists, a new handful each week (authors you like first). */
export async function canonForYou({ known = new Set(), likedAuthor = () => 0, count = 12 } = {}) {
  const lists = await loadLists();
  const seen = new Set();
  const pool = [];
  // Classics: the famous lists and juried prizes — not this year's popular books or readers' awards.
  for (const l of lists.filter((x) => x.kind !== 'year' && !/^Goodreads Choice$/.test(x.from) && x.id !== 'gr-popular'))
    l.items.forEach((x, i) => {
      const b = bookOf(x, l, i);
      const k = titleKey(b);
      if (!k || seen.has(k) || known.has(k)) return;
      seen.add(k);
      pool.push({ ...b, rank: 0, why: `${l.from} · ${l.title}` });
    });
  const rnd = seeded(week());
  return pool
    .map((b) => ({ b, s: likedAuthor(b) * 10 + rnd() }))
    .sort((x, y) => y.s - x.s)
    .slice(0, count)
    .map((x) => x.b);
}

// Home rows from the lists (owner, 29 Dec: "a few sections for top, award or of the year, not all").
// 'awards': the last two years' winners of every prize list; 'year': this year's most popular on Goodreads
// and TIME's must-reads. Unread and not yours, a fresh shuffle each week, liked authors first.
export async function homePicks(which, { known = new Set(), likedAuthor = () => 0, count = 12 } = {}) {
  const lists = await loadLists();
  const now = new Date().getFullYear();
  const pick =
    which === 'awards'
      ? (l, y) => l.kind === 'prize' && l.id !== 'gr-popular' && y >= now - 1
      : (l, y) => (l.id === 'gr-popular' && y >= now - 1) || (l.kind === 'year' && y >= now - 1);
  const seen = new Set();
  const pool = [];
  for (const l of lists)
    l.items.forEach((x, i) => {
      const b = bookOf(x, l, i);
      if (!pick(l, Number(b.prizeYear || b.year) || 0)) return;
      const k = titleKey(b);
      if (!k || seen.has(k) || known.has(k)) return;
      seen.add(k);
      const fresh = Number(b.prizeYear || b.year) === now ? 1 : 0; // this year's before last year's
      pool.push({ b: { ...b, rank: 0, why: l.kind === 'prize' ? `${l.title.replace(/^Every /, '')} · ${b.prizeYear || b.year}` : `${l.from} · ${l.title}` }, fresh });
    });
  const rnd = seeded(week() + which.length);
  return pool
    .map((x) => ({ b: x.b, s: x.fresh * 2 + likedAuthor(x.b) * 10 + rnd() }))
    .sort((x, y) => y.s - x.s)
    .slice(0, count)
    .map((x) => x.b);
}

// ---- Honours (owner, 29 Dec: laurel tags): which prizes and lists a book is on ----
// Tile tag: one short label — a juried prize first, then Goodreads Choice, then a TIME list.
// Book page: every honour, each opening its list. Matched on title and the author's last name.
const lastName = (a) => words(String(a || '').split(/,|&| and /)[0]).pop() || '';
const SHORT = { 'Booker Prize': 'Booker', 'Pulitzer Prize': 'Pulitzer', 'Hugo Award': 'Hugo', 'Nebula Award': 'Nebula', 'Goodreads Choice': 'Goodreads' };
let honIdx = null;
let honWait = null;
const honSubs = new Set();
function honourOfList(l, b) {
  if (l.kind === 'prize' && l.id !== 'gr-popular') {
    const yr = b.prizeYear || b.year;
    const short = SHORT[l.from] || l.from;
    const cat = l.from === 'Goodreads Choice' ? ` · ${l.title.replace(/^Choice Awards: /, '')}` : '';
    return { tag: `${short} ${yr}`, chip: `${l.from === 'Goodreads Choice' ? 'Goodreads Choice' : l.from} ${yr}${cat}`, rank: l.from === 'Goodreads Choice' ? 2 : 1 };
  }
  if (l.from === 'TIME' && l.kind !== 'year') return { tag: 'TIME 100', chip: `TIME ${l.title}`, rank: 3 };
  if (l.from === 'TIME') return { tag: '', chip: `TIME ${l.title}`, rank: 9 };
  if (l.kind === 'reader') return { tag: '', chip: `Goodreads ${l.title} #${b.listPos}`, rank: 9 };
  return null;
}
function buildHonours(lists) {
  const m = new Map();
  for (const l of lists)
    l.items.forEach((x, i) => {
      const b = { ...bookOf(x, l, i), listPos: i + 1 };
      const h = honourOfList(l, b);
      const k = titleKey(b);
      if (!h || !k) return;
      const arr = m.get(k) || [];
      arr.push({ ...h, last: lastName(b.author), list: l });
      m.set(k, arr);
    });
  return m;
}
/** All honours for a book (synchronous; [] until the lists have loaded — call useHonours to wait). */
export function honoursOf(book) {
  if (!honIdx || !book?.title) return [];
  const last = lastName(book.author);
  return (honIdx.get(titleKey(book)) || []).filter((h) => !last || !h.last || h.last === last).sort((a, b) => a.rank - b.rank);
}
/** The one short tag for a tile ('Booker 2024', 'Goodreads 2018', 'TIME 100'), or ''. */
export const honourTag = (book) => honoursOf(book).find((h) => h.tag)?.tag || '';
/** Load the lists once (they're shared with the Home rows), then tell the tiles. */
export function readyHonours() {
  if (honIdx) return Promise.resolve();
  honWait ||= loadLists().then((l) => {
    honIdx = buildHonours(l);
    honSubs.forEach((f) => f());
  });
  return honWait;
}
export function onHonours(f) {
  honSubs.add(f);
  return () => honSubs.delete(f);
}
