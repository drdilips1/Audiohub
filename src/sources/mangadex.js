// MangaDex (official public API, api.mangadex.org): manga found by title, read in the app's comic
// reader. Its answers are turned into the reader's own shapes — a chapter list ({ issues }) and a
// chapter's pages ({ pages }) — so the reader, downloads and progress work as for any series.
import { getJson, qs } from '../lib/http.js';
import { settings } from '../lib/store.js';

const API = 'https://api.mangadex.org';
export const mdOn = () => import.meta.env.VITE_EDITION !== 'store' && settings.get().mangadex !== false;
const lang = () => settings.get().mangaLang || 'en';

const pick = (o) => (o && (o.en || o['ja-ro'] || Object.values(o)[0])) || '';

/** /manga search answer → comic results (the shape sourceaddons.js makes for comic sources). */
export function readSearch(d, want = '') {
  return (d?.data || []).map((m, i) => {
    const a = m.attributes || {};
    const rel = (t) => (m.relationships || []).filter((r) => r.type === t);
    const cover = rel('cover_art')[0]?.attributes?.fileName;
    const title = pick(a.title) || pick((a.altTitles || [])[0]);
    const lc = String(a.originalLanguage || '');
    return {
      key: `mangadex:${m.id}`,
      addon: 'MangaDex',
      provider: 'MangaDex',
      contentType: 'comic',
      title,
      author: rel('author').map((r) => r.attributes?.name).filter(Boolean).join(', '),
      cover: cover ? `https://uploads.mangadex.org/covers/${m.id}/${cover}.256.jpg` : '',
      blurb: String(pick(a.description)).replace(/\s+/g, ' ').trim().slice(0, 300),
      year: a.year ? String(a.year) : '',
      reader: 'app',
      access: 'free',
      issuesUrl: `${API}/manga/${m.id}/feed?` + qs({ 'translatedLanguage[]': lang(), 'order[chapter]': 'desc', limit: 500, includeExternalUrl: 0, 'contentRating[]': ['safe', 'suggestive'] }),
      // Japanese manga right to left; Korean / Chinese webtoons top to bottom.
      direction: lc === 'ja' ? 'rtl' : lc === 'ko' || lc.startsWith('zh') ? 'vertical' : '',
      link: `https://mangadex.org/title/${m.id}`,
      score: want ? 1 - i / 100 : 1,
      size: 0,
      seeders: null,
      magnet: '',
      hash: '',
    };
  });
}

/** Chapter feed → the reader's chapter list, newest first, one per chapter number. */
export function readFeed(d) {
  const seen = new Set();
  const issues = [];
  for (const c of d?.data || []) {
    const a = c.attributes || {};
    if (a.externalUrl || !(a.pages > 0)) continue;
    const n = a.chapter == null ? '' : String(a.chapter);
    const id = n || c.id;
    if (seen.has(id)) continue;
    seen.add(id);
    issues.push({ title: [n && `Chapter ${n}`, a.title].filter(Boolean).join(' · ') || 'Oneshot', issue_number: n, url: `https://mangadex.org/chapter/${c.id}`, pages_url: `${API}/at-home/server/${c.id}`, date: a.publishAt || '' });
  }
  return { issues };
}

/** at-home answer → the chapter's picture links (the smaller "data-saver" ones: quicker, less data). */
export function readPages(d) {
  const ch = d?.chapter;
  if (!d?.baseUrl || !ch?.hash) return { pages: [] };
  const files = ch.dataSaver?.length ? ch.dataSaver : ch.data || [];
  const kind = ch.dataSaver?.length ? 'data-saver' : 'data';
  return { pages: files.map((f) => `${d.baseUrl}/${kind}/${ch.hash}/${f}`) };
}

export const isMangaDex = (url) => String(url || '').startsWith(API + '/');

/** The reader's JSON for a link: MangaDex's answers in the reader's shapes, anything else as it is. */
export async function comicJson(url, opts = {}) {
  if (!isMangaDex(url)) return getJson(url, opts);
  const path = new URL(url).pathname;
  if (/^\/at-home\/server\//.test(path)) return readPages(await getJson(url, { ...opts, fresh: true }));
  if (/^\/manga\/[^/]+\/feed$/.test(path)) {
    const all = [];
    for (let offset = 0; offset < 3000; offset += 500) {
      const d = await getJson(`${url}&offset=${offset}`, opts);
      all.push(...(d?.data || []));
      if (!d || offset + 500 >= (d.total || 0)) break;
    }
    return readFeed({ data: all });
  }
  return getJson(url, opts);
}

/** Manga by title (with covers and authors). */
export async function mdSearch(q) {
  const t = String(q || '').trim();
  if (!t || !mdOn()) return [];
  const d = await getJson(
    `${API}/manga?` +
      qs({ title: t, limit: 8, 'includes[]': ['cover_art', 'author'], 'availableTranslatedLanguage[]': lang(), 'contentRating[]': ['safe', 'suggestive'], 'order[relevance]': 'desc', hasAvailableChapters: 'true' }),
    { timeout: 15000 },
  );
  return readSearch(d, t);
}
