// Free audiobook sites that post a book's MP3 parts on its page (WordPress, one <audio> per part,
// long books over numbered pages): FullLengthAudioBooks, BookAudioBooks, GoldenAudiobooks, HotAudioBooks
// and AppAudioBooks (one family: the same ipaudio audio hosts). Shown as free streams in a
// book's Sources; Play opens the book with its parts as tracks. Layouts as Cinder's adapters read them.
import { getText } from '../lib/http.js';
import { mainTitle, surname, matches } from '../lib/match.js';

// The store edition names no site: none of this is in it.
export const SITES = import.meta.env.VITE_EDITION === 'store' ? {} : {
  fla: { name: 'FullLengthAudioBooks', base: 'https://fulllengthaudiobooks.com', body: '.entry.clearfix', cover: '.wp-caption img' },
  bab: { name: 'BookAudioBooks', base: 'https://bookaudiobooks.com', body: '.entry-content', cover: '.image-hover-wrapper img, .entry-content .wp-caption img, .entry-content img.wp-image' },
  // Search results: `item` (one per book) and its `link`; the book page's parts are in `body`.
  gab: { name: 'GoldenAudiobooks', base: 'https://goldenaudiobooks.com', item: 'article', link: 'h2.title-post a', body: '.post-single', cover: '.post-cover img, img.wp-post-image' },
  hab: { name: 'HotAudioBooks', base: 'https://hotaudiobooks.com', item: 'div.post.serp, article.post', link: 'h2 a', body: '.entry', cover: 'img' },
  aab: { name: 'AppAudioBooks', base: 'https://appaudiobooks.com', body: '.entry.clearfix', cover: '.wp-caption img, img.wp-post-image' },
};
const MEDIA_HOSTS = /^ipaudio\d*\.(?:club|com)$/i;
const MAX_PAGES = 96;

const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/** A book's path on the site ("/the-book-slug/"), or '' for anything else (other sites, pages, queries). */
export function bookPath(raw, base) {
  try {
    const u = new URL(raw, base + '/');
    if (u.origin !== base || u.search || u.hash) return '';
    const path = decodeURIComponent(u.pathname);
    if (!/^\/[a-z0-9\u00c0-\uffff][a-z0-9_\u00c0-\uffff-]*\/?$/i.test(path)) return '';
    return u.pathname.replace(/\/?$/, '/');
  } catch {
    return '';
  }
}

