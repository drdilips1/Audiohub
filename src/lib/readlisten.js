// Read → listen: from the paragraph you're on in the ebook to the same point in its audiobook.
// The ebook's text and the narration run in step, so the share of the text before the paragraph
// is about the share of the audiobook before it (front matter and credits make it a little off;
// "Follow the audio" then puts the text exactly where the narrator is).

/** How far into the text paragraph `i` starts, 0–1, from the paragraphs' lengths in characters. */
export function paragraphFraction(lengths, i) {
  const list = (lengths || []).map((n) => Math.max(0, n || 0));
  const total = list.reduce((a, b) => a + b, 0);
  if (!total || i <= 0) return 0;
  const before = list.slice(0, Math.min(i, list.length)).reduce((a, b) => a + b, 0);
  return Math.min(0.995, before / total);
}

/** Listen → read: the paragraph that's `frac` (0–1) of the way through the text. */
export function paragraphAt(lengths, frac) {
  const list = (lengths || []).map((n) => Math.max(0, n || 0));
  const total = list.reduce((a, b) => a + b, 0);
  if (!total || !(frac > 0)) return 0;
  const want = Math.min(1, frac) * total;
  let at = 0;
  for (let i = 0; i < list.length; i++) {
    if (at + list[i] > want) return i;
    at += list[i];
  }
  return list.length - 1;
}

// Short words before a full stop that don't end a sentence ("Mr. Darcy", "e.g. this").
const ABBR = /(?:^|\s)(?:mr|mrs|ms|dr|st|prof|sr|jr|vs|etc|e\.g|i\.e|no|vol|ch|fig|p|pp|[a-z])\.$/i;

/**
 * Follow the audio: [start, end) of the sentence that holds word `k` (counted by whitespace)
 * of a paragraph's text, or null when there's no such word.
 */
