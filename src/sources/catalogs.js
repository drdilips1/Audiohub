// Listing-only catalogues for Discover search: Audible (audiobooks) and Google
// Books (ebooks/print). Results are "discover" items — opening one looks for a
// playable or readable copy across the user's own sources.
import { getJson, qs } from '../lib/http.js';
import { cachedList } from '../lib/listcache.js';
import { stripHtml } from '../lib/format.js';
import { sinkCopycats } from '../lib/match.js';
import { persisted } from '../lib/store.js';

const AUDIBLE = 'https://api.audible.com/1.0/catalog/products';
// Audible India carries the Hindi catalogue.
const AUDIBLE_IN = 'https://api.audible.in/1.0/catalog/products';
// Discover's "Books in": that language's Audible store (English: audible.com) — German books
// for German listeners (Reddit, 14 Dec). code → [site, Audible's language name, its own name].
export const MARKETS = { de: ['audible.de', 'german', 'Deutsch'], fr: ['audible.fr', 'french', 'Français'], es: ['audible.es', 'spanish', 'Español'], it: ['audible.it', 'italian', 'Italiano'], ja: ['audible.co.jp', 'japanese', '日本語'] };
export const booksIn = persisted('booksIn', '');
const mk = () => (MARKETS[booksIn.get()] ? booksIn.get() : '');
const base = (m = mk()) => (m === 'in' ? AUDIBLE_IN : MARKETS[m] ? `https://api.${MARKETS[m][0]}/1.0/catalog/products` : AUDIBLE);
const GROUPS = 'contributors,product_desc,product_attrs,media,series,rating,category_ladders';

function fromAudible(p, market = '') {
  const img = p.product_images || {};
  const s = p.series?.[0];
  return {
    uid: 'au:' + p.asin,
    source: 'au',
    kind: 'discover',
    title: p.title,
    author: (p.authors || []).map((a) => a.name).slice(0, 2).join(', '),
    narrator: (p.narrators || []).map((a) => a.name).slice(0, 2).join(', '),
    cover: img['500'] || img['1024'] || '',
    coverHi: img['1024'] || '', // the sharp picture for the big book-page cover (the 500 one is a smaller file)
    year: (p.release_date || '').slice(0, 4),
    released: p.release_date ? Date.parse(p.release_date) || 0 : 0,
    ...(p.sample_url ? { sample: p.sample_url } : {}),
    duration: p.runtime_length_min ? p.runtime_length_min * 60 : 0,
    series: s ? `${s.title}${s.sequence ? ` #${s.sequence}` : ''}` : '',
    description: stripHtml(p.publisher_summary || p.merchandising_summary || ''),
    ...(p.publisher_name ? { publisher: p.publisher_name } : {}),
    link: `https://www.${market === 'in' ? 'audible.in' : MARKETS[market]?.[0] || 'audible.com'}/pd/${p.asin}`,
    ...(market ? { market } : {}),
    ...(p.language ? { language: p.language } : {}),
    genres: [...new Set((p.category_ladders || []).flatMap((l) => (l.ladder || []).map((x) => x.name)).filter(Boolean))],
    ...audibleRating(p),
  };
}

/** Star rating and number of ratings from Audible's `rating` response group. */
export function audibleRating(p) {
  const r = p.rating?.overall_distribution || {};
  const rating = Number(r.display_average_rating || r.average_rating) || 0;
  if (!rating) return {};
  // Audible also rates the story and the narrator's performance separately.
  const part = (d) => Number(d?.display_average_rating || d?.average_rating) || 0;
  const story = part(p.rating.story_distribution);
  const narration = part(p.rating.performance_distribution);
  return { rating, ratings: Number(r.num_ratings || p.rating?.num_reviews) || 0, ...(story ? { story } : {}), ...(narration ? { narration } : {}) };
}

