// Read along: speaks the reader's paragraphs with the chosen free voice.
// Built-in voices render a few sentences ahead while the current one plays, so
// there are no gaps; a clip that fails is retried once and then skipped
// instead of stopping the reading.
import { speak, stopSpeaking, canPrepare, prepareClip, playClip, splitLong, speakable, blockText, nativeReader, Reader, voiceSpec, ttsCfg } from './tts.js';
import { pieceWords, wordAt } from './wordlight.js';

// ---- Android: the native engine reads by itself (screen off, app closed) ----------
// The reader only hands over the paragraphs and follows along for highlighting.

/**
 * The word being said, from the native engine (polled while it plays and the reader is on
 * screen): onWord(paragraph, element, word, fraction of the paragraph's text before it).
 */
function followWords(elements, onWord, alive) {
  if (!onWord || !Reader.where) return () => {};
  let cache = { text: null, words: null, at: 0, len: 1 };
  let busy = false;
  const iv = setInterval(async () => {
    if (!alive() || busy || document.hidden) return;
    busy = true;
    try {
      const w = await Reader.where();
      if (!w?.playing || !w.text || !elements[w.para]) return;
      if (cache.text !== w.text || (!cache.timed && w.words)) {
        const para = blockText(elements[w.para]);
        const at = para.indexOf(w.text.slice(0, 40));
        cache = { text: w.text, words: pieceWords(w.text, w.words), timed: !!w.words, at: Math.max(0, at), len: Math.max(1, para.length) };
      }
      const hit = wordAt(cache.words, w.ms, w.dur);
      if (hit) onWord(w.para, elements[w.para], hit.word, Math.min(1, (cache.at + hit.start) / cache.len));
    } catch {
    } finally {
      busy = false;
    }
  }, 140);
  return () => clearInterval(iv);
}

/** Follow the native engine: calls onIndex when the paragraph changes. Returns a controller. */
function follow(elements, { onIndex, onDone, onError, onState, onWord } = {}) {
  let last = -1;
  let alive = true;
  const stopWords = followWords(elements, onWord, () => alive);
  const handle = Reader.addListener('state', (st) => {
    if (!alive) return;
    onState?.(st);
    if (st.active && st.para !== last && elements[st.para]) {
      last = st.para;
      onIndex?.(st.para, elements[st.para]);
    }
    if (st.finished) onDone?.();
    if (st.error && !st.playing && !st.finished) onError?.(new Error(st.error));
  });
  const ctl = {
    native: true,
    get index() {
      return Math.max(0, last);
    },
    pause: () => Reader.pause().catch(() => {}),
    resume: () => Reader.resume().catch(() => {}),
    seek: (i) => Reader.seek({ para: i }).catch(() => {}),
    setRate: (r) => Reader.setRate({ rate: r }).catch(() => {}),
    /** Stop reading. */
    stop() {
      alive = false;
      stopWords();
      handle.then((h) => h.remove());
      return Reader.stop().catch(() => {});
    },
    /** Stop following (leaving the reader) but keep reading. */
    detach() {
      alive = false;
      stopWords();
      handle.then((h) => h.remove());
    },
  };
  return ctl;
}

// A big book's text in one message to the native engine is more than the app's memory (Narrato hit
// the same with a 61,000-paragraph book). Big books go over a window at a time: the paragraphs outside
// it are sent empty (so the numbers still match the page), and the next window follows at its end.
const BIG = 3000;
const WINDOW = 1500;