export function sentenceAround(text, k) {
  const s = String(text || '');
  if (!(k >= 0)) return null;
  const re = /\S+/g;
  let m;
  let n = 0;
  let pos = -1;
  while ((m = re.exec(s))) if (n++ === Math.floor(k)) (pos = m.index), (n = Infinity);
  if (pos < 0) return null;
  // Sentence ends: . ! ? … then closing quotes / brackets, then a space (or the end).
  const ends = [];
  const end = /[.!?…]+["'”’)\]]*(?=\s|$)/g;
  while ((m = end.exec(s))) if (!ABBR.test(s.slice(Math.max(0, m.index - 6), m.index + 1))) ends.push(m.index + m[0].length);
  let start = 0;
  let stop = s.length;
  for (const e of ends) {
    if (e <= pos) start = e;
    else {
      stop = e;
      break;
    }
  }
  while (start < stop && /\s/.test(s[start])) start++;
  return start < stop ? [start, stop] : null;
}

// ---- Chapters as anchors (1 Dec) --------------------------------------------------------
// The share of the whole text was a poor guess for books with long credits, music or a full
// cast (Harry Potter full-cast: "Audio to here" landed minutes off and never found the place).
// Where the audiobook's chapter names match headings in the ebook, the guess is made inside the
// chapter instead: its start in the audio + the share of that chapter's text.

const NUMS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
/** "Eight" → 8, "twenty-one" → 21, "XII" → 12, "08" → 8; else NaN. */
export function numberIn(word) {
  const w = String(word || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (/^\d+$/.test(w)) return Number(w);
  const i = NUMS.indexOf(w);
  if (i >= 0) return i;
  const [t, u] = w.split('-');
  const ti = TENS.indexOf(t);
  if (ti >= 2) return ti * 10 + (u ? NUMS.indexOf(u) : 0);
  if (/^[ivxlc]+$/.test(w) && w.length <= 7) {
    const R = { i: 1, v: 5, x: 10, l: 50, c: 100 };
    let n = 0;
    for (let k = 0; k < w.length; k++) n += R[w[k]] < (R[w[k + 1]] || 0) ? -R[w[k]] : R[w[k]];
    return n;
  }
  return NaN;
}
const plain = (s) => String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
/** A chapter title → { num, name }: "Chapter Eight - The Quidditch World Cup" → { 8, 'the quidditch world cup' }. */
export function chapterKey(title) {
  let s = String(title || '').replace(/\.(mp3|m4a|m4b)$/i, '');
  let num = NaN;
  const m = /^\s*(?:\d+\s*[-–—.:]\s*)?(?:chapter|ch\.?|part|book)?\s*([0-9]+|[a-z]+(?:-[a-z]+)?)\b\s*[-–—.:]?\s*/i.exec(s);
  if (m && /chapter|ch\.?|part|book/i.test(m[0])) {
    num = numberIn(m[1]);
    if (!Number.isNaN(num)) s = s.slice(m[0].length);
  } else if (m && /^\s*\d+\b/.test(s)) {
    num = numberIn(m[1]);
    if (!Number.isNaN(num)) s = s.slice(m[0].length);
  }
  return { num, name: plain(s) };
}

/**
 * Audiobook chapters matched to ebook paragraphs, in order: [{ para, start }].
 * heads: [{ para, text }] — short paragraphs (headings, or chapter titles set as text);
 * chapters: [{ title, start }] from the player. Matched by name, else by number.
 */
export function chapterAnchors(heads, chapters) {
  const out = [];
  let from = 0;
  for (const c of chapters || []) {
    const k = chapterKey(c.title);
    if (!k.name && Number.isNaN(k.num)) continue;
    for (let j = from; j < heads.length; j++) {
      const h = chapterKey(heads[j].text);
      const byName = k.name && k.name.length >= 4 && (h.name === k.name || plain(heads[j].text) === k.name);
      const byNum = !k.name && !Number.isNaN(k.num) && h.num === k.num && !h.name;
      if (byName || byNum) {
        out.push({ para: heads[j].para, start: c.start });
        from = j + 1;
        break;
      }
    }
  }
  // A handful of matches, in order, or nothing (a chance match or two would mislead).
  return out.length >= Math.min(3, (chapters || []).length) ? out : [];
}

/** Read → listen: the audio time of paragraph `i`, inside its chapter; null without anchors. */
export function timeForPara(lengths, anchors, i, total) {
  if (!anchors?.length) return null;
  let k = -1;
  for (let j = 0; j < anchors.length; j++) if (anchors[j].para <= i) k = j;
  if (k < 0) return null;
  const a = anchors[k];
  const b = anchors[k + 1] || { para: lengths.length, start: total };
  const sum = (x, y) => lengths.slice(x, y).reduce((s, n) => s + Math.max(0, n || 0), 0);
  const whole = sum(a.para, b.para);
  const share = whole ? sum(a.para, i) / whole : 0;
  return a.start + share * Math.max(0, b.start - a.start);
}

/** Listen → read: the paragraph heard at audio time `t`, inside its chapter; null without anchors. */
export function paraForTime(lengths, anchors, t, total) {
  if (!anchors?.length) return null;
  let k = -1;
  for (let j = 0; j < anchors.length; j++) if (anchors[j].start <= t) k = j;
  if (k < 0) return null;
  const a = anchors[k];
  const b = anchors[k + 1] || { para: lengths.length, start: total };
  const span = Math.max(1, b.start - a.start);
  const part = lengths.slice(a.para, b.para);
  return a.para + paragraphAt(part, Math.min(0.999, (t - a.start) / span));
}

/**
 * Follow the audio, steadier: a place the narrator was found at is taken when it carries on
 * from the last one (a little back, or as far ahead as the time since allows); a jump elsewhere
 * only when found there twice in a row (one stray match used to send the light a few lines off).
 * Returns { pos, cand } — pos: the place to show (unchanged when not taken), cand: a jump waiting.
 */
export function steadyPlace(prev, found, secs, cand = null) {
  if (prev == null) return { pos: found, cand: null };
  const ahead = prev + Math.max(0, secs) * 3.5 + 25;
  if (found >= prev - 12 && found <= ahead) return { pos: Math.max(prev, found), cand: null };
  if (cand != null && Math.abs(found - cand) <= 60) return { pos: found, cand: null };
  return { pos: prev, cand: found };
}
