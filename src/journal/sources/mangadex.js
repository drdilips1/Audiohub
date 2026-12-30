// MangaDex (official public API, api.mangadex.org): series already saved from it read in the app's comic
// reader (its search was removed 28 Dec). Its answers are turned into the reader's own shapes — a
// chapter list ({ issues }) and a chapter's pages ({ pages }) — so the reader, downloads and progress
// work as for any series.
import { getJson } from '../../lib/http.js';

const API = 'https://api.mangadex.org';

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
