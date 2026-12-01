// Time left in this chapter and in the book, for the reader's bottom line: from your own
// reading speed (words a minute, measured while you read), or from the narration when the
// book's audiobook is playing.
import { persisted } from './store.js';

export const readSpeed = persisted('readSpeed', { wpm: 230, n: 0 });

const count = (t) => (String(t || '').match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu) || []).length;

/** Words before each paragraph: prefix[i] = words in paragraphs 0…i-1 (prefix[n] = all). */
export function wordPrefix(texts) {
  const out = new Array(texts.length + 1);
  out[0] = 0;
  for (let i = 0; i < texts.length; i++) out[i + 1] = out[i] + count(texts[i]);
  return out;
}

/** The chapter around paragraph `at`, from the sorted paragraph indices where chapters start: [start, end). */
export function chapterAround(starts, at, total) {
  let s = 0;
  let e = total;
  for (const c of starts) {
    if (c <= at) s = c;
    else {
      e = c;
      break;
    }
  }
  return [s, e];
}

/** Minutes left: { chapter, book } (chapter null when the book has no chapter headings). */
export function timeLeft({ at, prefix, starts = [], wpm }) {
  const n = prefix.length - 1;
  if (!(n > 0) || !(wpm > 0) || at < 0) return null;
  const here = prefix[Math.min(at, n)];
  const book = (prefix[n] - here) / wpm;
  if (!starts.length) return { chapter: null, book };
  const [, end] = chapterAround(starts, at, n);
  return { chapter: (prefix[end] - here) / wpm, book };
}

/**
 * Your speed, after reading `words` in `secs`: a slow-moving average, ignoring skims and
 * jumps (over 900 wpm) and pauses (under 60 wpm).
 */
export function nextSpeed(prev, words, secs) {
  if (!(secs >= 20) || !(words > 0)) return prev;
  const w = (words / secs) * 60;
  if (w < 60 || w > 900) return prev;
  const n = Math.min(20, (prev?.n || 0) + 1);
  const wpm = prev?.n ? prev.wpm + (w - prev.wpm) / n : w;
  return { wpm: Math.round(wpm), n };
}

/** "under 1 min", "9 min", "2 h 40 min". */
export function fmtLeft(min) {
  if (min == null || !isFinite(min)) return '';
  if (min < 1) return 'under 1 min';
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = Math.round((m - h * 60) / 5) * 5;
  return r ? `${h} h ${r === 60 ? 55 : r} min` : `${h} h`;
}