const pools = new Map();
// English listings only (Hindi allowed): no German, Chinese, Spanish… editions or titles in other scripts.
const OTHER_SCRIPT = /[\u0400-\u04FF\u0590-\u06FF\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;
export const wantedLanguage = (lang, title = '') => {
  if (OTHER_SCRIPT.test(title)) return false;
  const l = String(lang || '').toLowerCase();
  return !l || /^(en|english|hi|hindi)\b/.test(l) || l.startsWith('en-') || l.startsWith('en_');
};
// The chosen language's store keeps its own language (and untagged titles); English keeps English / Hindi.
const fits = (p, m) => (m ? !p.language || String(p.language).toLowerCase().startsWith(MARKETS[m][1]) : wantedLanguage(p.language, p.title));
// Audible mixes podcast episodes ("Project Hail Mary by Andy Weir", a show about the book) in with books.
// Not always typed as one (16 Dec: Offscript's episode came through), so also: no narrator and
// calls itself a podcast.
export const isPodcast = (p) =>
  /podcast/i.test(`${p.content_type || ''} ${p.content_delivery_type || ''}`) ||
  (!(p.narrators || []).length && /\bpodcast/i.test(`${p.title || ''} ${p.publisher_summary || ''} ${p.merchandising_summary || ''}`));
// Book summaries and reviews ("The New Silk Roads by Peter Frankopan - Book Summary"): not the book.
// Only clear cases: "Summary Justice" or "Summary Judgment" (novels) stay.
const SUMMARY = /\b(book summary|summary (of|and analysis)|summari[sz]ed|book review|study guide|workbook for|cliff'?s ?notes)\b|[-–:|(]\s*summary\b/i;
/**
 * A real book, for recommendation shelves (also saved ones): not a summary, not a podcast episode
 * (no narrator, calls itself a podcast or is a talk show "with" a guest), at least an hour long.
 */
export const realBook = (b) =>
  !!b?.title &&
  !SUMMARY.test(`${b.title} ${b.subtitle || ''}`) &&
  !(!b.narrator && (/\bpodcast/i.test(`${b.title} ${b.description || ''}`) || /\bwith [A-Z][\w.'-]+ [A-Z][\w.'-]+ ?\|/.test(b.title))) &&
  !(b.duration && b.duration < 3600);
// Read by a computer voice (Amazon's "Virtual Voice"): kept out of top and taste lists.
export const aiVoice = (b) => /virtual voice/i.test(String(b?.narrator || ''));
/** Good enough for a "top" list (owner, 28 Dec: a 2.8★ book with 6 ratings sat in the top titles).
 *  strict: 4.2★+ from 30+ ratings. Gentle (new books, moods): only drops ones rated poorly by 10+ people. */
export const worthy = (b, { strict = true } = {}) =>
  !aiVoice(b) && (strict ? (Number(b.rating) || 0) >= 4.2 && (Number(b.ratings) || 0) >= 30 : !((Number(b.ratings) || 0) >= 10 && (Number(b.rating) || 0) < 4));
const products = (d, key = 'products') => {
  const m = mk();
  return (d?.[key] || []).filter((p) => p.title && !isPodcast(p) && !SUMMARY.test(`${p.title} ${p.subtitle || ''}`) && fits(p, m)).map((p) => fromAudible(p, m));
};

export const audible = {
  /** Audible bestsellers for a genre (listing only). */
  genre(name) {
    return cachedList(`au-genre|${mk()}|${String(name).toLowerCase()}`, () => audible.genreNow(name));
  },
  async genreNow(name) {
    const run = (sort) => getJson(`${base()}?` + qs({ keywords: name, num_results: 40, products_sort_by: sort, response_groups: GROUPS, image_sizes: '500,1024' }));
    let d;
    try {
      d = await run('BestSellers');
    } catch {
      d = await run('Relevance');
    }
    return products(d).map((b, i) => ({ ...b, rank: i + 1 }));
  },
  /** Every book of a series on Audible, in reading order (by its number in the series). */
  async series(name, author = '') {
    const want = String(name || '').toLowerCase().trim();
    if (!want) return [];
    const d = await getJson(`${base()}?` + qs({ keywords: `${name} ${author}`.trim(), num_results: 50, products_sort_by: 'Relevance', response_groups: GROUPS, image_sizes: '500,1024' }));
    const byNum = new Map();
    for (const p of d.products || []) {
      const s = (p.series || []).find((x) => String(x.title || '').toLowerCase().trim() === want);
      if (!s || !p.title || isPodcast(p) || !wantedLanguage(p.language, p.title)) continue;
      const n = parseFloat(s.sequence);
      const key = Number.isFinite(n) ? n : `x:${p.asin}`;
      const b = { ...fromAudible(p), series: `${s.title}${s.sequence ? ` #${s.sequence}` : ''}`, seriesN: Number.isFinite(n) ? n : null };
      // One edition per number: the best-rated (unabridged, most listeners).
      const cur = byNum.get(key);
      if (!cur || (b.ratings || 0) > (cur.ratings || 0)) byNum.set(key, b);
    }
    return [...byNum.values()].sort((a, b) => (a.seriesN ?? 1e9) - (b.seriesN ?? 1e9));
  },
  async search(term) {
    if (!term.trim()) return [];
    const d = await getJson(`${base()}?` + qs({ keywords: term, num_results: 24, products_sort_by: 'Relevance', response_groups: GROUPS, image_sizes: '500,1024' }));
    return sinkCopycats(products(d));
  },
  /** Audible's "listeners also enjoyed" for an ASIN, falling back to same-author titles. */
  async related(asin, { exclude = [] } = {}) {
    const skip = new Set([asin, ...exclude]);
    const sims = async (type) =>
      products(await getJson(`${base()}/${asin}/sims?` + qs({ similarity_type: type, num_results: 24, response_groups: GROUPS, image_sizes: '500,1024' })), 'similar_products');
    let out = await sims('RawSimilarities').catch(() => []);
    if (out.length < 4) out = [...out, ...(await sims('ByTheSameAuthor').catch(() => []))];
    const seen = new Set();
    return out.filter((b) => {
      const k = b.uid.slice(3);
      if (skip.has(k) || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  },
  /** An author's best-selling titles. */
  async byAuthor(name) {
    if (!name) return [];
    const run = (sort) => getJson(`${base()}?` + qs({ author: name, num_results: 24, products_sort_by: sort, response_groups: GROUPS, image_sizes: '500,1024' }));
    const d = await run('BestSellers').catch(() => run('Relevance'));
    return products(d);
  },
  /** A publisher's audiobooks (Tantor Audio, Penguin Audio…), best-selling first. */
  async byPublisher(name) {
    if (!name) return [];
    const run = (sort) => getJson(`${base()}?` + qs({ publisher: name, num_results: 40, products_sort_by: sort, response_groups: GROUPS, image_sizes: '500,1024' }));
    const d = await run('BestSellers').catch(() => run('Relevance'));
    return products(d);
  },
  /** Titles a narrator reads, best-selling first. */
  async byNarrator(name) {
    if (!name) return [];
    const run = (sort) => getJson(`${base()}?` + qs({ narrator: name, num_results: 24, products_sort_by: sort, response_groups: GROUPS, image_sizes: '500,1024' }));
    const d = await run('BestSellers').catch(() => run('Relevance'));
    return products(d);
  },
  /** First Audible match for a title/author, used as the seed for related titles. */
  async find(title, author) {
    const d = await getJson(`${base()}?` + qs({ title, author: author || undefined, num_results: 3, products_sort_by: 'Relevance', response_groups: GROUPS, image_sizes: '500,1024' }));
    return products(d)[0] || null;
  },
  /**
   * A genre's popular titles: a few pages of Audible best sellers (cached for the session),
   * the pool that Trending, Best of and For you pick from.
   */
  pool(name) {
    const key = `${mk()}|${String(name).toLowerCase()}`;
    if (!pools.has(key)) {
      const page = (n) =>
        getJson(`${base()}?` + qs({ keywords: name, num_results: 50, page: n, products_sort_by: 'BestSellers', response_groups: GROUPS, image_sizes: '500,1024' }))
          .then((d) => products(d))
          .catch(() => []);
      const job = cachedList(`au-pool|${key}`, () =>
        Promise.all([page(1), page(2), page(3)]).then((pages) => {
          const seen = new Set();
          return pages.flat().filter((b) => !seen.has(b.uid) && seen.add(b.uid)).map((b, i) => ({ ...b, rank: i + 1 }));
        })
      ).then((out) => {
        if (!out?.length) pools.delete(key); // try again next time
        return out || [];
      });
      pools.set(key, job);
    }
    return pools.get(key);
  },
  /** Popular right now: best sellers released in the last 18 months, in best-seller order. */
  async trending(name) {
    const since = Date.now() - 548 * 864e5;
    const all = await this.pool(name);
    const fresh = all.filter((b) => b.released && b.released >= since);
    const out = fresh.length >= 8 ? fresh : [...fresh, ...all.filter((b) => !fresh.includes(b))].slice(0, 40);
    return out.map((b, i) => ({ ...b, rank: i + 1 }));
  },
  /** The best-rated popular titles of a year ('all' = any year): high rating with plenty of ratings. */
  async bestOf(name, year = 'all') {
    const all = await this.pool(name);
    const inYear = year === 'all' ? all : all.filter((b) => b.year === String(year));
    const score = (b) => (b.rating || 0) * Math.log10((b.ratings || 0) + 10);
    return inYear.filter((b) => (b.rating || 0) >= 4 || !b.rating).sort((a, b) => score(b) - score(a)).map(({ rank, ...b }) => b);
  },
  /** Hindi audiobooks from Audible India for a topic, best sellers first. */
  async hindi(term = '') {
    const run = (keywords, sort) => getJson(`${AUDIBLE_IN}?` + qs({ keywords, num_results: 40, products_sort_by: sort, response_groups: GROUPS, image_sizes: '500,1024' }));
    const toBooks = (d) => (d?.products || []).filter((p) => p.title && !isPodcast(p)).map((p) => fromAudible(p, 'in'));
    const isHindi = (b) => /hindi/i.test(b.language || '') || /[\u0900-\u097F]/.test(b.title);
    let d = await run(term || 'hindi', 'BestSellers').catch(() => run(term || 'hindi', 'Relevance'));
    let out = toBooks(d).filter(isHindi);
    if (out.length < 6) out = [...out, ...toBooks(d).filter((b) => !b.language && !out.includes(b))];
    if (out.length < 6) {
      d = await run(`hindi ${term}`.trim(), 'Relevance').catch(() => null);
      const seen = new Set(out.map((b) => b.uid));
      // Keyword matches can include English editions; keep only Hindi or untagged ones.
      out = [...out, ...toBooks(d).filter((b) => !seen.has(b.uid) && (!b.language || isHindi(b)))];
    }
    return out.map((b, i) => ({ ...b, rank: i + 1 }));
  },
  async details(book) {
    const d = await getJson(`${base(book.market || '')}/${book.uid.slice(3)}?` + qs({ response_groups: GROUPS, image_sizes: '500,1024' }));
    return d.product ? { ...book, ...fromAudible(d.product, book.market) } : book;
  },
};

function fromGoogle(item) {
  const v = item.volumeInfo || {};
  const img = v.imageLinks || {};
  const cover = (img.extraLarge || img.large || img.medium || img.thumbnail || '').replace(/^http:/, 'https:').replace(/&edge=curl/, '').replace(/zoom=1/, 'zoom=2');
  return {
    uid: 'gbk:' + item.id,
    source: 'gbk',
    kind: 'discover',
    title: v.subtitle && v.title.length < 40 ? `${v.title}: ${v.subtitle}` : v.title,
    author: (v.authors || []).slice(0, 2).join(', '),
    cover,
    year: (v.publishedDate || '').slice(0, 4),
    description: stripHtml(v.description || ''),
    subjects: (v.categories || []).slice(0, 6),
    ...(v.averageRating ? { rating: +v.averageRating, ratings: +v.ratingsCount || 0 } : {}),
    link: v.infoLink || `https://books.google.com/books?id=${item.id}`,
  };
}

export const googleBooks = {
  async search(term) {
    if (!term.trim()) return [];
    const d = await getJson('https://www.googleapis.com/books/v1/volumes?' + qs({ q: term, maxResults: 24, printType: 'books', orderBy: 'relevance', langRestrict: 'en' }));
    return (d.items || []).filter((i) => i.volumeInfo?.title && wantedLanguage(i.volumeInfo.language, i.volumeInfo.title)).map(fromGoogle);
  },
  async details(book) {
    const d = await getJson(`https://www.googleapis.com/books/v1/volumes/${book.uid.slice(4)}`);
    return d?.volumeInfo ? { ...book, ...fromGoogle(d) } : book;
  },
};
