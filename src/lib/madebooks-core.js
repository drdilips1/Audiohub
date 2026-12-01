// Books you make yourself — several books combined into one, one book split into several, a
// book from an RSS feed. The rules only (lib/madebooks.js keeps them).

const clean = (s) =>
  String(s || '')
    .replace(/\.[a-z0-9]{2,4}$/i, '')
    .replace(/[._]+/g, ' ')
    .replace(/[\s\-–—:(#[]+$/g, '')
    .replace(/\b(?:part|pt|track|chapter|ch|cd|disc|disk)\s*$/i, '')
    .replace(/[\s\-–—:(#[]+$/g, '')
    .replace(/^\s*\d{1,3}\s*[-.–)]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * A name for a group of files: their shared start ("Salt Roads 2 - Chapter 1", "… 2" →
 * "Salt Roads 2"), cut at a word end; '' when they share too little.
 */
export function commonStart(names) {
  const list = (names || []).map((n) => String(n || '').replace(/\.[a-z0-9]{2,4}$/i, ''));
  if (!list.length) return '';
  if (list.length === 1) return clean(list[0]);
  let p = list[0];
  for (const n of list.slice(1)) {
    let i = 0;
    while (i < p.length && i < n.length && p[i].toLowerCase() === n[i].toLowerCase()) i++;
    p = p.slice(0, i);
  }
  // Don't end in the middle of a word or number ("Salt Roads 1" / "Salt Roads 12").
  if (/[\p{L}\p{N}]$/u.test(p) && list.some((n) => /[\p{L}\p{N}]/u.test(n[p.length] || ''))) p = p.replace(/[\p{L}\p{N}]+$/u, '');
  const out = clean(p);
  return out.length >= 3 ? out : '';
}

/** Track lists cut before each index in `cuts` (0 < cut < length): [[…], […]]. */
export function cutTracks(tracks, cuts) {
  const at = [...new Set((cuts || []).filter((c) => c > 0 && c < tracks.length))].sort((a, b) => a - b);
  const out = [];
  let from = 0;
  for (const c of [...at, tracks.length]) {
    out.push(tracks.slice(from, c));
    from = c;
  }
  return out;
}

/** Titles for split pieces: their files' shared start, else "Title · 2" (the first keeps the title). */
export function pieceTitles(title, pieces) {
  const used = new Set();
  return pieces.map((p, i) => {
    let t = commonStart(p.map((x) => x.title || x.name || ''));
    if (!t || used.has(t.toLowerCase())) t = i === 0 ? title : `${title} · ${i + 1}`;
    used.add(t.toLowerCase());
    return t;
  });
}

/**
 * A feed's episodes in the order to listen to them as a book: by episode number when every item
 * has one, else oldest first when the dates differ, else the feed's own order.
 */
export function feedOrder(episodes) {
  const list = (episodes || []).slice();
  const byFeed = (a, b) => (a.order ?? 0) - (b.order ?? 0);
  if (list.length && list.every((e) => e.episode > 0) && new Set(list.map((e) => `${e.season || 0}/${e.episode}`)).size === list.length)
    return list.sort((a, b) => (a.season || 0) - (b.season || 0) || a.episode - b.episode || byFeed(a, b));
  const dates = new Set(list.map((e) => e.date || 0));
  if (dates.size === list.length && !dates.has(0)) return list.sort((a, b) => a.date - b.date);
  // LibriVox and the like: all on one date, listed in order (some feeds newest first by date too).
  return list.sort(byFeed);
}