function nativeReadAloud(elements, from, handlers, meta) {
  // meta.paras / meta.voice: what to say and in which voice, when not the page as shown (a translation).
  const all = meta?.paras || null;
  const textOf = (i) => (all ? all[i] || '' : blockText(elements[i]));
  const total = all ? all.length : elements.length;
  const chapters = [];
  elements.forEach((el, i) => /^H[1-3]$/.test(el.tagName) && chapters.push({ para: i, title: speakable(el.textContent).slice(0, 80) }));
  const big = total > BIG;
  let lo = 0;
  let hi = total;
  const start = (at) => {
    if (big) (lo = at), (hi = Math.min(total, at + WINDOW));
    const paras = big ? Array.from({ length: hi }, (_, i) => (i < lo ? '' : textOf(i))) : Array.from({ length: total }, (_, i) => textOf(i));
    Reader.start({ uid: meta?.uid || '', title: meta?.title || '', paras, from: at, chapters, rate: ttsCfg.get().rate || 1, voice: meta?.voice || voiceSpec() }).catch((e) => handlers.onError?.(e));
  };
  // "finished" comes with every state message until the next window starts: act on it once.
  let next = false;
  const onState = (st) => (!st.finished && (next = false), handlers.onState?.(st));
  const onDone = () => (next ? null : big && hi < total ? ((next = true), start(hi)) : handlers.onDone?.());
  const ctl = follow(elements, { ...handlers, onState, onDone });
  if (big) {
    const seek = ctl.seek;
    ctl.seek = (i) => (i >= lo && i < hi ? seek(i) : start(i));
  }
  start(from);
  return ctl;
}

/**
 * If the native engine is already reading this book (e.g. the reader was left and
 * reopened, or the app was closed), follow it instead of starting over.
 */
export async function attachAloud(uid, elements, handlers) {
  if (!nativeReader) return null;
  const st = await Reader.status().catch(() => null);
  if (!st?.active || st.uid !== uid) return null;
  const ctl = follow(elements, handlers);
  handlers.onState?.(st);
  if (elements[st.para]) handlers.onIndex?.(st.para, elements[st.para]);
  return ctl;
}

export function readAloud(elements, from, { onIndex, onDone, onError, onWord } = {}, meta = {}) {
  if (nativeReader) return nativeReadAloud(elements, from, { onIndex, onDone, onError, onWord }, meta);
  let stopped = false;
  let i = from;

  // Pieces of about a sentence or two, each tagged with its paragraph — split
  // as reading goes (a long book has thousands of paragraphs).
  const pieces = [];
  let nextEl = from;
  const fill = (n) => {
    while (pieces.length <= n && nextEl < elements.length) {
      const k = nextEl++;
      const text = speakable(elements[k].textContent);
      if (text) for (const t of splitLong(text, 320)) pieces.push({ k, t });
    }
    return n < pieces.length;
  };

  (async () => {
    if (canPrepare()) {
      const ready = new Map();
      const prep = (n) => {
        if (!fill(n) || ready.has(n)) return;
        const p = prepareClip(pieces[n].t).catch(() => prepareClip(pieces[n].t));
        p.catch(() => {});
        ready.set(n, p);
      };
      let failures = 0;
      for (let n = 0; fill(n) && !stopped; n++) {
        if (pieces[n].k !== i || n === 0) {
          i = pieces[n].k;
          onIndex?.(i, elements[i]);
        }
        for (let a = 0; a <= 3; a++) prep(n + a); // keep three pieces ready ahead
        try {
          const uri = await ready.get(n);
          if (stopped) break;
          await playClip(uri, pieces[n].t.split(' ').length);
          failures = 0;
        } catch (e) {
          if (stopped || e?.message === 'stopped') return;
          // Skip a piece that won't render or play; give up only if nothing works.
          if (++failures >= 4) return onError?.(e);
        }
        ready.delete(n);
      }
      if (!stopped) onDone?.();
      return;
    }
    // Phone TTS engine: it queues and speaks by itself, paragraph by paragraph.
    while (!stopped && i < elements.length) {
      const el = elements[i];
      onIndex?.(i, el);
      const text = speakable(el.textContent);
      // The phone's voice says where each word starts (iPhone, browsers).
      const said = onWord ? { onWord: (s, n) => !stopped && onWord(i, el, text.slice(s, s + n), s / Math.max(1, text.length)) } : {};
      if (text) {
        try {
          await speak(text, said);
        } catch (e) {
          if (stopped || e?.message === 'stopped') return;
          try {
            await speak(text);
          } catch (e2) {
            if (!stopped) onError?.(e2);
            return;
          }
        }
      }
      if (!stopped) i++;
    }
    if (!stopped) onDone?.();
  })();
  return {
    stop() {
      stopped = true;
      stopSpeaking();
    },
    get index() {
      return i;
    },
  };
}
