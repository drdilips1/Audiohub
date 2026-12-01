// Read aloud lights each word. The voice says which word (Microsoft voices give each word's time,
// the iPhone and browser voices say where each word starts); otherwise the word is placed by how
// far the voice is through the piece, words weighted by length and the pauses at commas and stops.

const PAUSE = { ',': 3, ';': 4, ':': 4, '.': 7, '!': 7, '?': 7, '…': 7, '—': 3 };

/** The words of a piece: [{ word, start, end, ms? (when the voice gave times), w (cumulative weight) }]. */
export function pieceWords(text, timed = null) {
  const out = [];
  let total = 0;
  for (const m of String(text || '').matchAll(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*/gu)) {
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 3).trim()[0];
    total += m[0].length + 1 + (PAUSE[after] || 0);
    out.push({ word: m[0], start: m.index, end: m.index + m[0].length, w: total });
  }
  // Voice times by word, in order: each given word matched to the next one in the text.
  if (timed?.length) {
    let k = 0;
    for (const [ms, word] of timed) {
      const want = String(word).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
      if (!want) continue;
      for (let j = k; j < Math.min(out.length, k + 4); j++)
        if (out[j].word.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').startsWith(want.slice(0, 3))) {
          out[j].ms = ms;
          k = j + 1;
          break;
        }
    }
  }
  return out;
}

/** The word at `ms` of `dur` in the piece: by the voice's times when known, else by weight. */
export function wordAt(words, ms, dur) {
  if (!words?.length || !(ms >= 0)) return null;
  const timed = words.filter((w) => w.ms != null);
  if (timed.length >= Math.min(3, words.length)) {
    let hit = null;
    for (const w of timed) {
      if (w.ms <= ms + 60) hit = w;
      else break;
    }
    return hit || words[0];
  }
  if (!(dur > 0)) return null;
  const total = words[words.length - 1].w;
  const target = Math.min(1, ms / dur) * total;
  return words.find((w) => w.w >= target) || words[words.length - 1];
}

/** Where in `text` (an element's text) the spoken `word` is: the match nearest `frac` of the way through. [start, end] or null. */
export function findWord(text, word, frac) {
  const w = String(word || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (!w) return null;
  const hay = text.toLowerCase();
  const needle = w.toLowerCase();
  const target = frac * text.length;
  let best = null;
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) {
    if (/[\p{L}\p{N}]/u.test(hay[i - 1] || '') || /[\p{L}\p{N}]/u.test(hay[i + needle.length] || '')) continue; // inside another word
    if (!best || Math.abs(i - target) < Math.abs(best[0] - target)) best = [i, i + needle.length];
    if (i > target + 200) break;
  }
  return best;
}
