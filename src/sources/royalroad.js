// Royal Road: free web novels, found by title and made into an EPUB on the phone (its chapters, in
// order) for the app's reader. Four chapter pages at a time; Royal Road's hidden "stolen content"
// lines (paragraphs its own stylesheet hides) are left out.
import { getText } from '../lib/http.js';
import { makeEpub, toXhtml } from '../lib/makeepub.js';

const RR = 'https://www.royalroad.com';
export const MAX_CHAPTERS = 600;
const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const page = (url) => getText(url, { timeout: 20000, headers: { Accept: 'text/html' } });

/** "/fiction/12345/slug" → its id, or '' for anything else. */
export function fictionId(href) {
  try {
    const u = new URL(href, RR);
    const m = u.origin === RR && /^\/fiction\/(\d+)(?:\/[^/]*)?\/?$/.exec(u.pathname);
    return m ? m[1] : '';
  } catch {
    return '';
  }
}

export function readSearch(html) {
  const doc = parse(html);
  const out = [];
  const seen = new Set();
  for (const card of doc.querySelectorAll('.fiction-list-item')) {
    const a = card.querySelector("h2 a[href*='/fiction/'], h3 a[href*='/fiction/']");
    const id = a && fictionId(a.getAttribute('href'));
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const img = card.querySelector('img');
    const src = img?.getAttribute('src') || '';
    const m = /([\d,]+)\s+Chapters/i.exec(card.textContent || '');
    out.push({
      id,
      title: squash(a.textContent),
      author: squash(card.querySelector("a[href*='/profile/']")?.textContent),
      cover: /^https:\/\//.test(src) && !/nocover/i.test(src) ? src : '',
      chapters: m ? Number(m[1].replace(/,/g, '')) : 0,
      link: `${RR}/fiction/${id}`,
    });
  }
  return out;
}

/** Fiction page → { title, author, cover, chapters: [{ title, url }] } (oldest first). */
export function readFiction(html, id) {
  const doc = parse(html);
  const chapters = [];
  const seen = new Set();
  const add = (href, title) => {
    try {
      const u = new URL(href, RR);
      if (u.origin !== RR || !new RegExp(`^/fiction/${id}/[^/]*/chapter/\\d+`).test(u.pathname) || seen.has(u.pathname)) return;
      seen.add(u.pathname);
      chapters.push({ title: squash(title) || `Chapter ${chapters.length + 1}`, url: RR + u.pathname });
    } catch {}
  };
  for (const a of doc.querySelectorAll("table tbody tr a[href*='/chapter/'], .chapter-row a[href*='/chapter/']")) add(a.getAttribute('href'), a.textContent);
  // Newer pages list the chapters in a script (window.chapters = [...]).
  if (!chapters.length) {
    const m = /window\.chapters\s*=\s*(\[[\s\S]*?\]);/.exec(html);
    try {
      for (const c of m ? JSON.parse(m[1]) : []) if (c?.url && c.visible !== 0) add(c.url, c.title);
    } catch {}
  }
  const og = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
  return {
    title: squash(doc.querySelector('.fic-header h1, h1')?.textContent),
    author: squash(doc.querySelector(".fic-header a[href*='/profile/'], h4 a[href*='/profile/']")?.textContent),
    cover: /^https:\/\//.test(og) && !/nocover/i.test(og) ? og : '',
    chapters,
  };
}

/** A chapter page → its text as HTML, without the lines Royal Road's own stylesheet hides. */
export function readChapter(html) {
  const doc = parse(html);
  const hidden = new Set();
  for (const st of doc.querySelectorAll('style')) for (const m of st.textContent.matchAll(/\.([\w-]+)\s*\{[^}]*display\s*:\s*none/gi)) hidden.add(m[1]);
  const box = doc.querySelector('.chapter-inner.chapter-content, div.chapter-content');
  if (!box) throw new Error('Royal Road: a chapter page could not be read');
  for (const c of hidden) box.querySelectorAll(`.${CSS.escape(c)}`).forEach((e) => e.remove());
  box.querySelectorAll('[style*="display:none"], [style*="display: none"]').forEach((e) => e.remove());
  return toXhtml(box.innerHTML);
}

export async function rrSearch(q) {
  if (!String(q || '').trim()) return [];
  const html = await page(`${RR}/fictions/search?globalFilters=true&title=${encodeURIComponent(q.trim())}`);
  // A "checking your browser" page instead of results: said, not shown as "nothing found".
  if (!/fiction-list-item|fictions\/search/i.test(html) && /just a moment|cf-chl|challenge-platform|captcha/i.test(html)) throw new Error('Royal Road asked for a human check — open royalroad.com once in the browser, then try again');
  return readSearch(html);
}

/** The whole story as EPUB bytes. onProgress(done, total). */
export async function rrEpub(id, onProgress = () => {}) {
  const fic = readFiction(await page(`${RR}/fiction/${id}`), id);
  if (!fic.chapters.length) throw new Error('Royal Road listed no chapters for this story');
  const list = fic.chapters.slice(0, MAX_CHAPTERS);
  const out = new Array(list.length);
  let done = 0;
  for (let i = 0; i < list.length; i += 4) {
    await Promise.all(
      list.slice(i, i + 4).map(async (c, j) => {
        let body;
        try {
          body = readChapter(await page(c.url));
        } catch {
          body = '<p>(This chapter could not be loaded.)</p>';
        }
        out[i + j] = { title: c.title, html: body };
        onProgress(++done, list.length);
      }),
    );
  }
  return { ...fic, bytes: makeEpub({ title: fic.title, author: fic.author, id: `royalroad-${id}`, chapters: out }), more: fic.chapters.length - list.length };
}
