// Search inside a book: its chapter names, the lines heard so far (live text, exact times) and
// the words of its ebook. Pure functions — the sheet (components/book-search.jsx) feeds them.

const keyOf = (w) => String(w || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}']/gu, '');
/** The query as words to match ("Dragon-glass!" → ['dragon', 'glass']). */
export const queryWords = (q) => String(q || '').split(/[\s\-–—_/]+/).map(keyOf).filter(Boolean);

/** A case- and accent-blind pattern for the query in running text (words with anything between). */
function pattern(q) {
  const words = String(q || '').split(/[\s\-–—_/]+/).map((w) => w.replace(/[^\p{L}\p{N}']/gu, '')).filter(Boolean);
  if (!words.length) return null;
  const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(words.map(esc).join("[^\\p{L}\\p{N}']+"), 'iu');
}

/** Split text around the first match: { before, hit, after } (shortened to ~`room` chars a side), or null. */
export function around(text, q, room = 50) {
  const re = pattern(q);
  const t = String(text || '');
  const m = re && re.exec(t.normalize('NFC'));
  if (!m) return null;
  let before = t.slice(0, m.index);
  let after = t.slice(m.index + m[0].length);
  if (before.length > room) before = '…' + before.slice(-room).replace(/^\S*\s/, '');
  if (after.length > room) after = after.slice(0, room).replace(/\s\S*$/, '') + '…';
  return { before, hit: m[0], after };
}

/** Chapters whose name has the query: [{ i, title, start, track, parts }]. */
export function searchChapters(chapters, q) {
  if (queryWords(q).length === 0) return [];
  return (chapters || []).map((c, i) => ({ ...c, i, parts: around(c.title, q, 60) })).filter((c) => c.parts);
}

/** Heard lines ({ track, start, text }) with the query, in book order (up to `max`). */
export function searchLines(lines, q, max = 40) {
  if (queryWords(q).length === 0) return [];
  const out = [];
  for (const l of lines || []) {
    const parts = around(l.text, q);
    if (parts) out.push({ ...l, parts });
    if (out.length >= max) break;
  }
  return out;
}

/**
 * The query in an ebook's words (`tokens`, as booktext.wordIndex gives them): [{ word, share,
 * parts, quote }] — `word` where it starts, `share` how far into the book (0–1), `quote` a run of
 * words to find the paragraph in the reader. The last query word may be the start of a word.
 */
export function searchWords(tokens, q, max = 40) {
  const want = queryWords(q);
  const toks = tokens || [];
  if (!want.length || !toks.length) return [];
  const n = want.length;
  const out = [];
  for (let i = 0; i + n <= toks.length; i++) {
    let ok = true;
    for (let j = 0; j < n && ok; j++) {
      const k = keyOf(toks[i + j]);
      ok = j === n - 1 ? k.startsWith(want[j]) && (k === want[j] || want[j].length >= 3) : k === want[j];
    }
    if (!ok) continue;
    const lo = Math.max(0, i - 9);
    const hi = Math.min(toks.length, i + n + 11);
    out.push({
      word: i,
      share: i / toks.length,
      parts: { before: (lo > 0 ? '…' : '') + toks.slice(lo, i).join(' ') + ' ', hit: toks.slice(i, i + n).join(' '), after: ' ' + toks.slice(i + n, hi).join(' ') + (hi < toks.length ? '…' : '') },
      quote: toks.slice(i, Math.min(toks.length, i + Math.max(n, 8))).join(' '), // the reader looks for its first words
    });
    if (out.length >= max) break;
    i += n - 1;
  }
  return out;
}
