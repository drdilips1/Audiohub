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
export const isComicBook = (b, kept = {}) => !!b && (b.comic === true || /^CB[ZR]$/.test(b.ebookFormat || '') || /^CB[ZR]$/.test(kept?.[b.uid]?.format || ''));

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
      let v = String(config?.[key] ?? '').trim();
      // Two links pasted together ("https://…/manifest.jsonhttps://mylibrary…"): the last one is meant.
      const links = v.match(/https?:\/\/(?:(?!https?:\/\/)\S)+/gi);
      if (links?.length > 1) v = links[links.length - 1];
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
    // searches: it looks for this title. A site's home (your library's Comics Plus) can't say
    // whether it has the comic, so it isn't shown with the results — only in the addon's settings.
    out.push({ name: String(w.name).slice(0, 40), note: String(w.note || '').slice(0, 120), url: ok, missing: missing || !ok, inApp: w.inApp === true, searches: w.url.includes('{TITLE}') });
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
      // The chapter's pages, listed by the addon's server: it opens in the app's comic reader.
      pagesUrl: it.pages_url ? abs(it.pages_url) : '',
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

// A short stable id for a link (FNV-1a), so a chapter is the same book every time.
const idOf = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
};

/** Only web links to pictures, from a chapter's page list ({ pages: [...] }). */
export const pageList = (data) => (Array.isArray(data?.pages) ? data.pages : []).filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u));

/**
 * A whole series read in the app (a manga's chapters, newest first in `issuesUrl`) as one book:
 * one place on the shelves, your chapter and page remembered, reading straight through.
 * `series`: { title, author, cover, issuesUrl, direction }.
 */
export function seriesBook(series) {
  return {
    uid: `ser:${idOf(series.issuesUrl)}#comic`,
    source: 'ser',
    kind: 'text',
    comic: true,
    title: series.title,
    author: series.author || '',
    cover: series.cover || '',
    ebookFormat: 'SERIES',
    ebookUrl: series.issuesUrl,
    ebookName: series.title,
    direction: series.direction || '',
  };
}

/**
 * Which chapter to open (an index into the newest-first list): the one asked for, else the one
 * you were reading, else the first chapter (the oldest — the end of the list).
 */
export function chapterIndex(list, { want = '', saved = '' } = {}) {
  const at = (u) => (u ? (list || []).findIndex((x) => x.pagesUrl === u) : -1);
  const i = at(want) >= 0 ? at(want) : at(saved);
  return i >= 0 ? i : Math.max((list || []).length - 1, 0);
}

/** How far through a series you are (0–1), from your chapter (newest-first list) and page. */
export function seriesPercent(index, total, page = 0, pages = 1) {
  if (!total) return 0;
  const done = total - 1 - index; // chapters before this one
  return Math.min(Math.max((done + (pages > 1 ? page / (pages - 1) : 1)) / total, 0), 1);
}

/**
 * A comic search result as a page of its own (the book page): big cover, title, publisher,
 * year, size, blurb, and below it where to get it (the comic's sources and download options).
 */
export function comicPage(r) {
  return {
    uid: `cmx:${idOf(r.link || r.title || '')}`,
    source: 'cmx',
    kind: 'discover',
    comic: true,
    title: String(r.title || 'Comic'),
    author: r.author || r.publisher || '',
    cover: r.cover || '',
    year: r.year || '',
    description: r.blurb || '',
    size: r.size || 0,
    publisher: r.publisher || '',
    provider: r.provider || '',
  };
}

/**
 * Where a comic sits on the Comics shelf: 'hold' (you paused it), 'completed', 'reading' (started),
 * 'plan' (saved for later, not started) — or '' for none of those. `mark` is its saved progress.
 */
export function shelfStatus({ mark, later = false, status = '' } = {}) {
  if (status === 'hold') return 'hold';
  if (status === 'completed' || mark?.finished) return 'completed';
  if (mark && (mark.comicPage > 0 || mark.comicChapter || mark.percent > 0)) return 'reading';
  if (later || mark) return later ? 'plan' : 'reading';
  return '';
}

/**
 * Double-page spreads (tablet / phone sideways): the cover alone, then pairs 1–2, 3–4…
 * spreadStart: the first page of the spread a page is in. turnSpread: the spread after a tap or
 * swipe ('left' / 'right'; right to left for manga), or -1 past either end (the next or last chapter).
 */
export const spreadStart = (page) => (page <= 0 ? 0 : page % 2 === 1 ? page : page - 1);
export function turnSpread(page, total, side, rtl = false) {
  const start = spreadStart(page);
  const forward = rtl ? side === 'left' : side === 'right';
  const next = forward ? (start === 0 ? 1 : start + 2) : start <= 1 ? 0 : start - 2;
  if (forward && next > total - 1) return -1;
  if (!forward && start === 0) return -1;
  return next;
}

const KIND_ASK = {
  translate: 'Translate every speech bubble and caption on this comic page into English, panel by panel in reading order ("Panel 1 — …"). Keep names as they are. If it is already in English, say so in one line and explain any slang.',
  explain: 'Explain what is happening on this comic page in 3–5 short sentences: the scene, who is doing what, and anything a reader might miss (a callback, a joke, a visual hint).',
  who: 'Who are the characters on this comic page? For each one you can name: a line on who they are and their part in the story so far.',
};

/**
 * What to ask the AI about the page on screen. Spoiler-safe: only what's on the page and the story
 * up to where you are (`where`, e.g. "Chapter 43, page 5").
 */
export function pagePrompt(kind, { title = '', where = '', question = '' } = {}) {
  const task = question ? `Answer this about the comic page: ${question}` : KIND_ASK[kind] || KIND_ASK.explain;
  return `${task}

The comic is "${title}"${where ? `, and the reader is at ${where}` : ''}. Use what is on this page and what happened before it only — never mention events, reveals or characters from later in the story. Plain text, no markdown, under 120 words.`;
}

/** A spoiler-safe recap of a series up to the chapter you're on. */
export function recapPrompt({ title = '', upTo = '', notes = [] } = {}) {
  const seen = notes.filter(Boolean).slice(-8);
  return `Write "Previously, in ${title}": a recap of the story up to and including ${upTo || 'where the reader is'}, in 4–6 sentences, for someone coming back after a break. Main characters, where things stand, what was about to happen.
Only events up to ${upTo || 'that point'} — nothing later, no hints about what comes next.${seen.length ? `\nWhat the reader noted while reading:\n- ${seen.join('\n- ')}` : ''}
If you don't know this series well enough to be accurate, say so in one sentence instead of guessing. Plain text, no markdown.`;
}
