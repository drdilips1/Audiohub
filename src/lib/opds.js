// OPDS catalogs — the standard that Calibre-Web, Kavita, Komga, COPS and many libraries speak:
// browse your own ebook server and read its books in the app's reader. Pure parsing here (OPDS
// 1.x Atom feeds and OPDS 2 JSON); fetching and the screen live in components/opds.jsx.

const ACQ = /opds-spec\.org\/acquisition/;
// Covers: OPDS 1.1 "…/image" (and "…/image/thumbnail"); Calibre's own server still uses the
// older "…/cover" and "…/thumbnail" (no covers showed, 29 Nov); any image link as a last resort.
const IMG = /opds-spec\.org\/(image|cover|thumbnail)/;
const BIG = /opds-spec\.org\/(image|cover)$/;
const decode = (s) =>
  String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&amp;/g, '&')
    .trim();
const strip = (s) => decode(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const tag = (xml, name) => {
  const m = new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${name}>`, 'i').exec(xml);
  return m ? m[1] : '';
};
const attrs = (s) => {
  const out = {};
  for (const m of s.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) out[m[1].toLowerCase()] = decode(m[3] ?? m[4]);
  return out;
};
const links = (xml) => [...xml.matchAll(/<(?:\w+:)?link\b([^>]*?)\/?>/gi)].map((m) => attrs(m[1]));
const abs = (href, base) => {
  try {
    return new URL(href, base).href;
  } catch {
    return href || '';
  }
};

/** A short name for a file type: "application/x-mobipocket-ebook" → "MOBI". */
const FMT = { 'x-mobipocket-ebook': 'MOBI', 'vnd.amazon.ebook': 'AZW', 'x-fictionbook+xml': 'FB2', 'epub+zip': 'EPUB', pdf: 'PDF', 'vnd.comicbook+zip': 'CBZ', 'x-cbz': 'CBZ', 'vnd.comicbook-rar': 'CBR', 'x-cbr': 'CBR', plain: 'TXT', 'rtf': 'RTF', 'msword': 'DOC' };
const fmtName = (type) => {
  const t = String(type || '').split(';')[0].split('/').pop().toLowerCase();
  return FMT[t] || t.replace(/^x-/, '').replace(/\+(zip|xml)$/, '').toUpperCase();
};

/** A file the reader can open: EPUB first, then PDF. */
function pickFile(list) {
  const epub = list.find((l) => /epub/i.test(l.type || ''));
  const pdf = list.find((l) => /pdf/i.test(l.type || ''));
  return epub ? { url: epub.href, format: 'EPUB' } : pdf ? { url: pdf.href, format: 'PDF' } : null;
}

/**
 * One page of a catalog: { title, entries, next, search }. An entry is a book ({ kind: 'book',
 * title, author, summary, cover, file: { url, format } | null, other: ['MOBI', …] }) or a folder to
 * open ({ kind: 'nav', title, summary, url }). Links are made absolute against `base`.
 */
export function parseOpds(text, base = '') {
  const t = String(text || '').trim();
  if (t.startsWith('{')) return parseOpds2(JSON.parse(t), base);
  const feedHead = t.replace(/<entry\b[\s\S]*<\/entry>/gi, '');
  const feedLinks = links(feedHead).map((l) => ({ ...l, href: abs(l.href, base) }));
  const entries = [...t.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].map(([, e]) => {
    const ls = links(e).map((l) => ({ ...l, href: abs(l.href, base) }));
    const acq = ls.filter((l) => ACQ.test(l.rel || ''));
    const title = strip(tag(e, 'title')) || 'Untitled';
    const summary = strip(tag(e, 'summary') || tag(e, 'content')).slice(0, 600);
    if (acq.length) {
      const img = ls.find((l) => BIG.test(l.rel || '')) || ls.find((l) => IMG.test(l.rel || '')) || ls.find((l) => /^image\//i.test(l.type || ''));
      const authors = [...e.matchAll(/<(?:\w+:)?author\b[^>]*>([\s\S]*?)<\/(?:\w+:)?author>/gi)].map((m) => strip(tag(m[1], 'name'))).filter(Boolean);
      const file = pickFile(acq);
      const other = [...new Set(acq.map((l) => fmtName(l.type)).filter((f) => f && f !== file?.format))];
      return { kind: 'book', id: strip(tag(e, 'id')) || title, title, author: authors.join(', '), summary, cover: img?.href || '', file, other };
    }
    const nav = ls.find((l) => /atom\+xml|opds/i.test(l.type || '') && !/opds-spec\.org\/(image|acquisition)/.test(l.rel || '')) || ls.find((l) => l.href);
    return { kind: 'nav', id: strip(tag(e, 'id')) || title, title, summary, url: nav?.href || '' };
  });
  const next = feedLinks.find((l) => l.rel === 'next')?.href || '';
  const search = feedLinks.find((l) => l.rel === 'search') || null;
  return { title: strip(tag(feedHead, 'title')), entries, next, search: search ? { url: search.href, type: search.type || '' } : null };
}

/** OPDS 2 (JSON): navigation, publications and groups of them. */
function parseOpds2(j, base) {
  const nav = (j.navigation || []).map((n) => ({ kind: 'nav', id: n.href, title: n.title || 'Untitled', summary: '', url: abs(n.href, base) }));
  const pubs = [...(j.publications || []), ...(j.groups || []).flatMap((g) => g.publications || [])].map((p) => {
    const m = p.metadata || {};
    const acq = (p.links || []).filter((l) => /acquisition/.test(l.rel || '') || /epub|pdf/.test(l.type || '')).map((l) => ({ ...l, href: abs(l.href, base) }));
    const img = (p.images || [])[0];
    const author = [].concat(m.author || []).map((a) => (typeof a === 'string' ? a : a?.name)).filter(Boolean).join(', ');
    return { kind: 'book', id: m.identifier || m.title, title: m.title || 'Untitled', author, summary: strip(m.description || '').slice(0, 600), cover: img ? abs(img.href, base) : '', file: pickFile(acq), other: [] };
  });
  const groupsNav = (j.groups || []).flatMap((g) => (g.navigation || []).map((n) => ({ kind: 'nav', id: n.href, title: n.title || 'Untitled', summary: '', url: abs(n.href, base) })));
  const next = (j.links || []).find((l) => l.rel === 'next');
  const search = (j.links || []).find((l) => l.rel === 'search');
  return { title: j.metadata?.title || '', entries: [...nav, ...groupsNav, ...pubs], next: next ? abs(next.href, base) : '', search: search ? { url: abs(search.href, base), type: search.type || '' } : null };
}

/** The search address for `q`: an OpenSearch template ({searchTerms}), or a description's Url. */
export function searchUrl(template, q) {
  return String(template || '').replace(/\{searchTerms\??\}/g, encodeURIComponent(q)).replace(/\{[^}]+\?\}/g, '');
}
export function searchTemplate(descriptionXml, base = '') {
  const urls = [...String(descriptionXml || '').matchAll(/<(?:\w+:)?Url\b([^>]*?)\/?>/gi)].map((m) => attrs(m[1]));
  const u = urls.find((x) => /atom|opds/i.test(x.type || '')) || urls[0];
  return u?.template ? abs(u.template, base) : '';
}

/** The sign-in header for a catalog with a user name (Calibre-Web, Komga): HTTP Basic. */
export function authHeader(cat) {
  if (!cat?.user) return undefined;
  const raw = `${cat.user}:${cat.pass || ''}`;
  const b64 = btoa(unescape(encodeURIComponent(raw)));
  return { Authorization: `Basic ${b64}` };
}

/** Whether an answer is an OPDS catalog (an Atom feed or OPDS 2 JSON), not a web page. */
export function isOpds(text) {
  const t = String(text || '').trim();
  if (t.startsWith('{')) {
    try {
      const j = JSON.parse(t);
      return !!(j.navigation || j.publications || j.groups || j.metadata);
    } catch {
      return false;
    }
  }
  return /<feed\b/i.test(t.slice(0, 4000));
}

/**
 * The catalog addresses to try for what you typed: it first, then where the usual servers keep
 * their catalog — Calibre's own server and Calibre-Web (/opds), Komga (/opds/v1.2/catalog), COPS
 * (/feed.php). "http://65.90.11.61:8080" (Calibre's web page) → ".../opds" (29 Nov).
 */
export function opdsGuesses(url) {
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(url) ? url : 'http://' + url);
  } catch {
    return [url];
  }
  const root = u.origin + u.pathname.replace(/\/+$/, '');
  // Grimmory and Booklore: /api/v1/opds; BookOrbit and others: /opds, /api/opds.
  const out = [u.href, root + '/opds', root + '/api/v1/opds', root + '/opds/v1.2/catalog', root + '/api/opds', root + '/feed.php'];
  if (u.pathname !== '/') out.push(u.origin + '/opds', u.origin + '/api/v1/opds');
  return [...new Set(out)];
}
