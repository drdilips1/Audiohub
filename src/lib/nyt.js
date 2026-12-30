// The New York Times best sellers (owner, 29 Dec: "NYT lists are ever changing … it keeps updating"):
// this week's lists, through the app's relay (it holds the NYT key; answers kept 6 hours there).
// Kept on the phone 12 hours too, and shown from there when offline.
import { getJson, relayUrl } from './http.js';
import { persisted } from './store.js';
import { words } from './match.js';

const APP_RELAY = 'https://api.audiohubapp.com/relay';
const kept = persisted('nytLists', {}, { delay: 2000 }); // path -> { t, v }
const FRESH = 12 * 3600e3;

async function ask(path) {
  const hit = kept.get()[path];
  if (hit && Date.now() - hit.t < FRESH) return hit.v;
  const bases = [...new Set([relayUrl(), APP_RELAY].filter(Boolean))];
  let last;
  for (const base of bases) {
    try {
      const v = await getJson(`${base}?nyt=${encodeURIComponent(path)}`, { timeout: 20000 });
      if (v?.results) {
        kept.set((c) => ({ ...c, [path]: { t: Date.now(), v } }));
        return v;
      }
    } catch (e) {
      last = e;
    }
  }
  if (hit) return hit.v; // offline or the relay has no key: last week's list beats nothing
  throw last || new Error('The best sellers aren’t available');
}

// NYT writes titles in capitals.
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);
export const titleCase = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/(^|[\s:(\-–—"“])([a-z])([a-z']*)/g, (m, pre, c, rest, i) => (i > 0 && SMALL.has(c + rest) && !/[:(\-–—]/.test(pre) ? m : pre + c.toUpperCase() + rest));

/** One NYT entry as a book (opened like any book: the app finds copies to play or read). */
export function nytBook(x) {
  const title = titleCase(x.title);
  const author = String(x.author || x.contributor || '').replace(/^by\s+/i, '');
  return {
    uid: `top:${words(title).join('-')}~${words(author).slice(-1)[0] || ''}`,
    source: 'top',
    kind: 'discover',
    title,
    author,
    cover: x.book_image || '',
    description: x.description || '',
    rank: Number(x.rank) || 0,
    weeks: Number(x.weeks_on_list) || 0,
    isbn: x.primary_isbn13 || '',
  };
}

// The lists worth showing, in this order (the rest follow).
const ORDER = ['combined-print-and-e-book-fiction', 'combined-print-and-e-book-nonfiction', 'hardcover-fiction', 'hardcover-nonfiction', 'audio-fiction', 'audio-nonfiction', 'trade-fiction-paperback', 'paperback-nonfiction', 'advice-how-to-and-miscellaneous', 'young-adult-hardcover', 'business-books', 'graphic-books-and-manga'];

/** This week's lists: [{ id, title, kind, updated, date, books }] (top 5 each; open one for all 15). */
export async function nytLists() {
  const d = await ask('lists/overview.json');
  const lists = (d.results?.lists || [])
    .filter((l) => l.list_name_encoded && l.books?.length)
    .map((l) => ({
      id: l.list_name_encoded,
      title: l.display_name || l.list_name,
      kind: /nonfiction|advice|business/i.test(l.list_name_encoded) ? 'nonfiction' : 'fiction',
      monthly: /monthly/i.test(l.updated || ''),
      date: d.results?.published_date || '',
      books: l.books.map(nytBook),
    }));
  const at = (id) => (ORDER.indexOf(id) + 1 || 99);
  return lists.sort((a, b) => at(a.id) - at(b.id));
}

/** A whole list (15 books). */
export async function nytList(id) {
  const d = await ask(`lists/current/${id}.json`);
  return (d.results?.books || []).map(nytBook);
}
