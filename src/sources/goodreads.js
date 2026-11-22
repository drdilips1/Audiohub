// Goodreads closed its public API, so shelves come from the library export:
// goodreads.com → My Books → Import and export → Export library (CSV).
import { goodreads } from '../lib/store.js';
import { getJson, getText, qs, clearHttpCache, BROWSER_HEADERS } from '../lib/http.js';

export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') row.push(field), (field = '');
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field), rows.push(row), (row = []), (field = '');
    } else field += c;
  }
  if (field || row.length) row.push(field), rows.push(row);
  return rows.filter((r) => r.some((x) => x.trim()));
}

const isbn = (v) => String(v || '').replace(/[^0-9Xx]/g, '');

export function importCsv(text) {
  const [head, ...rows] = parseCsv(text);
  const col = (name) => head.findIndex((h) => h.trim().toLowerCase() === name);
  const iTitle = col('title'), iAuthor = col('author'), iShelf = col('exclusive shelf'), iId = col('book id');
  const iIsbn = col('isbn13'), iIsbn10 = col('isbn'), iYear = col('original publication year'), iRating = col('my rating');
  if (iTitle < 0 || iShelf < 0) throw new Error('This does not look like a Goodreads library export (CSV)');
  const books = rows
    .map((r) => {
      const code = isbn(r[iIsbn]) || isbn(r[iIsbn10]);
      return {
        uid: 'gr:' + (r[iId] || r[iTitle]),
        source: 'gr',
        kind: 'discover',
        title: r[iTitle].replace(/\s*\([^)]*#\d+[^)]*\)\s*$/, '').trim(),
        author: r[iAuthor] || '',
        shelf: r[iShelf] || 'read',
        rating: +r[iRating] || 0,
        isbn: code,
        year: r[iYear] || '',
        cover: code ? `https://covers.openlibrary.org/b/isbn/${code}-L.jpg?default=false` : '',
      };
    })
    .filter((b) => b.title);
  goodreads.set({ books, importedAt: Date.now() });
  return books.length;
}

export const shelf = (name) => goodreads.get().books.filter((b) => b.shelf === name);
export const shelves = () => [...new Set(goodreads.get().books.map((b) => b.shelf))];

// Enrich with Open Library's description + cover.
export async function details(book) {
  try {
    const d = await getJson('https://openlibrary.org/search.json?' + qs({ title: book.title, author: book.author, limit: 1, fields: 'key,cover_i' }));
    const doc = d.docs?.[0];
    if (!doc) return book;
    const w = await getJson(`https://openlibrary.org${doc.key}.json`);
    const desc = typeof w.description === 'string' ? w.description : w.description?.value || '';
    return {
      ...book,
      description: book.description || desc,
      cover: book.cover || (doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : ''),
      link: `https://www.goodreads.com/book/show/${book.uid.slice(3)}`,
    };
  } catch {
    return book;
  }
}

// ---- Profile sync (RSS) --------------------------------------------------------
// Goodreads has no API, but every profile publishes its shelves as RSS feeds.
// Paste a profile link (goodreads.com/user/show/12345-name) — or, for a private
// profile, the RSS link from a shelf page (it carries a private key).

const SHELVES = ['currently-reading', 'to-read', 'read'];

export function parseProfile(input) {
  const s = String(input || '').trim();
  const id = (/user\/show\/(\d+)/.exec(s) || /list_rss\/(\d+)/.exec(s) || /review\/list\/(\d+)/.exec(s) || /^(\d+)$/.exec(s) || [])[1];
  const key = (/[?&]key=([^&#]+)/.exec(s) || [])[1] || '';
  return id ? { userId: id, key } : null;
}

const text = (el, tag) => el.getElementsByTagName(tag)[0]?.textContent?.trim() || '';

/**
 * A shelf's RSS page, asked like a phone browser: Goodreads turned the app's plain requests away
 * ("Goodreads refused" for a profile open to anyone). Always asked when you tap Sync (`force`),
 * even if Goodreads said no a little while ago.
 */
const shelfXml = (url) => getText(url, { headers: BROWSER_HEADERS, force: true });

/**
 * The private key in a shelf page's RSS link ("…/list_rss/16459396?key=Ab12…&shelf=read"), or ''.
 * Goodreads answers 404 to a shelf feed asked for by profile number alone, but every public shelf
 * page carries the feed link with its key — so the app reads it there instead of asking you to.
 */
export function keyFromShelfPage(html, userId) {
  const h = String(html || '').replace(/&amp;/g, '&');
  const m = new RegExp(`list_rss/${userId}\\?(?:[^"'\\s<>]*&)?key=([A-Za-z0-9_-]+)`).exec(h);
  return m ? m[1] : '';
}

/** Find your feed key on your public "Read" shelf page (kept, so it's looked up once). */
async function findKey(userId) {
  let why = '';
  const html = await getText(`https://www.goodreads.com/review/list/${userId}?` + qs({ shelf: 'read' }), { headers: BROWSER_HEADERS, force: true }).catch((e) => ((why = `${e.status ? `HTTP ${e.status} ` : ''}${e.message || ''}`), ''));
  const key = keyFromShelfPage(html, userId);
  // For Report a problem: did the shelf page load, and did it have the feed link?
  import('../lib/report.js').then((r) => r.logError('Goodreads key', key ? 'found on the shelf page' : why ? `shelf page didn't load: ${why}` : `shelf page loaded (${html.length} characters), no RSS key in it`)).catch(() => {});
  if (key) goodreads.set({ ...goodreads.get(), key });
  return key;
}

async function fetchShelf(userId, key, shelf) {
  const out = [];
  for (let page = 1; page <= 5; page++) {
    const xml = await shelfXml(`https://www.goodreads.com/review/list_rss/${userId}?` + qs({ shelf, key, page, per_page: 100 }));
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('Goodreads returned something unexpected — is the profile public?');
    const items = [...doc.getElementsByTagName('item')];
    for (const it of items) {
      const bookId = text(it, 'book_id');
      const cover = text(it, 'book_large_image_url') || text(it, 'book_medium_image_url') || text(it, 'book_image_url');
      out.push({
        uid: 'gr:' + (bookId || text(it, 'title')),
        source: 'gr',
        kind: 'discover',
        title: text(it, 'title').replace(/\s*\([^)]*#\d+[^)]*\)\s*$/, '').trim(),
        author: text(it, 'author_name'),
        shelf,
        rating: +text(it, 'user_rating') || 0,
        isbn: text(it, 'isbn'),
        year: text(it, 'book_published'),
        // Goodreads' placeholder images contain "nophoto"
        cover: cover && !/nophoto/i.test(cover) ? cover.replace(/\._S[XY]\d+_/, '') : '',
        description: text(it, 'book_description').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      });
    }
    if (items.length < 100) break;
  }
  return out;
}

export async function connectProfile(input) {
  const p = parseProfile(input);
  if (!p) throw new Error('Paste your Goodreads profile link, e.g. goodreads.com/user/show/12345-yourname');
  goodreads.set({ ...goodreads.get(), userId: p.userId, key: p.key });
  return syncProfile();
}

export async function syncProfile() {
  const { userId } = goodreads.get();
  let { key } = goodreads.get();
  if (!userId) return 0;
  clearHttpCache();
  // Each shelf on its own: one Goodreads refuses (or that's empty) doesn't lose the others.
  const all = (k) => Promise.allSettled(SHELVES.map((sh) => fetchShelf(userId, k, sh)));
  let got = await all(key);
  // A profile link alone: Goodreads says "not found" (404) without the feed key — read it from
  // your shelf page and try once more.
  if (!key && got.every((r) => r.status === 'rejected' && r.reason?.status === 404)) {
    key = await findKey(userId);
    if (key) got = await all(key);
  }
  const books = got.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  if (got.every((r) => r.status === 'rejected')) {
    const e = got[0].reason;
    // Goodreads' own answer (403 blocked, 404 not found…), so Report a problem and the message say which.
    import('../lib/report.js').then((r) => r.logError('Goodreads sync', got.map((x, i) => `${SHELVES[i]}: ${x.reason?.status ? `HTTP ${x.reason.status} ` : ''}${x.reason?.message || ''}`).join(' · '))).catch(() => {});
    const code = e?.status ? ` (HTTP ${e.status})` : '';
    // Not found, and no key on the shelf page either: the RSS link (with its key) is what works.
    if (e?.status === 404 && !key)
      throw new Error(`Goodreads didn't give your shelves for the profile link alone${code}. Open your “Read” shelf on goodreads.com in a browser, copy the RSS link at the bottom of the page and paste it here instead — or import your Goodreads export file (CSV) below.`);
    if (e?.status === 404 || e?.status === 403 || e?.status === 401)
      throw new Error(
        key
          ? `Goodreads refused that RSS link${code} — open your “Read” shelf on goodreads.com, copy the RSS link at the bottom again and paste it here — or import your Goodreads export file (CSV) below`
          : `Goodreads refused${code} — profiles set to “Goodreads members only” count as private for this. Either set Goodreads → Settings → Privacy → “Who can view my profile” to “anyone”, or open your “Read” shelf on goodreads.com (in a browser), copy the RSS link at the bottom of the page and paste that here instead (it works whatever your privacy setting). Or import your Goodreads export file (CSV) below — that always works.`
      );
    throw e;
  }
  goodreads.set({ ...goodreads.get(), books, importedAt: Date.now() });
  return books.length;
}

export const profileConnected = () => !!goodreads.get().userId;
export const disconnectProfile = () => goodreads.set({ books: [], importedAt: 0, userId: '', key: '' });

// Keep shelves fresh: on launch when older than an hour.
if (goodreads.get().userId && Date.now() - (goodreads.get().importedAt || 0) > 3600e3) setTimeout(() => syncProfile().catch(() => {}), 5000);
