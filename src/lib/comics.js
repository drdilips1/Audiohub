// Comics: the pure parts (no network, no screen) — which files in a CBZ are its pages and in
// what order, what a source says about access ("Free", "Subscription"…), the web searches an
// addon offers (GlobalComix, your library's Comics Plus), a series' issue list, and page turns.

const IMAGE = /\.(jpe?g|png|webp|gif|avif|bmp)$/i;

/**
 * The pages of a comic archive in reading order. Names are compared like a person would:
 * "page 2.jpg" before "page 10.jpg", folders first ("Batman 001/01.jpg"). Mac leftovers
 * ("__MACOSX/…", "._01.jpg") and thumbnails folders aren't pages.
 */
export function comicPages(names) {
  return (names || [])
    .filter((n) => IMAGE.test(n) && !/(^|\/)(__MACOSX|\.)/i.test(n) && !/(^|\/)thumbs?\//i.test(n))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
}

/**
 * A book on your shelves that is a comic (its own Comics shelf in Library): a CBZ, one opened
 * from a comics source, or one kept on the phone as a CBZ. `kept` is the saved-ebooks list.
 */
export const isComicBook = (b, kept = {}) => !!b && (b.comic === true || b.ebookFormat === 'CBZ' || kept?.[b.uid]?.format === 'CBZ');

/** A zip that is a comic (pictures, not an EPUB). */
export const isComicArchive = (names) => !(names || []).some((n) => /^META-INF\/container\.xml$/i.test(n)) && comicPages(names).length > 0;

const ACCESS = {
  free: { label: 'Free', note: '' },
  free_with_account: { label: 'Free with account', note: 'Sign in on the site to read it' },
  subscription: { label: 'Subscription', note: "Needs the site's membership" },
  purchase: { label: 'Paid', note: 'Bought on the site' },
  library: { label: 'Library', note: 'Read with your library card' },
  metadata: { label: 'Info only', note: 'Title and cover — nothing to read here' },
};

/** What a result's access_type means for you, or null when the source didn't say. */
export const accessInfo = (type) => ACCESS[String(type || '').toLowerCase()] || null;

/**
 * The searches an addon offers to open in the browser (manifest.webSearch), filled with the
 * title and with your own details for that addon (kept on this phone, e.g. your library's
 * Comics Plus link). [{ name, note, url }] — url is null when a detail it needs is missing.
 * Only web links are given back: a manifest can't make the app open anything else.
 */
export function webSearches(manifest, config = {}, title = '') {
  const out = [];
  for (const w of Array.isArray(manifest?.webSearch) ? manifest.webSearch : []) {
    if (!w || typeof w.url !== 'string' || !w.name) continue;
    let missing = false;
    const url = w.url.replace(/\{TITLE\}/g, encodeURIComponent(String(title || '').trim())).replace(/\{([a-z0-9_]+)\}/gi, (_, key) => {
      const v = String(config?.[key] ?? '').trim();
      if (!v) missing = true;
      return v;
    });
    let ok = null;
    if (!missing) {
      try {
        const u = new URL(url);
        if (/^https?:$/.test(u.protocol)) ok = u.href;
      } catch {}
    }
    // inApp: the site's reader opens in the app's own web screen (sign-in kept), not a browser tab.
    out.push({ name: String(w.name).slice(0, 40), note: String(w.note || '').slice(0, 120), url: ok, missing: missing || !ok, inApp: w.inApp === true });
  }
  return out;
}

/**
 * A series' issues as an addon's server lists them ({ issues: [...] } or { results: [...] }):
 * [{ key, title, number, url, date, access, downloadsUrl }], only those with a web link to read.
 */
export function issueList(data, base = '') {
  const list = Array.isArray(data?.issues) ? data.issues : Array.isArray(data?.results) ? data.results : Array.isArray(data) ? data : [];
  const abs = (v) => {
    if (!v) return '';
    try {
      const u = new URL(String(v), base || undefined);
      return /^https?:$/.test(u.protocol) ? u.href : '';
    } catch {
      return '';
    }
  };
  const seen = new Set();
  const out = [];
  for (const it of list) {
    const url = abs(it?.reading_url || it?.external_url || it?.url || '');
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const number = it.issue_number != null ? String(it.issue_number) : '';
    out.push({
      key: url,
      title: String(it.title || it.original_title || (number ? `#${number}` : 'Issue')).slice(0, 120),
      number,
      url,
      date: it.date || it.publication_date || '',
      access: it.access_type || '',
      downloadsUrl: it.download_available && (it.download_options_url || it.download_links_url) ? abs(it.download_options_url || it.download_links_url) : '',
    });
  }
  return out;
}

/**
 * The page after a tap or swipe, 0-based, kept inside the book. `side` is where you tapped:
 * 'left' or 'right'. Right to left (manga): the left side goes forward, like the printed book.
 */
export function turnPage(page, total, side, rtl = false) {
  const forward = rtl ? side === 'left' : side === 'right';
  return Math.min(Math.max(page + (forward ? 1 : -1), 0), Math.max(total - 1, 0));
}

/** Where you were in a comic (0-based page) from its saved progress, kept inside the book. */
export const resumePage = (saved, total) => Math.min(Math.max(Math.round(Number(saved?.comicPage) || 0), 0), Math.max(total - 1, 0));