const dropAudiobook = (t) => t.replace(/\s+audio[\s-]?books?(?:\s+(?:free|online))*(?=\s*(?:\(|$))/gi, '').trim();
/** "Author – Title Audiobook Free" (or HotAudioBooks' "Title Audiobook by Author") → { title, author }. */
export function splitHeading(label) {
  const text = squash(label);
  const by = /^(.+?)\s+audio[\s-]?books?\s+by\s+(.+)$/i.exec(text);
  if (by) return { title: dropAudiobook(by[1]) || by[1], author: by[2].trim() };
  const m = /^(.+?)\s+[–—-]\s+(.+)$/.exec(text);
  const title = dropAudiobook(m ? m[2] : text);
  return { title: title || text, author: m ? m[1].trim() : '' };
}

/** An MP3 part: on the site itself or its audio hosts, https only; the player's "_=123" counter dropped. */
export function mediaUrl(raw, pageUrl, base) {
  try {
    const u = new URL(raw, pageUrl);
    if (u.protocol !== 'https:' || !/\.mp3$/i.test(u.pathname) || !(u.origin === base || MEDIA_HOSTS.test(u.hostname))) return '';
    const q = u.search.slice(1).split('&').filter((p) => p && !/^_=\d+$/.test(p)).join('&');
    return u.origin + u.pathname + (q ? '?' + q : '');
  } catch {
    return '';
  }
}

/** Same book: every word of the main title, and the surname when both sides name an author. */
export function sameBook(hit, title, author) {
  const t = mainTitle(title);
  if (!t || !matches(t, hit.title) || !matches(mainTitle(hit.title), t)) return false;
  const s = surname(author || '');
  return !s || !hit.author || matches(s, hit.author);
}

const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
const imgSrc = (img) => img && (img.getAttribute('data-lazy-src') || img.getAttribute('data-src') || img.getAttribute('src'));

/** Search page → books. */
export function readList(html, key) {
  const site = SITES[key];
  const doc = parse(html);
  const out = [];
  const seen = new Set();
  for (const post of doc.querySelectorAll(site.item || 'article.post')) {
    const a = post.querySelector(site.link || 'h2.entry-title a');
    const path = a && bookPath(a.getAttribute('href'), site.base);
    if (!path || seen.has(path) || !squash(a.textContent)) continue;
    seen.add(path);
    const { title, author } = splitHeading(a.getAttribute('title') || a.textContent);
    const cover = imgSrc(post.querySelector(site.cover)) || '';
    out.push({ uid: `${key}:${path}`, source: key, kind: 'audio', title, author, cover: /^https:/.test(cover) ? cover : '', link: site.base + path, free: true });
  }
  return out;
}

/** A book page → its MP3 parts and the numbers of its other pages. */
export function readPage(html, key, pageUrl, path = new URL(pageUrl).pathname) {
  const site = SITES[key];
  const doc = parse(html);
  const post = doc.querySelector('article.post') || doc.querySelector(site.body)?.closest('article, .post-single, .entry-box') || doc.body;
  const body = post?.querySelector(site.body) || (post?.matches?.(site.body) ? post : null);
  const heading = squash((post?.querySelector('h1.entry-title') || doc.querySelector('h1'))?.textContent);
  if (!body || !heading) throw new Error(`${site.name}: the book page could not be read`);
  const tracks = [];
  for (const audio of body.querySelectorAll('audio')) {
    const tries = [audio.getAttribute('src'), ...[...audio.querySelectorAll('source[src], a[href]')].map((x) => x.getAttribute('src') || x.getAttribute('href'))];
    const url = tries.map((t) => t && mediaUrl(t, pageUrl, site.base)).find(Boolean);
    if (url) tracks.push(url);
  }
  const pages = [...post.querySelectorAll('.page-links a[href]')]
    .map((a) => {
      try {
        const u = new URL(a.getAttribute('href'), pageUrl);
        const tail = u.origin === site.base && u.pathname.startsWith(path) ? u.pathname.slice(path.length) : '';
        return /^[1-9]\d*\/?$/.test(tail) ? Number(tail.replace('/', '')) : 0;
      } catch {
        return 0;
      }
    })
    .filter((n) => n > 0 && n <= MAX_PAGES);
  const og = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
  const desc = [...body.querySelectorAll('p')]
    .filter((p) => !p.querySelector('audio, source, script, iframe'))
    .map((p) => squash(p.textContent))
    .filter((t) => t.length >= 55 && !/^https?:\/\//i.test(t))
    .slice(0, 3)
    .join('\n\n');
  return { heading, tracks, pages, cover: /^https:/.test(og) ? og : '', description: desc };
}

const page = (url) => getText(url, { timeout: 15000, headers: { Accept: 'text/html' } });

function makeSource(key) {
  const site = SITES[key];
  return {
    async search(term) {
      const q = squash(term);
      if (!q) return [];
      return readList(await page(`${site.base}/?s=${encodeURIComponent(q)}`), key);
    },
    async details(book) {
      const path = book.uid.slice(key.length + 1);
      const first = site.base + path;
      const one = readPage(await page(first), key, first, path);
      const last = Math.max(1, ...one.pages);
      const urls = [...one.tracks];
      for (let n = 2; n <= last; n++) {
        const at = `${first}${n}/`;
        for (const u of readPage(await page(at), key, at, path).tracks) if (!urls.includes(u)) urls.push(u);
      }
      if (!urls.length) throw new Error(`${site.name}: no audio on this book's page`);
      const { title, author } = splitHeading(one.heading);
      return {
        ...book,
        title: book.title || title,
        author: book.author || author,
        cover: book.cover || one.cover,
        description: book.description || one.description,
        link: first,
        tracks: urls.map((url, i) => ({ title: `Part ${i + 1}`, url, index: i })),
      };
    },
  };
}

const none = { search: async () => [], details: async (b) => b };
export const fla = SITES.fla ? makeSource('fla') : none;
export const bab = SITES.bab ? makeSource('bab') : none;
export const gab = SITES.gab ? makeSource('gab') : none;
export const hab = SITES.hab ? makeSource('hab') : none;
export const aab = SITES.aab ? makeSource('aab') : none;
