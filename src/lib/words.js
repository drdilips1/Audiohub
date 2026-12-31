// Words of a text for read-along matching (owner, 31 Dec, after AudioBooth): Japanese, Chinese, Thai and
// other languages written without spaces are split by the phone's own word segmenter, so a heard line
// can be found in the ebook (split on spaces, a whole sentence was one "word" and nothing matched).

const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
let segmenter;

/** The words of `text`; punctuation stays on the word before it, as it does when split on spaces. */
export function splitWords(text) {
  const s = String(text || '');
  if (!NO_SPACES.test(s)) return s.split(/\s+/).filter(Boolean);
  try {
    segmenter ??= new Intl.Segmenter(undefined, { granularity: 'word' });
    const out = [];
    for (const x of segmenter.segment(s)) {
      const w = x.segment;
      if (!w.trim()) continue;
      if (!x.isWordLike && out.length) out[out.length - 1] += w;
      else out.push(w);
    }
    return out;
  } catch {
    // No segmenter (very old WebView): each of those characters on its own.
    return s.split(/\s+/).flatMap((w) => (NO_SPACES.test(w) ? w.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}][^\p{L}\p{N}]*|[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]+/gu) || [w] : [w]));
  }
}

const TIGHT = '[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Thai}\\p{Script=Lao}\\p{Script=Khmer}\\p{Script=Myanmar}\\u3000-\\u303F\\uFF00-\\uFFEF]';
const GAP = new RegExp(`(?<=${TIGHT}) (?=${TIGHT})`, 'gu');

/** Words back into text: spaces between them, except between characters of those languages. */
export const joinWords = (tokens) => tokens.join(' ').replace(GAP, '');
