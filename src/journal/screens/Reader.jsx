import { pendingFor, clearPending, findQuoteBlock } from '../lib/quoteshare.js';
import { sameWork } from '../lib/works.js';
import { useEffect, useRef, useState } from 'preact/hooks';
import { onDownloadProgress } from '../../lib/http.js';
import { Icon } from '../../components/icons.jsx';
import { gb } from '../sources/index.js';
import { takePreloaded } from '../lib/reader-preload.js';
import { loadSummary } from '../sources/summaries.js';
import { loadStoryShots } from '../sources/storyshots.js';
import { isCloudEbook, loadCloudEbook, savedEbooks, fillImages, cachedBytes } from '../lib/epub.js';
import { koConnected, documentId, koPull, koPush } from '../../lib/kosync.js';
import { ComicReader } from '../components/comic-reader.jsx';
import { progress, settings, summarize, useStore } from '../../lib/store.js';
import { nav, useBackClose } from '../lib/nav.js';
import { readAloud, attachAloud } from '../../lib/readaloud.js';
import { dragSelect } from '../../lib/dragselect.js';
import { trCfg, LANGS, lang, voiceFor, bookTranslation, translateParas } from '../lib/translate.js';
import { paragraphs, estimate, textBlocks, isSkippable, skipFrontMatter, nativeReader, ttsCfg, voiceSpec, speakable, blockText, Reader as ReadAloudNative } from '../../lib/tts.js';
import { VoicesCard } from './settings-extra.jsx';
import { narrate, canNarrate } from '../sources/ttsbooks.js';
import * as player from '../lib/player.js';
import { toast } from '../components/common.jsx';
import { shouldTryOtherCopy } from '../../lib/fallback.js';
import { HighlightCards, AudioNotes, hasAudioNotes } from '../components/book-notes.jsx';
import { highlights, colorOf, forWork, addHighlight, updateHighlight, removeHighlight, markText, unmark, selectionParts, growSelection } from '../../lib/highlights.js';
import { SelectionBar, AiSheet, HighlightSheet } from '../components/reader-select.jsx';
import { FollowAudio, ReaderAudio } from '../components/follow-audio.jsx';
import { aiOn, aiReady, aiHint, askAi } from '../lib/ai.js';
import { pageLayout, pageCount, pageOf, turnTo, swipeDir } from '../../lib/paging.js';
import { recapDue, readSoFar, ebookRecapPrompt } from '../../lib/ebookrecap.js';
import { readSpeed, wordPrefix, chapterAround, timeLeft, nextSpeed, fmtLeft } from '../../lib/readtime.js';
import { nightLightOn, toggleNightLight, hourLabel } from '../../lib/nightlight.js';
import { presetsOf, presetIndex, applyPreset, lookOf, presetLine } from '../../lib/readerpresets.js';
import { StoryGuide } from '../../components/story-guide.jsx';
import { findWord } from '../../lib/wordlight.js';
import { rangeIn } from '../../lib/highlights.js';

// Read aloud lights each word: a CSS highlight (the page itself isn't changed). Phones without it: just the paragraph.
const wordLight = typeof CSS !== 'undefined' && !!CSS.highlights && typeof Highlight !== 'undefined';
function markWord(el, word, frac) {
  if (!wordLight || !el?.isConnected) return;
  const at = findWord(el.textContent || '', word, frac);
  if (!at) return;
  try {
    CSS.highlights.set('aloud-word', new Highlight(rangeIn(el, at[0], at[1])));
  } catch {}
}
const unmarkWord = () => wordLight && CSS.highlights.delete('aloud-word');

// Reading fonts (bundled, so they work offline). Literata is the default serif.
const FONTS = [
  ['serif', 'Literata'],
  ['georgia', 'Classic serif'],
  ['lora', 'Lora'],
  ['sans', 'Sans'],
  ['atkinson', 'Atkinson (easy to read)'],
  ['dyslexic', 'OpenDyslexic'],
];
const LINES = [
  [1.45, 'Tight'],
  [1.72, 'Normal'],
  [1.95, 'Relaxed'],
  [2.25, 'Loose'],
];
const MARGINS = [
  [12, 'Narrow'],
  [24, 'Normal'],
  [44, 'Wide'],
];

const WARMTH = [1, 2, 3, 4];

const THEMES = [
  ['night', 'Night'],
  ['amoled', 'Black'],
  ['sepia', 'Sepia'],
  ['paper', 'Paper'],
  ['custom', 'Custom'],
];
// Your own colours (Custom), and how the text lines up (owner, 31 Dec, after AudioBooth).
const CUSTOM = { fg: '#2b2b2b', bg: '#e9f1e6' };
const ALIGNS = [
  ['justify', 'Justified'],
  ['left', 'Left'],
  ['center', 'Centre'],
];
const alignOf = (st) => st.readerAlign || (st.readerJustify === false ? 'left' : 'justify');
const alignClass = (st) => ({ justify: '', left: ' nojustify', center: ' nojustify align-center' })[alignOf(st)] || '';
const isLight = (hex) => {
  const n = parseInt(String(hex).replace('#', ''), 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 150;
};

/** A reader panel's title with its Close button. */
function PanelHead({ title, onClose }) {
  return (
    <div class="sel-sheet-head">
      <h3>{title}</h3>
      <button class="link-btn" onClick={onClose}>
        Close
      </button>
    </div>
  );
}


/** Comics (CBZ) open in the comic reader; EPUB, PDF and text books in the text reader. */
export function Reader(props) {
  const kept = savedEbooks.get()[props.book?.uid];
  if (/^(CBZ|CBR|PAGES|SERIES)$/.test(props.book?.ebookFormat || '') || /^CB[ZR]$/.test(kept?.format || '')) return <ComicReader {...props} />;
  return <TextReader {...props} />;
}

function TextReader({ book, readAloud: autoAloud, at = null, follow = false, find = '' }) {
  const st = useStore(settings);
  const speed = useStore(readSpeed);
  // Night light: on by hand, or by itself between its hours (checked every minute).
  const [, minute] = useState(0);
  useEffect(() => {
    if (!st.nightLightAuto) return;
    const iv = setInterval(() => minute((n) => n + 1), 60e3);
    return () => clearInterval(iv);
  }, [st.nightLightAuto]);
  const nightLight = nightLightOn(st);
  // Page slider: the place being looked at while dragging, and your place to go back to.
  const [drag, setDrag] = useState(null); // { pct, i }
  const [backTo, setBackTo] = useState(null); // { pos, label }
  const [koPlace, setKoPlace] = useState(null); // KOReader's place in this book: { percentage, device }
  const dragFrom = useRef(null);
  // Tap a paragraph: a small menu on it — the audiobook from here (when it has one), or read aloud.
  const [tapMenu, setTapMenu] = useState(null); // { el, y }
  const [hasAudio, setHasAudio] = useState(false);
  useEffect(() => {
    if (!tapMenu) return;
    const t = setTimeout(() => setTapMenu(null), 6000);
    const el = scroller.current;
    const off = () => setTapMenu(null);
    el?.addEventListener('scroll', off, { passive: true });
    return () => (clearTimeout(t), el?.removeEventListener('scroll', off));
  }, [tapMenu]);
  useBackClose(!!tapMenu, () => setTapMenu(null));
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState(null);
  const [chrome, setChrome] = useState(true);
  const [panel, setPanel] = useState(null); // 'toc' | 'style'
  const [pct, setPct] = useState(0);
  const scroller = useRef();
  // Layout: one long scroll (as before), or pages turned like a book (Text settings → Layout).
  const paged = st.readerLayout === 'pages';
  const pagedRef = useRef(paged);
  pagedRef.current = paged;
  const [pg, setPg] = useState(null); // the column sizes for pages, measured from the screen
  const [pageNo, setPageNo] = useState({ at: 0, of: 1 });
  const swipedAt = useRef(0);
  const [recap, setRecap] = useState(null); // { auto, text, busy } — "Previously, in …"
  const [aloud, setAloud] = useState(null); // { playing, index }
  // Reading stats: time with the book open and in use (any tap, swipe, page turn, scroll or
  // key in the last three minutes), being read aloud, or following its audiobook as it plays —
  // not a book left open on the table.
  const aloudOn = useRef(false);
  aloudOn.current = !!aloud?.playing;
  const lastUse = useRef(Date.now());
  useEffect(() => {
    const used = () => (lastUse.current = Date.now());
    const evs = ['pointerdown', 'touchstart', 'keydown', 'wheel', 'scroll'];
    // On the whole page (captured): page turns by tap zones, buttons and volume keys count too.
    evs.forEach((e) => document.addEventListener(e, used, { passive: true, capture: true }));
    const following = () => {
      const ps = player.getState();
      return ps.playing && ps.book && ps.book.kind !== 'text' && sameWork(ps.book, book);
    };
    const iv = setInterval(() => {
      if (document.hidden) return;
      if (aloudOn.current || Date.now() - lastUse.current < 180e3 || following()) import('../../lib/stats.js').then((m) => m.readTick(book, 10));
    }, 10e3);
    return () => {
      clearInterval(iv);
      evs.forEach((e) => document.removeEventListener(e, used, { capture: true }));
    };
  }, [book.uid, !!doc]);
  const ctl = useRef(null);
  const [aiBusy, setAiBusy] = useState('');
  // Selected words (long-press) → the action bar; sheet = AI answer or a highlight's note.
  const [sel, setSel] = useState(null);
  const [sheet, setSheet] = useState(null);
  // Back closes what's open (answer sheet, panel, selection bar) before leaving the book.
  useBackClose(!!sheet, () => setSheet(null));
  useBackClose(!!panel, () => setPanel(null));
  useBackClose(!!sel && !sheet, () => {
    window.getSelection()?.removeAllRanges();
    setSel(null);
  });
  // PDFs: the original pages (Pages) or the reflowed text (Text). The page view's
  // code loads only when it's first opened.
  const [pages, setPages] = useState(false);
  const [PagesView, setPagesView] = useState(null);
  const showPages = async (on) => {
    if (on && !PagesView) {
      const m = await import('../../components/pdf-pages.jsx');
      setPagesView(() => m.PdfPages);
    }
    setPages(on);
    setPanel(null);
  };
  const savePage = (n, total) =>
    progress.set((all) => ({
      ...all,
      [book.uid]: { ...(all[book.uid] || {}), hidden: false, kind: 'text', pdfPage: n, percent: n / total, finished: n >= total || n / total >= (Number(settings.get().finishAt) || 1), updatedAt: Date.now(), book: summarize(book) },
    }));

  // Readable paragraphs, worked out once per book (long ebooks have thousands).
  const blockCache = useRef(null);
  const blocks = () => {
    const root = scroller.current?.querySelector('.reader-text');
    if (!root) return [];
    if (blockCache.current?.root !== root) blockCache.current = { root, list: textBlocks(root) };
    return blockCache.current.list;
  };
  // What Read aloud goes through: contents / index left out when that setting is on.
  const speakBlocks = () => {
    const list = blocks();
    return skipFrontMatter() ? list.filter((el) => !isSkippable(el)) : list;
  };

  // Highlight + follow the paragraph being read (from either engine).
  const lit = useRef(null);
  const aloudHandlers = () => ({
    onIndex: (i, el) => {
      if (trRef.current) keepAhead(el);
      lit.current?.classList.remove('aloud');
      el.classList.add('aloud');
      lit.current = el;
      reveal(el);
      setAloud((a) => ({ playing: a?.playing ?? true, index: i }));
    },
    // Native engine: pause/play from the notification or lock screen shows here too.
    onState: (st) => st.active && setAloud((a) => ({ playing: st.playing, index: a?.index ?? st.para })),
    onWord: (i, el, word, frac) => markWord(el, word, frac),
    onDone: () => (unmarkWord(), setAloud((a) => a && { ...a, playing: false })),
    onError: (e) => {
      toast('Voice unavailable: ' + (e?.message || e));
      setAloud((a) => a && { ...a, playing: false });
    },
  });

  // ---- the book in another language: translated as you read (and kept) --------------
  const tr = useStore(trCfg);
  const trTo = aiOn() ? tr.books?.[book.uid] || null : null; // translation needs AI
  const trRef = useRef(null); // { to, store } while the book is shown translated
  const originals = useRef(new Map()); // paragraph -> its original HTML
  const trBusy = useRef(new Set());
  const aloudEls = useRef([]);
  const [trWorking, setTrWorking] = useState(false);
  const showTr = (el, text) => {
    if (!originals.current.has(el)) originals.current.set(el, el.innerHTML);
    el.textContent = text;
    el.classList.add('translated');
  };
  const restoreOriginals = () => {
    for (const [el, html] of originals.current) {
      el.innerHTML = html;
      el.classList.remove('translated');
    }
    originals.current.clear();
  };
  /** Translate paragraphs [from, from + n) of the page (those not done yet); returns the new ones. */
  const translateRange = async (from, n) => {
    const t = trRef.current;
    if (!t) return [];
    await t.store.loaded;
    if (trRef.current !== t) return [];
    const list = blocks();
    const need = [];
    for (let i = Math.max(0, from); i < Math.min(list.length, from + n); i++) {
      const done = t.store.get(i);
      if (done) !list[i].classList.contains('translated') && showTr(list[i], done);
      else if (!trBusy.current.has(i) && speakable(list[i].textContent)) need.push(i);
    }
    const added = [];
    while (need.length) {
      // About a page per request: up to 8 paragraphs or 3,000 characters.
      const batch = [];
      let size = 0;
      while (need.length && batch.length < 8 && (size < 3000 || !batch.length)) {
        const i = need.shift();
        batch.push(i);
        size += list[i].textContent.length;
      }
      batch.forEach((i) => trBusy.current.add(i));
      setTrWorking(true);
      try {
        const out = await translateParas(batch.map((i) => list[i].textContent), t.to);
        batch.forEach((i, k) => {
          if (!out[k]) return;
          t.store.set(i, out[k]);
          if (trRef.current === t) {
            showTr(list[i], out[k]);
            added.push(i);
          }
        });
      } catch (e) {
        toast(e.message);
        break;
      } finally {
        batch.forEach((i) => trBusy.current.delete(i));
        setTrWorking(trBusy.current.size > 0);
      }
    }
    return added;
  };
  // On / off / another language: show the translation of what's on screen, or the original.
  useEffect(() => {
    if (!doc) return;
    restoreOriginals();
    trRef.current = trTo ? { to: trTo, store: bookTranslation(book.uid, trTo) } : null;
    if (!trTo) return void requestAnimationFrame(markAll);
    const el = scroller.current;
    let t;
    const onScroll = () => {
      clearTimeout(t);
      t = setTimeout(() => translateRange(Math.max(0, topBlock() - 1), 10), 400);
    };
    translateRange(Math.max(0, topBlock() - 1), 10);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(t);
      el.removeEventListener('scroll', onScroll);
    };
  }, [doc, trTo]);
  // Reading aloud translated: keep about 20 paragraphs ahead translated, and hand the
  // new ones to the voice as they come.
  const keepAhead = (el) => {
    const bi = blocks().indexOf(el);
    if (bi < 0) return;
    translateRange(bi, 20).then((added) => {
      if (!added.length || !ctl.current?.native) return;
      const els = aloudEls.current;
      const paras = added.map((i) => ({ i: els.indexOf(blocks()[i]), t: blockText(blocks()[i]) })).filter((p) => p.i >= 0);
      if (paras.length) ReadAloudNative.addParas({ paras }).catch(() => {});
    });
  };
  const startTranslatedAloud = async (els, from, all) => {
    lit.current?.classList.remove('aloud');
    els[from].classList.add('aloud');
    lit.current = els[from];
    ctl.current?.stop();
    player.pause();
    aloudAll.current = all;
    aloudEls.current = els;
    setAloud({ playing: true, index: from });
    await translateRange(blocks().indexOf(els[from]), 8);
    if (!trRef.current) return;
    const paras = els.map((el) => (el.classList.contains('translated') ? blockText(el) : ''));
    ctl.current = readAloud(els, from, aloudHandlers(), { uid: book.uid, title: book.title, paras, voice: { ...voiceSpec(), engine: 'edge', edgeVoice: voiceFor(trRef.current.to) } });
  };

  // `all`: read from every paragraph, contents / preface included (a tap or chapter there).
  const aloudAll = useRef(false);
  const startAloud = (from, all = false, restart = false) => {
    const els = all ? blocks() : speakBlocks();
    if (!els.length) return;
    // start at the first paragraph visible on screen
    if (from == null) from = Math.max(0, firstVisible(els));
    from = Math.min(Math.max(0, from), els.length - 1);
    if (trRef.current) return startTranslatedAloud(els, from, all);
    // Show the jump straight away (the voice follows within a moment).
    if (els[from]) {
      lit.current?.classList.remove('aloud');
      els[from].classList.add('aloud');
      lit.current = els[from];
    }
    // Native engine already reading this book (same list of paragraphs): just move.
    if (ctl.current?.native && aloudAll.current === all && !restart && !trRef.current) {
      ctl.current.seek(from);
      ctl.current.resume();
      setAloud({ playing: true, index: from });
      return;
    }
    ctl.current?.stop();
    player.pause();
    aloudAll.current = all;
    setAloud({ playing: true, index: from });
    ctl.current = readAloud(els, from, aloudHandlers(), { uid: book.uid, title: book.title });
  };
  const pauseAloud = () => {
    if (ctl.current?.native) ctl.current.pause();
    else ctl.current?.stop();
    setAloud((a) => a && { ...a, playing: false });
  };
  /** Read from this element (a tapped paragraph or a chapter), even in skipped front matter. */
  const readFrom = (el) => {
    const all = blocks();
    const target = all.find((b) => b === el || el.contains(b) || el.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (!target) return;
    const i = speakBlocks().indexOf(target);
    if (i >= 0) startAloud(i);
    else startAloud(all.indexOf(target), true);
  };
  // A different voice picked while reading: carry on in it from the same paragraph.
  const voiceCfg = useStore(ttsCfg);
  const voiceRate = voiceCfg.rate || 1;
  const voice = JSON.stringify(voiceSpec(voiceCfg));
  const lastVoice = useRef(voice);
  useEffect(() => {
    if (voice === lastVoice.current) return;
    lastVoice.current = voice;
    if (aloud?.playing) startAloud(aloud.index, aloudAll.current, true);
  }, [voice]);
  const playAloud = (i) => {
    if (ctl.current?.native) {
      ctl.current.resume();
      setAloud((a) => a && { ...a, playing: true });
    } else startAloud(i, aloudAll.current);
  };
  const closeAloud = () => {
    ctl.current?.stop();
    ctl.current = null;
    scroller.current?.querySelectorAll('.aloud').forEach((x) => x.classList.remove('aloud'));
    unmarkWord();
    setAloud(null);
  };
  // Leaving the reader: the native engine keeps reading (notification controls);
  // the in-page reader stops.
  useEffect(() => () => (ctl.current?.native ? ctl.current.detach() : ctl.current?.stop()), []);
  // EPUB pictures are unpacked as they near the screen (big textbooks are mostly pictures).
  useEffect(() => fillImages(scroller.current?.querySelector('.reader-text'), doc), [doc]);

  const listenAsAudiobook = async () => {
    setAiBusy('book');
    try {
      closeAloud();
      const audio = await narrate(book);
      nav.openOverlay('player');
      player.playBook(audio);
      setPanel(null);
    } catch (e) {
      toast(e.message);
    } finally {
      setAiBusy('');
    }
  };

  const [opening, setOpening] = useState('');
  useEffect(() => {
    let alive = true;
    let opened = false;
    const load = (b) => (b.source === 'sum' ? loadSummary(b) : b.source === 'ss' ? loadStoryShots(b) : isCloudEbook(b) ? loadCloudEbook(b) : gb.loadText(b));
    const first = takePreloaded(book.uid) || load(book);
    first
      .then((d) => {
        opened = true;
        if (!alive) return;
        // Opened, but nothing to read (images only, an empty file): say so — never a blank page.
        const words = String(d?.html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().length;
        if (!d?.bytes && words < 40 && !/<img|<svg/i.test(d?.html || '')) {
          import('../lib/report.js').then((r) => r.logError?.('reader', `“${book.title}” (${book.source || '?'}) opened with no text: ${words} characters`)).catch(() => {});
          throw new Error('This book opened, but there is no text in it to show');
        }
        setDoc(d);
      })
      .catch(async (e) => {
        // Not a book file after all: don't offer it again.
        if (/isn't a readable|not a readable|unsupported|corrupt|fan fiction/i.test(e.message || '')) import('../lib/epub.js').then((m) => m.markBadEbook(book.uid));
        // This copy won't open (gone from your cloud, a link that's dead…): another copy of the
        // same book — one already on the phone, else the best one from your sources — instead of
        // stopping here. Your place stays this book's.
        if (alive && shouldTryOtherCopy(book, e)) {
          setOpening('That copy can’t be opened — finding another copy of this book…');
          try {
            const bt = await import('../lib/booktext.js');
            const near = bt.ebooksOnHand(book).filter((b) => b.uid !== book.uid);
            for (const b of near) {
              const d = await load(b).catch(() => null);
              if (d && alive) return setDoc(d), toast('Opened your other copy of this book');
            }
            for (const hit of (await bt.findEbookInSources(book)).slice(0, 3)) {
              if (!alive) return;
              setOpening(`That copy can’t be opened — opening one from ${hit.source}…`);
              const b = await bt.readyHit(hit, book).catch(() => null);
              const d = b && (await load(b).catch(() => null));
              if (d && alive) return setDoc(d), toast(`Opened a copy from ${hit.source}`);
            }
          } catch {}
        }
        if (alive) setError(e.message);
      });
    // Left while it downloads (owner, 31 Dec: "what is the point of letting users keep staring at the
    // screen"): it carries on and is kept, and says when it's ready — tap to open it.
    return () => {
      alive = false;
      if (!opened && isCloudEbook(book)) first.then(() => toast(`“${book.title}” is ready to read`, 8000, () => nav.push('reader', { book })), () => {});
    };
  }, [book.uid]);

  useEffect(() => {
    if (!doc) return;
    // Already being read aloud (reader reopened / app came back): follow along.
    setTimeout(async () => {
      const attached = await attachAloud(book.uid, speakBlocks(), aloudHandlers());
      if (attached) ctl.current = attached;
      else if (autoAloud) startAloud();
    }, 400);
    // A scanned PDF has no text to reflow: show its pages.
    if (doc.pdf?.scanned) showPages(true);
    // Opening a book puts it on the shelf (Library → Ebooks, Continue on Home) right away.
    if (doc && !progress.get()[book.uid])
      progress.set((all) => ({ ...all, [book.uid]: { kind: 'text', percent: 0, anchor: 0, finished: false, startedAt: Date.now(), updatedAt: Date.now(), book: summarize(book) } }));
  }, [doc]);

  // The first of `list` at the top of the screen. Binary search: blocks are in page
  // order, and measuring every one would lay out the whole book.
  const firstVisible = (list) => {
    if (!scroller.current) return -1; // reader already closed
    if (pagedRef.current) {
      // Pages: the first paragraph that reaches onto the page on screen.
      const left = scroller.current.getBoundingClientRect().left + 10;
      let lo = 0;
      let hi = list.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (list[mid].getBoundingClientRect().right < left) lo = mid + 1;
        else hi = mid;
      }
      return list.length ? lo : -1;
    }
    const top = scroller.current.getBoundingClientRect().top + 60;
    let lo = 0;
    let hi = list.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].getBoundingClientRect().bottom < top) lo = mid + 1;
      else hi = mid;
    }
    return list.length ? lo : -1;
  };
  const topBlock = () => firstVisible(blocks());

  // Pages: where you are, and moving to a page or to a paragraph's page. Scroll: as before.
  const pageW = () => scroller.current?.clientWidth || 1;
  const curPage = () => Math.round((scroller.current?.scrollLeft || 0) / pageW());
  const goPage = (n, smooth = true) => scroller.current?.scrollTo({ left: n * pageW(), behavior: smooth && document.documentElement.dataset.motion !== 'off' ? 'smooth' : 'auto' });
  const reveal = (el, { smooth = true, block = 'center' } = {}) => {
    if (!el || !scroller.current) return;
    if (!pagedRef.current) return el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block });
    const box = scroller.current.getBoundingClientRect();
    goPage(pageOf(el.getBoundingClientRect().left - box.left + scroller.current.scrollLeft, pageW()), smooth);
  };
  // Pages: the column sizes follow the screen (turning the phone, a tablet) and the margins.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !paged) return setPg(null);
    const measure = () => setPg(pageLayout(el.clientWidth, st.readerMargin ?? 24));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [paged, !!doc, st.readerMargin]);
  // After the layout changes (pages on / off, text size, font, spacing, turning the phone):
  // back to the paragraph you were reading.
  useEffect(() => {
    if (!doc || !scroller.current) return;
    const at = progress.get()[book.uid]?.anchor;
    const settle = () => {
      const list = blocks();
      if (at >= 0 && list[at]) reveal(list[at], { smooth: false, block: 'start' });
      if (pagedRef.current && scroller.current) setPageNo({ at: curPage(), of: pageCount(scroller.current.scrollWidth, pageW()) });
    };
    const id = requestAnimationFrame(settle);
    // Again once the book's fonts have loaded (they change how many pages there are).
    const ts = [450, 1500].map((ms) => setTimeout(settle, ms));
    return () => (cancelAnimationFrame(id), ts.forEach(clearTimeout));
  }, [paged, !!doc, pg?.colW, st.readerSize, st.readerLine, st.readerFont]);

  // Restore position once the text is rendered: to the exact paragraph when we
  // know it (long ebooks lay out lazily, so a percentage is only approximate).
  useEffect(() => {
    if (!doc || !scroller.current) return;
    const saved = progress.get()[book.uid];
    const el = scroller.current;
    requestAnimationFrame(() => {
      // A shared quote waiting for this book: open at its paragraph (any edition: found by its words).
      const shared = at == null ? pendingFor(book) : null;
      const sharedAt = shared?.kind === 'text' ? findQuoteBlock(blocks(), shared.quote) : -1;
      if (shared) {
        clearPending();
        toast(sharedAt >= 0 ? 'Opened at the shared quote' : "Couldn't find the shared quote in this edition");
      }
      // From "Search in this book": the paragraph with those words.
      const foundAt = find && sharedAt < 0 ? findQuoteBlock(blocks(), find) : -1;
      if (find && foundAt < 0) toast("Couldn't find that place in this edition");
      const target = sharedAt >= 0 ? blocks()[sharedAt] : foundAt >= 0 ? blocks()[foundAt] : at != null ? blocks()[at] : saved?.anchor >= 0 ? blocks()[saved.anchor] : null;
      if (target && pagedRef.current) reveal(target, { smooth: false });
      else if (target) {
        target.scrollIntoView({ block: 'start' });
        el.scrollTop -= 70;
      } else if (saved?.percent && pagedRef.current) goPage(Math.round(saved.percent * (pageCount(el.scrollWidth, pageW()) - 1)), false);
      else if (saved?.percent) el.scrollTop = saved.percent * (el.scrollHeight - el.clientHeight);
      // Back after a week or more: "Previously, in …" (your own AI key, from what you've read).
      if (aiReady() && recapDue(saved)) setRecap({ auto: true });
    });
  }, [doc]);

  // Show this book's highlights in the text.
  const markAll = () => {
    const root = scroller.current?.querySelector('.reader-text');
    if (!root) return;
    unmark(root);
    const list = blocks();
    const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim();
    for (const h of forWork(book, sameWork))
      for (const p of h.parts) {
        // Its paragraph first; else wherever its words are (another copy or edition).
        const c = colorOf(h);
        if (!h.elsewhere && markText(list[p.a], p.t, h.id, c)) continue;
        const words = norm(p.t);
        const at = words.length > 12 ? list.findIndex((b) => norm(b.textContent).includes(words)) : -1;
        if (at >= 0) markText(list[at], p.t, h.id, c);
        else if (h.elsewhere) markText(list[p.a], p.t, h.id, c);
      }
  };
  useEffect(() => {
    if (!doc) return;
    requestAnimationFrame(markAll);
    // A note edited or a highlight removed in the Notes panel (or synced in): redraw the marks.
    return highlights.subscribe(() => requestAnimationFrame(markAll));
  }, [doc]);

  // Long-press selection → the action bar (after the selection settles).
  useEffect(() => {
    if (!doc) return;
    let t;
    const onSel = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const s = window.getSelection();
        const root = scroller.current?.querySelector('.reader-text');
        if (!s || s.isCollapsed || !s.rangeCount || !root || !root.contains(s.anchorNode)) return setSel(null);
        selAt.current = Date.now();
        const range = s.getRangeAt(0);
        const text = s.toString().trim();
        if (!text) return setSel(null);
        const parts = selectionParts(range, blocks());
        const context = parts.length ? blocks()[parts[0].a]?.textContent || text : text;
        setSel({ text, parts, context, rect: range.getBoundingClientRect(), range: range.cloneRange() });
      }, 250);
    };
    // Press, hold and slide to select (the bar shows once the finger lifts).
    let dragging = false;
    const off = dragSelect(scroller.current, '.reader-text', {
      onStart: () => {
        dragging = true;
        selAt.current = Date.now();
        setSel(null);
      },
      onDone: () => {
        dragging = false;
        selAt.current = Date.now();
        onSel();
      },
    });
    const onSelWhenFree = () => !dragging && onSel();
    document.addEventListener('selectionchange', onSelWhenFree);
    return () => {
      clearTimeout(t);
      off();
      document.removeEventListener('selectionchange', onSelWhenFree);
    };
  }, [doc]);

  const keepHighlight = (parts, note = '', color = settings.get().hlColor || 'yellow') => {
    if (!parts?.length) return;
    const h = addHighlight(book, parts, note, color);
    const list = blocks();
    for (const p of h.parts) markText(list[p.a], p.t, h.id, color);
    window.getSelection()?.removeAllRanges();
    setSel(null);
    toast(note ? 'Highlighted with a note' : 'Highlighted');
  };
  const onSelAction = (kind, color) => {
    const s = sel;
    if (!s) return;
    if (kind === 'highlight') return keepHighlight(s.parts, '', color);
    if (kind === 'listen') {
      const first = s.parts[0];
      const full = first ? blockText(blocks()[first.a]) : '';
      const at = first ? full.indexOf(first.t.trim()) : -1;
      window.dispatchEvent(new CustomEvent('iw-listen-here', { detail: { para: first ? first.a : 0, share: at > 0 && full.length ? at / full.length : 0 } }));
      window.getSelection()?.removeAllRanges();
      return setSel(null);
    }
    window.getSelection()?.removeAllRanges();
    setSel(null);
    setPanel(null);
    setSheet({ type: 'ai', kind, text: s.text, context: s.context, parts: s.parts });
  };

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let t;
    const onScroll = () => {
      const pagedNow = pagedRef.current;
      const p = pagedNow ? (el.scrollWidth > el.clientWidth ? el.scrollLeft / (el.scrollWidth - el.clientWidth) : 0) : el.scrollHeight > el.clientHeight ? el.scrollTop / (el.scrollHeight - el.clientHeight) : 0;
      setPct(p);
      if (pagedNow) setPageNo({ at: curPage(), of: pageCount(el.scrollWidth, pageW()) });
      if (chrome && (pagedNow ? el.scrollLeft : el.scrollTop) > 200) setChrome(false);
      clearTimeout(t);
      t = setTimeout(() => {
        progress.set((all) => ({
          ...all,
          [book.uid]: {
            kind: 'text',
            percent: p,
            anchor: topBlock() >= 0 ? topBlock() : all[book.uid]?.anchor ?? 0,
            finished: p > (Number(settings.get().finishAt) || 0.985),
            startedAt: all[book.uid]?.startedAt || Date.now(),
            finishedAt: p > (Number(settings.get().finishAt) || 0.985) ? all[book.uid]?.finishedAt || Date.now() : undefined,
            updatedAt: Date.now(),
            book: summarize(book),
          },
        }));
      }, 600);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [doc, chrome]);

  // KOReader Sync: on opening, where KOReader is (offered, not jumped to); while reading, your place
  // goes there 20 s after you stop turning pages and when you leave the book.
  useEffect(() => {
    if (!doc || doc.pdf || doc.comic || !koConnected()) return;
    let alive = true;
    let docId = null;
    let sentPct = null;
    let t;
    const push = () => {
      const p = progress.get()[book.uid]?.percent;
      if (!docId || p == null || (sentPct != null && Math.abs(p - sentPct) < 0.005)) return;
      sentPct = p;
      koPush(docId, p).catch(() => (sentPct = null));
    };
    const off = progress.subscribe(() => (clearTimeout(t), (t = setTimeout(push, 20000))));
    const hide = () => document.visibilityState === 'hidden' && push();
    document.addEventListener('visibilitychange', hide);
    setTimeout(async () => {
      docId = await documentId(book.uid, cachedBytes).catch(() => null);
      if (!docId || !alive) return;
      const remote = await koPull(docId);
      const here = progress.get()[book.uid]?.percent || 0;
      sentPct = here;
      if (alive && remote && !remote.mine && Math.abs(remote.percentage - here) > 0.01) setKoPlace(remote);
    }, 1500);
    return () => {
      alive = false;
      clearTimeout(t);
      off();
      document.removeEventListener('visibilitychange', hide);
      push();
    };
  }, [doc]);

  const selAt = useRef(0); // when words were last selected: a tap then isn't a page turn
  const selecting = () => Date.now() - selAt.current < 900 || !(window.getSelection()?.isCollapsed ?? true);
  const lastTap = useRef(null);
  const tapTimer = useRef(null);
  const downAt = useRef(null);
  const doubleAt = useRef(0);
  // "Previously, in …": a recap made only from what you've read (up to the paragraph on screen).
  const runRecap = async () => {
    if (!aiReady()) return toast(aiHint());
    setRecap((r) => ({ ...r, busy: true }));
    try {
      const list = blocks();
      const at = Math.max(0, topBlock());
      const headings = (doc?.headings || [])
        .map((h) => {
          const el = scroller.current?.querySelector('#' + CSS.escape(h.id));
          return { text: h.text, at: el ? list.findIndex((b) => b === el || b.contains(el) || el.contains(b)) : -1 };
        })
        .filter((h) => h.at >= 0);
      const read = readSoFar({ blocks: list.map((b) => b.textContent || ''), upTo: at, headings });
      if (read.text.length < 200) throw new Error('Read a little more first — there isn’t enough to recap yet');
      const text = String(await askAi(ebookRecapPrompt({ title: book.title, author: book.author, ...read }))).trim();
      setRecap((r) => ({ ...r, busy: false, text }));
    } catch (e) {
      toast(e.message);
      setRecap(null);
    }
  };
  useBackClose(!!recap, () => setRecap(null));

  // ---- the book's shape: words before each paragraph, where chapters start ----------
  const shape = useRef(null); // { root, prefix, starts, titles }
  const bookShape = () => {
    const list = blocks();
    const root = blockCache.current?.root;
    if (!list.length || !root) return null;
    if (shape.current?.root === root) return shape.current;
    const heads = [];
    for (const h of doc?.headings || []) {
      // Some EPUBs give every chapter's heading the same id: the one with this text.
      const same = [...root.querySelectorAll(`[id="${CSS.escape(h.id)}"]`)];
      const el = same.find((x) => x.textContent.replace(/\s+/g, ' ').trim() === h.text) || same[0];
      const at = el ? list.findIndex((b) => b === el || b.contains(el) || el.contains(b) || el.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) : -1;
      if (at >= 0 && !heads.some((x) => x.at === at)) heads.push({ at, text: h.text });
    }
    heads.sort((a, b) => a.at - b.at);
    shape.current = { root, prefix: wordPrefix(list.map((b) => b.textContent)), starts: heads.map((h) => h.at), titles: heads };
    return shape.current;
  };
  const chapterTitle = (i) => {
    const sh = bookShape();
    if (!sh?.titles.length) return '';
    const [s] = chapterAround(sh.starts, i, sh.prefix.length - 1);
    return sh.titles.find((h) => h.at === s)?.text || '';
  };
  // Your reading speed: words a minute over each minute of reading by yourself (not read
  // aloud, not following the audiobook, not left alone).
  useEffect(() => {
    if (!doc) return;
    let last = null;
    const iv = setInterval(() => {
      const ps = player.getState();
      const following = ps.playing && ps.book && ps.book.kind !== 'text' && sameWork(ps.book, book);
      const sh = bookShape();
      const at = sh ? topBlock() : -1;
      const now = Date.now();
      if (!sh || at < 0 || document.hidden || aloudOn.current || following || now - lastUse.current > 120e3) return void (last = null);
      if (!last) return void (last = { at, t: now });
      if (now - last.t < 60e3) return;
      const words = sh.prefix[at] - sh.prefix[last.at];
      readSpeed.set((v) => nextSpeed(v, words, (now - last.t) / 1000));
      last = { at, t: now };
    }, 15e3);
    return () => clearInterval(iv);
  }, [doc]);
  /** Minutes left in this chapter / the book: from the narration while its audiobook plays, else your speed. */
  const minutesLeft = () => {
    if (!doc || pages) return null;
    const ps = player.getState();
    if (ps.playing && ps.book && ps.book.kind !== 'text' && sameWork(ps.book, book)) {
      const g = player.globalTime();
      const rate = ps.rate || 1;
      const ch = player.chapters().find((c) => g >= c.start && g < (c.end || Infinity));
      return { chapter: ch?.end ? (ch.end - g) / 60 / rate : null, book: Math.max(0, player.totalDuration() - g) / 60 / rate };
    }
    const sh = bookShape();
    return sh && timeLeft({ at: Math.max(0, topBlock()), prefix: sh.prefix, starts: sh.starts, wpm: speed.wpm });
  };

  // ---- page slider: drag to look, let go to go there, your place kept to go back to ----
  const placeLabel = (p = pct) => (pagedRef.current && pg ? `p. ${pageNo.at + 1} · ${Math.round(p * 100)}%` : `${Math.round(p * 100)}%`);
  /** The paragraph at fraction `p` of the book (where the slider would take you). */
  const blockAtFrac = (p) => {
    const el = scroller.current;
    const list = blocks();
    if (!el || !list.length) return -1;
    const box = el.getBoundingClientRect();
    const paged = pagedRef.current;
    const target = paged ? Math.round(p * (pageCount(el.scrollWidth, pageW()) - 1)) * pageW() + 10 : p * (el.scrollHeight - el.clientHeight) + 60;
    const end = (b) => {
      const r = b.getBoundingClientRect();
      return paged ? r.right - box.left + el.scrollLeft : r.bottom - box.top + el.scrollTop;
    };
    let lo = 0;
    let hi = list.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (end(list[mid]) < target) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const previewAt = (p) => {
    const el = scroller.current;
    if (!el) return;
    if (!dragFrom.current) dragFrom.current = { pos: pagedRef.current ? el.scrollLeft : el.scrollTop, label: placeLabel() };
    setDrag({ pct: p, i: blockAtFrac(p) });
  };
  const goToFrac = (p) => {
    const el = scroller.current;
    const from = dragFrom.current;
    dragFrom.current = null;
    setDrag(null);
    if (!el) return;
    window.dispatchEvent(new Event('iw-reader-jump')); // Follow the audio lets go
    if (pagedRef.current) goPage(Math.round(p * (pageCount(el.scrollWidth, pageW()) - 1)), false);
    else el.scrollTop = p * (el.scrollHeight - el.clientHeight);
    if (from && Math.abs(p - pct) > 0.004) setBackTo(from);
  };
  const goBack = () => {
    const el = scroller.current;
    if (el && backTo) {
      window.dispatchEvent(new Event('iw-reader-jump'));
      if (pagedRef.current) el.scrollTo({ left: backTo.pos });
      else el.scrollTop = backTo.pos;
    }
    setBackTo(null);
  };
  useBackClose(!!backTo, () => setBackTo(null));

  const page = (dir) => {
    const el = scroller.current;
    if (pagedRef.current) return goPage(turnTo(curPage(), dir, pageCount(el.scrollWidth, pageW())));
    el.scrollBy({ top: dir * (el.clientHeight - 60), behavior: 'smooth' });
  };

  // Hands-free (Cinder Pro's auto-scroll / auto page-turn): Scroll moves the text slowly, Pages
  // turns a page every few seconds. Paused while a panel, sheet or selection is open, or for
  // 4 s after you touch the page; stops at the end of the book and when reading aloud starts.
  const [auto, setAuto] = useState(0); // 0 off, 1 slow, 2 medium, 3 fast
  const touchedAt = useRef(0);
  useEffect(() => {
    if (!auto || aloud) return;
    const el = scroller.current;
    if (!el) return;
    const held = () => panel || sheet || sel || Date.now() - touchedAt.current < 4000;
    if (pagedRef.current) {
      const every = [0, 40000, 25000, 15000][auto];
      const t = setInterval(() => {
        if (held()) return;
        const last = pageCount(el.scrollWidth, pageW()) - 1;
        if (curPage() >= last) return setAuto(0);
        page(1);
      }, every);
      return () => clearInterval(t);
    }
    const speed = [0, 14, 26, 44][auto]; // px a second
    let raf = 0;
    let prev = performance.now();
    let carry = 0;
    const step = (now) => {
      const dt = Math.min(100, now - prev);
      prev = now;
      if (!held()) {
        carry += (speed * dt) / 1000;
        const px = Math.floor(carry);
        if (px >= 1) {
          carry -= px;
          el.scrollTop += px;
        }
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) return setAuto(0);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [auto, aloud, paged, panel, sheet, sel]);

  return (
    <div
      class={`reader theme-${st.readerTheme} font-${st.readerFont}${alignClass(st)}${st.readerTheme === 'custom' && isLight(st.readerBg || CUSTOM.bg) ? ' custom-light' : ''}${paged && pg ? ' paged' : ''}${nightLight ? ` nightlight w-${st.nightLightWarmth ?? 2}` : ''}`}
      style={{ '--rs': st.readerSize + 'px', '--rl': st.readerLine || 1.72, '--rm': (st.readerMargin ?? 24) + 'px', ...(st.readerTheme === 'custom' ? { '--r-bg': st.readerBg || CUSTOM.bg, '--r-fg': st.readerFg || CUSTOM.fg, '--r-muted': `color-mix(in srgb, ${st.readerFg || CUSTOM.fg} 60%, ${st.readerBg || CUSTOM.bg})` } : {}), ...(paged && pg ? { '--colw': pg.colW + 'px', '--gap': pg.gap + 'px', '--aw': pg.articleW + 'px' } : {}) }}
    >
      <header class={'reader-bar' + (chrome ? '' : ' hidden')}>
        <button class="icon-btn" onClick={() => nav.back()} aria-label="Back">
          <Icon name="back" />
        </button>
        <div class="reader-title">
          <b>{book.title}</b>
          <span>{book.author}</span>
        </div>
        {doc?.pdf && (
          <button class="pill small pdf-mode" onClick={() => showPages(!pages)} aria-label={pages ? 'Show as text' : 'Show the original pages'}>
            {pages ? 'Text' : 'Pages'}
          </button>
        )}
        <button
          class={'icon-btn' + (aloud ? ' on' : '')}
          onClick={() => (aloud ? setPanel(panel === 'listen' ? null : 'listen') : (setPanel(null), startAloud()))}
          aria-label={aloud ? 'Voice' : 'Read aloud'}
        >
          <Icon name="headphones" />
        </button>
        {nightLight && (
          <button class="icon-btn on" onClick={() => settings.patch(toggleNightLight(st))} aria-label="Turn off the night light">
            <Icon name="moon" />
          </button>
        )}
        <button class="icon-btn" onClick={() => setPanel(panel === 'notes' ? null : 'notes')} aria-label="This book's notes">
          <Icon name="edit" />
        </button>
        <button class="icon-btn" onClick={() => setPanel(panel === 'toc' ? null : 'toc')} aria-label="Contents">
          <Icon name="list" />
        </button>
        <button class="icon-btn" onClick={() => setPanel(panel === 'style' ? null : 'style')} aria-label="Text settings">
          <Icon name="text" />
        </button>
      </header>

      {pages && PagesView && doc?.bytes && (
        <PagesView bytes={doc.bytes} startPage={progress.get()[book.uid]?.pdfPage || 1} onPage={savePage} />
      )}
      <div
        class="reader-scroll"
        style={pages ? { display: 'none' } : null}
        ref={scroller}
        // Double tap on a paragraph: read aloud from there. Detected from the touches
        // themselves: on phones the second tap of a double tap often selects a word
        // instead of producing a click.
        onPointerDown={(e) => (downAt.current = { t: Date.now(), x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const d = downAt.current;
          // Pages: a swipe sideways turns the page (not while selecting words).
          if (pagedRef.current && d && Date.now() - d.t < 800 && !selecting()) {
            const dir = swipeDir(e.clientX - d.x, e.clientY - d.y);
            if (dir) {
              swipedAt.current = Date.now();
              page(dir);
              return;
            }
          }
          if (!d || Date.now() - d.t > 350 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 20) return; // a scroll or a long press
          if (selecting()) return (lastTap.current = null); // moving the selection handles
          const now = Date.now();
          const prev = lastTap.current;
          lastTap.current = { at: now, x: e.clientX, y: e.clientY };
          if (!prev || now - prev.at > 400 || Math.hypot(e.clientX - prev.x, e.clientY - prev.y) > 50) return;
          lastTap.current = null;
          const x = e.clientX / window.innerWidth;
          if (!aloud && (x < 0.22 || x > 0.78)) return; // double tap at the edges: just page turns
          const block = blocks().find((b) => b.contains(e.target));
          if (!block) return;
          clearTimeout(tapTimer.current);
          doubleAt.current = now;
          setTimeout(() => {
            window.getSelection()?.removeAllRanges();
            setSel(null);
          }, 300);
          readFrom(block);
        }}
        onTouchStart={() => (touchedAt.current = Date.now())}
        onClick={(e) => {
          // An internal link: a footnote shows over the page; anything else is jumped to, with
          // "Back to …" to return.
          const link = e.target.closest('a[data-iw-href]');
          if (link) {
            const to = link.getAttribute('data-iw-href');
            const target = [...(scroller.current?.querySelectorAll('[data-iw-id]') || [])].find((x) => x.getAttribute('data-iw-id') === to);
            if (!target) return;
            const box = target.closest('aside, li, p, div, dd, section') || target;
            const text = (box.textContent || target.textContent || '').replace(/\s+/g, ' ').trim();
            if (link.hasAttribute('data-iw-note') && text && text.length < 2500) return setSheet({ type: 'note', text, target: box });
            const el = scroller.current;
            if (el) setBackTo({ pos: pagedRef.current ? el.scrollLeft : el.scrollTop, label: placeLabel() });
            return reveal(target, { block: 'start' });
          }
          if (e.target.closest('a')) return;
          if (Date.now() - doubleAt.current < 500) return; // the second tap of a double tap
          if (Date.now() - swipedAt.current < 400) return; // the end of a swipe
          // Finishing or adjusting a selection (or tapping it away): not a page turn.
          if (sel || selecting()) return;
          const mark = e.target.closest('mark.hl');
          if (mark) {
            const h = forWork(book, sameWork).find((x) => x.id === mark.dataset.id);
            if (h) return setSheet({ type: 'hl', h });
          }
          const x = e.clientX / window.innerWidth;
          const tapped = blocks().find((b) => b.contains(e.target));
          const y = e.clientY;
          // How far into the paragraph the tap was, so "Audiobook from here" starts at that line.
          const share = tapped ? shareAt(tapped, e.clientX, e.clientY) : 0;
          // Scrolling (not Pages): a tap on the text is never a page turn — the start of a line is at
          // the edge (owner, 31 Dec: tapping the start of a paragraph scrolled instead of the menu).
          const edges = pagedRef.current || !tapped;
          const tap = () => {
            if (edges && x < 0.22) page(-1);
            else if (edges && x > 0.78) page(1);
            else {
              setChrome((c) => !c);
              // The paragraph's menu, just under where you tapped (above it near the bottom).
              if (tapped && !tapMenu) setTapMenu({ el: tapped, share, y: Math.max(70, Math.min(window.innerHeight - 180, y + 14)) });
              else setTapMenu(null);
            }
            setPanel(null);
          };
          // Reading aloud: a tap shows / hides the bars, after a moment in case it is
          // the first tap of a double tap (handled above).
          if (!aloud) return tap();
          clearTimeout(tapTimer.current);
          tapTimer.current = setTimeout(tap, 380);
        }}
      >
        {error ? (
          <div class="reader-msg">
            <p>Couldn't open this book: {error}</p>
            {book.link && (
              <a class="btn primary" href={book.link} target="_blank" rel="noopener">
                Open on the web
              </a>
            )}
          </div>
        ) : !doc ? (
          <div class="reader-msg">
            <span class="spinner" />
            <p>{opening || `Opening ${book.title}…`}</p>
            <DownloadBar />
          </div>
        ) : (
          <article class="reader-text" dangerouslySetInnerHTML={{ __html: doc.html }} />
        )}
      </div>

      {/* Also while it opens: the player is one tap away, never stuck on "Opening…". */}
      <ReaderAudio lifted={!!doc && chrome} />
      {drag && drag.i >= 0 && (
        <div class="reader-peek" aria-live="polite">
          {chapterTitle(drag.i) && <b>{chapterTitle(drag.i)}</b>}
          <p>{(blocks()[drag.i]?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 260)}…</p>
          <small>
            {paged && pg ? `Page ${Math.round(drag.pct * (pageNo.of - 1)) + 1} of ${pageNo.of} · ` : ''}
            {Math.round(drag.pct * 100)}% · let go to go there
          </small>
        </div>
      )}
      {koPlace && !backTo && !drag && (
        <div class="reader-back">
          <span>
            <small>KOReader · {koPlace.device}</small>
            <b>{Math.round(koPlace.percentage * 100)}% through</b>
          </span>
          <button
            class="pill small"
            onClick={() => {
              const el = scroller.current;
              if (el) dragFrom.current = { pos: pagedRef.current ? el.scrollLeft : el.scrollTop, label: placeLabel() };
              goToFrac(koPlace.percentage);
              setKoPlace(null);
            }}
          >
            Go there
          </button>
          <button class="icon-btn" onClick={() => setKoPlace(null)} aria-label="Stay here">
            <Icon name="close" size={14} />
          </button>
        </div>
      )}
      {backTo && !drag && (
        <div class="reader-back">
          <span>
            <small>Your place</small>
            <b>{backTo.label}</b>
          </span>
          <button class="pill small" onClick={goBack}>
            Back
          </button>
          <button class="icon-btn" onClick={() => setBackTo(null)} aria-label="Stay here">
            <Icon name="close" size={14} />
          </button>
        </div>
      )}
      <footer class={'reader-foot' + (chrome || drag ? '' : ' hidden')}>
        <input
          type="range"
          class="reader-slider"
          min="0"
          max="1000"
          value={Math.round((drag ? drag.pct : pct) * 1000)}
          style={{ '--p': (drag ? drag.pct : pct) * 100 + '%' }}
          aria-label="Move through the book"
          disabled={!doc || pages}
          onInput={(e) => previewAt(+e.currentTarget.value / 1000)}
          onChange={(e) => goToFrac(+e.currentTarget.value / 1000)}
        />
        <div class="rf-line">
          {(() => {
            const left = minutesLeft();
            if (!left) return <span />;
            return (
              <span>
                {left.chapter != null && (
                  <>
                    <b>{fmtLeft(left.chapter)}</b> left in chapter ·{' '}
                  </>
                )}
                {fmtLeft(left.book)} left in book
              </span>
            );
          })()}
          <span>{paged && pg ? `Page ${pageNo.at + 1} of ${pageNo.of}` : `${Math.round(pct * 100)}%`}</span>
        </div>
      </footer>

      {recap && (
        <div class="reader-panel recap-panel" role="dialog" aria-label="Recap so far">
          <PanelHead title={`Previously, in ${book.title}`} onClose={() => setRecap(null)} />
          {recap.text ? (
            <p class="recap-text">{recap.text}</p>
          ) : (
            <p class="muted">{recap.auto ? 'It’s been a while. A short recap of the story so far?' : 'A short recap of the story up to where you are.'}</p>
          )}
          <p class="muted small">Made only from the part you’ve read — nothing later. Uses your AI key from Settings → AI.</p>
          {!recap.text && (
            <button class="btn primary" disabled={recap.busy} onClick={runRecap}>
              {recap.busy ? <span class="spinner small" /> : <Icon name="sparkle" size={15} />} Recap so far
            </button>
          )}
          <button class="btn secondary" onClick={() => setRecap(null)}>
            {recap.text ? 'Carry on reading' : 'Not now'}
          </button>
        </div>
      )}
      {doc && !error && <FollowAudio book={book} blocks={blocks} scroller={scroller} ready={!!doc} reveal={reveal} paged={paged} startOn={follow} onCopy={setHasAudio} />}
      {tapMenu && !sel && !sheet && (
        <div class="para-menu" style={{ top: tapMenu.y + 'px' }} role="menu">
          {/* From the line you tapped; with no audiobook known yet, one is looked for. */}
          <button
            class="pill small"
            role="menuitem"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('iw-listen-here', { detail: { para: blocks().indexOf(tapMenu.el), share: tapMenu.share || 0 } }));
              setTapMenu(null);
            }}
          >
            <Icon name="headphones" size={14} /> {hasAudio ? 'Audiobook from here' : 'Find the audiobook · play from here'}
          </button>
          <button class="pill small" role="menuitem" onClick={() => (readFrom(tapMenu.el), setTapMenu(null))}>
            <Icon name="play" size={13} /> Read aloud from this paragraph
          </button>
        </div>
      )}
      {sel && !sheet && <SelectionBar sel={sel} audio onAction={onSelAction} onGrow={(kind) => growSelection(kind, blocks(), sel.range) || toast('Nothing more to add')} />}
      {sheet?.type === 'ai' && (
        <AiSheet
          kind={sheet.kind}
          text={sheet.text}
          context={sheet.context}
          book={book}
          onClose={() => setSheet(null)}
          onKeep={(answer) => {
            keepHighlight(sheet.parts, answer);
            setSheet(null);
          }}
        />
      )}
      {auto > 0 && !aloud && (
        <button class="pill small reader-auto-pill" onClick={() => setAuto(0)} aria-label="Stop hands-free reading">
          <Icon name="pause" size={14} /> Hands-free
        </button>
      )}
      {sheet?.type === 'note' && (
        <div class="reader-note-pop" role="dialog" aria-label="Note" onClick={() => setSheet(null)}>
          <div class="reader-note-card" onClick={(e) => e.stopPropagation()}>
            <p>{sheet.text}</p>
            <div class="reader-note-actions">
              <button
                class="link-btn"
                onClick={() => {
                  const el = scroller.current;
                  if (el) setBackTo({ pos: pagedRef.current ? el.scrollLeft : el.scrollTop, label: placeLabel() });
                  reveal(sheet.target, { block: 'start' });
                  setSheet(null);
                }}
              >
                Go to the note
              </button>
              <button class="pill small" onClick={() => setSheet(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {sheet?.type === 'hl' && (
        <HighlightSheet
          h={sheet.h}
          onClose={() => setSheet(null)}
          onSave={(note) => {
            updateHighlight(sheet.h.home || book.uid, sheet.h.id, { note });
            setSheet(null);
            toast(note ? 'Note saved' : 'Saved');
          }}
          onRemove={() => {
            removeHighlight(sheet.h.home || book.uid, sheet.h.id);
            const root = scroller.current?.querySelector('.reader-text');
            if (root) unmark(root, sheet.h.id);
            setSheet(null);
          }}
          onColor={(color) => updateHighlight(sheet.h.home || book.uid, sheet.h.id, { color })}
          onAi={() => setSheet({ type: 'ai', kind: 'explain', text: sheet.h.text, context: sheet.h.text, parts: sheet.h.parts })}
        />
      )}
      {panel === 'listen' && doc && (
        <div class="reader-panel voice-panel">
          <PanelHead title="Voice" onClose={() => setPanel(null)} />
          {canNarrate() && !nativeReader && (
            <button class="listen-opt ai" disabled={!!aiBusy} onClick={listenAsAudiobook}>
              {aiBusy ? <span class="spinner" /> : <Icon name="headphones" size={18} />}
              <div>
                <b>Listen as an audiobook</b>
                <small>
                  Plays in the audiobook player — chapters, speed, sleep timer & lock screen · ~
                  {(() => {
                    const m = estimate(paragraphs(doc.html)).minutes;
                    return m >= 60 ? `${Math.round(m / 60)} h` : `${m} min`;
                  })()}
                </small>
              </div>
            </button>
          )}
          <VoicesCard />
        </div>
      )}
      {aloud && (
        <div class="aloud-bar">
          <button class="icon-btn" onClick={() => startAloud(Math.max(0, aloud.index - 1), aloudAll.current)} aria-label="Previous paragraph">
            <Icon name="prev" size={20} />
          </button>
          <button class="play-btn small" onClick={() => (aloud.playing ? pauseAloud() : playAloud(aloud.index))} aria-label={aloud.playing ? 'Pause' : 'Play'}>
            <Icon name={aloud.playing ? 'pause' : 'play'} size={20} />
          </button>
          <button class="icon-btn" onClick={() => startAloud(aloud.index + 1, aloudAll.current)} aria-label="Next paragraph">
            <Icon name="next" size={20} />
          </button>
          <button
            class="pill small aloud-rate"
            aria-label="Reading speed"
            onClick={() => {
              const SPEEDS = [0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
              const cur = ttsCfg.get().rate || 1;
              const next = SPEEDS[(SPEEDS.findIndex((r) => r >= cur - 0.001) + 1) % SPEEDS.length];
              ttsCfg.patch({ rate: next });
              if (ctl.current?.native) ctl.current.setRate(next); // reading now: faster at once
            }}
          >
            {+voiceRate.toFixed(2)}×
          </button>
          <span class="aloud-label">{nativeReader ? 'Keeps reading with the screen off · double-tap a paragraph to read from there' : 'Double-tap a paragraph to read from there'}</span>
          <button class="icon-btn" onClick={() => setPanel(panel === 'listen' ? null : 'listen')} aria-label="Choose a voice">
            <Icon name="mic" size={18} />
          </button>
          <button class="icon-btn" onClick={closeAloud} aria-label="Stop reading aloud">
            <Icon name="close" size={18} />
          </button>
        </div>
      )}
      {panel === 'toc' && doc && (
        <div class="reader-panel">
          <PanelHead title="Contents" onClose={() => setPanel(null)} />
          <div class="reader-row preset-acts">
            <button class="pill small recap-btn" onClick={() => setPanel('guide')}>
              <Icon name="user" size={14} /> Story guide
            </button>
            <button class="pill small recap-btn" onClick={() => (setPanel(null), setRecap({ auto: false }))}>
              <Icon name="sparkle" size={14} /> Recap the story so far
            </button>
          </div>
          <ol class="toc">
            {doc.headings.length ? (
              doc.headings.map((h) => (
                <li class={'lvl' + h.level}>
                  <button
                    onClick={() => {
                      // Some EPUBs give every chapter's heading the same id: the one with this text.
                      const same = [...scroller.current.querySelectorAll(`[id="${CSS.escape(h.id)}"]`)];
                      const el = same.find((x) => x.textContent.replace(/\s+/g, ' ').trim() === h.text) || same[0];
                      window.dispatchEvent(new Event('iw-reader-jump')); // Follow the audio lets go
                      reveal(el, { block: 'start' });
                      setPanel(null);
                      // Reading aloud: the voice moves to the chapter too (preface etc. included).
                      if (aloud && el) readFrom(el);
                    }}
                  >
                    {h.text}
                  </button>
                </li>
              ))
            ) : (
              <li class="muted">No chapter headings in this edition.</li>
            )}
          </ol>
        </div>
      )}
      {panel === 'guide' && doc && (
        <div class="reader-panel">
          <PanelHead title="Story guide" onClose={() => setPanel(null)} />
          <StoryGuide
            load={() => {
              const at = Math.max(0, topBlock());
              const sh = bookShape();
              return { texts: blocks().slice(0, at + 1).map((b) => b.textContent || ''), starts: (sh?.starts || []).filter((s) => s <= at) };
            }}
            upTo={(() => {
              const sh = bookShape();
              const n = sh ? sh.starts.filter((s) => s <= Math.max(0, topBlock())).length : 0;
              return n ? `Up to ch. ${n}` : `Up to ${Math.round(pct * 100)}%`;
            })()}
            soFar={aiOn() ? () => (setPanel(null), setRecap({ auto: false })) : null}
          />
        </div>
      )}
      {panel === 'notes' && doc && (
        <div class="reader-panel book-notes">
          <PanelHead title="This book's notes" onClose={() => setPanel(null)} />
          <HighlightCards
            book={book}
            onOpen={(h) => {
              const m = scroller.current.querySelector(`mark.hl[data-id="${h.id}"]`) || blocks()[h.parts[0].a];
              window.dispatchEvent(new Event('iw-reader-jump'));
              reveal(m);
              setPanel(null);
            }}
          />
          <AudioNotes book={book} onPlay={() => setPanel(null)} title="From the audiobook" />
          {!forWork(book, sameWork).length && !hasAudioNotes(book) && (
            <p class="muted">Press and hold on a word or drag across a passage, then tap Highlight. Your highlights and notes for this book — and bookmarks from its audiobook — show here.</p>
          )}
          <button class="link-btn" onClick={() => nav.push('notes')}>
            All highlights & notes
          </button>
        </div>
      )}
      {panel === 'style' && (
        <div class="reader-panel">
          <PanelHead title="Text & look" onClose={() => setPanel(null)} />
          <Presets st={st} />
          <div class="reader-row">
            <button class="pill" onClick={() => settings.patch({ readerSize: Math.max(13, st.readerSize - 1) })}>
              A−
            </button>
            <span>{st.readerSize}px</span>
            <button class="pill" onClick={() => settings.patch({ readerSize: Math.min(32, st.readerSize + 1) })}>
              A+
            </button>
          </div>
          <div class="reader-row labeled">
            <span>Hands-free</span>
            {['Off', 'Slow', 'Medium', 'Fast'].map((label, v) => (
              <button
                class={'pill small' + (auto === v ? ' active' : '')}
                onClick={() => {
                  setAuto(v);
                  if (v) setPanel(null), setChrome(false), toast(paged ? 'Turning a page by itself — touch the page to pause' : 'Scrolling by itself — touch the page to pause');
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div class="reader-row labeled">
            <span>Layout</span>
            {[
              ['scroll', 'Scroll'],
              ['pages', 'Pages'],
            ].map(([v, label]) => (
              <button class={'pill small' + ((st.readerLayout || 'scroll') === v ? ' active' : '')} onClick={() => settings.patch({ readerLayout: v })}>
                {label}
              </button>
            ))}
          </div>
          <div class="reader-fonts">
            {FONTS.map(([f, label]) => (
              <button class={`font-opt font-${f}` + (st.readerFont === f ? ' active' : '')} onClick={() => settings.patch({ readerFont: f })}>
                {label}
              </button>
            ))}
          </div>
          <div class="reader-row labeled">
            <span>Line spacing</span>
            {LINES.map(([v, label]) => (
              <button class={'pill small' + (Math.abs((st.readerLine || 1.72) - v) < 0.01 ? ' active' : '')} onClick={() => settings.patch({ readerLine: v })}>
                {label}
              </button>
            ))}
          </div>
          <div class="reader-row labeled">
            <span>Margins</span>
            {MARGINS.map(([v, label]) => (
              <button class={'pill small' + ((st.readerMargin ?? 24) === v ? ' active' : '')} onClick={() => settings.patch({ readerMargin: v })}>
                {label}
              </button>
            ))}
          </div>
          <div class="reader-row labeled">
            <span>Alignment</span>
            {ALIGNS.map(([v, label]) => (
              <button class={'pill small' + (alignOf(st) === v ? ' active' : '')} onClick={() => settings.patch({ readerAlign: v, readerJustify: v === 'justify' })}>
                {label}
              </button>
            ))}
          </div>
          <label class="reader-toggle">
            <input type="checkbox" checked={st.skipFrontMatter !== false} onChange={(e) => settings.patch({ skipFrontMatter: e.currentTarget.checked })} />
            <span>
              <b>Skip contents & index</b>
              <small>When reading aloud or making an audiobook</small>
            </span>
          </label>
          {aiOn() && (<div class="reader-tr">
            <label class="reader-toggle">
              <input
                type="checkbox"
                checked={!!trTo}
                onChange={(e) => trCfg.set((c) => ({ ...c, books: { ...c.books, [book.uid]: e.currentTarget.checked ? c.to : undefined } }))}
              />
              <span>
                <b>Read this book in {lang(tr.to)[1]} {trWorking && <span class="spinner small" />}</b>
                <small>Translated by your AI as you read (and kept), read aloud in a natural {lang(tr.to)[1]} voice</small>
              </span>
            </label>
            <div class="tr-langs one-row">
              {LANGS.map(([code, name, own]) => (
                <button
                  class={'pill small' + (tr.to === code ? ' active' : '')}
                  onClick={() => trCfg.set((c) => ({ ...c, to: code, books: c.books[book.uid] ? { ...c.books, [book.uid]: code } : c.books }))}
                >
                  {own === name ? name : own}
                </button>
              ))}
            </div>
            <div class="reader-row labeled">
              <span>Voice</span>
              <button class={'pill small' + (!tr.male ? ' active' : '')} onClick={() => trCfg.patch({ male: false })}>
                Female
              </button>
              <button class={'pill small' + (tr.male ? ' active' : '')} onClick={() => trCfg.patch({ male: true })}>
                Male
              </button>
            </div>
          </div>)}
          <div class="reader-row themes">
            {THEMES.map(([k, label]) => (
              <button
                class={`theme-swatch t-${k}` + (st.readerTheme === k ? ' active' : '')}
                style={k === 'custom' ? { background: st.readerBg || CUSTOM.bg, color: st.readerFg || CUSTOM.fg } : null}
                onClick={() => settings.patch({ readerTheme: k })}
              >
                {label}
              </button>
            ))}
          </div>
          {st.readerTheme === 'custom' && (
            <div class="reader-row labeled custom-colors">
              <span>Colours</span>
              <label>
                <input type="color" value={st.readerFg || CUSTOM.fg} onInput={(e) => settings.patch({ readerFg: e.currentTarget.value })} /> Text
              </label>
              <label>
                <input type="color" value={st.readerBg || CUSTOM.bg} onInput={(e) => settings.patch({ readerBg: e.currentTarget.value })} /> Page
              </label>
            </div>
          )}
          <div class="nl-card">
            <label class="reader-toggle">
              <input type="checkbox" checked={nightLight} onChange={() => settings.patch(toggleNightLight(st))} />
              <span>
                <b>Night light</b>
                <small>A warm, dimmer page for reading in the dark</small>
              </span>
            </label>
            <label class="reader-toggle">
              <input type="checkbox" checked={!!st.nightLightAuto} onChange={(e) => settings.patch({ nightLightAuto: e.currentTarget.checked, nightLightSkip: 0 })} />
              <span>
                <b>Turn on by itself</b>
                <small>
                  {hourLabel(st.nightLightFrom ?? 22)} – {hourLabel(st.nightLightTo ?? 6)}
                </small>
              </span>
            </label>
            {st.nightLightAuto && (
              <>
                <div class="reader-row labeled">
                  <span>From</span>
                  {[20, 21, 22, 23].map((h) => (
                    <button class={'pill small' + ((st.nightLightFrom ?? 22) === h ? ' active' : '')} onClick={() => settings.patch({ nightLightFrom: h, nightLightSkip: 0 })}>
                      {hourLabel(h)}
                    </button>
                  ))}
                </div>
                <div class="reader-row labeled">
                  <span>Until</span>
                  {[5, 6, 7, 8].map((h) => (
                    <button class={'pill small' + ((st.nightLightTo ?? 6) === h ? ' active' : '')} onClick={() => settings.patch({ nightLightTo: h, nightLightSkip: 0 })}>
                      {hourLabel(h)}
                    </button>
                  ))}
                </div>
              </>
            )}
            <div class="reader-row labeled">
              <span>Warmth</span>
              {WARMTH.map((w) => (
                <button class={`nl-warm w-${w}` + ((st.nightLightWarmth ?? 2) === w ? ' active' : '')} aria-label={`Warmth ${w} of 4`} aria-pressed={(st.nightLightWarmth ?? 2) === w} onClick={() => settings.patch({ nightLightWarmth: w })} />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Reader presets: one tap to switch; save the look now under a name, rename or delete the chosen one. */
function Presets({ st }) {
  const list = presetsOf(st);
  const on = presetIndex(st);
  const save = (next) => settings.patch({ readerPresets: next });
  const ask = (q, v = '') => String(window.prompt(q, v) || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return (
    <div class="presets">
      <div class="preset-row">
        {list.map((p, i) => (
          <button class={'preset-card' + (i === on ? ' active' : '')} onClick={() => settings.patch(applyPreset(p))} aria-pressed={i === on}>
            <span class={`preset-swatch t-${p.nightLight ? 'warm' : p.readerTheme} font-${p.readerFont}`} style={{ fontSize: Math.min(20, p.readerSize - 3) + 'px' }}>
              Aa
            </span>
            <b>{p.name}</b>
            <small>{presetLine(p, FONTS)}</small>
          </button>
        ))}
      </div>
      <div class="reader-row preset-acts">
        <button
          class="pill small"
          onClick={() => {
            const name = ask('Name for this look', on < 0 ? '' : list[on].name);
            if (!name) return;
            const at = list.findIndex((p) => p.name.toLowerCase() === name.toLowerCase());
            save(at >= 0 ? list.map((p, i) => (i === at ? { name, ...lookOf(st) } : p)) : [...list, { name, ...lookOf(st) }].slice(-8));
          }}
        >
          Save as preset
        </button>
        {on >= 0 && (
          <button
            class="pill small"
            onClick={() => {
              const name = ask('New name', list[on].name);
              if (name) save(list.map((p, i) => (i === on ? { ...p, name } : p)));
            }}
          >
            Rename
          </button>
        )}
        {on >= 0 && list.length > 1 && (
          <button class="pill small" onClick={() => confirm(`Delete the preset “${list[on].name}”?`) && save(list.filter((_, i) => i !== on))}>
            Delete
          </button>
        )}
      </div>
    </div>
  );
}

/** How far into a paragraph a tap at (x, y) landed, 0…1 (by characters). */
function shareAt(block, x, y) {
  try {
    const r = document.caretRangeFromPoint?.(x, y);
    if (!r || !block.contains(r.startContainer)) return 0;
    const before = document.createRange();
    before.selectNodeContents(block);
    before.setEnd(r.startContainer, r.startOffset);
    const len = (block.textContent || '').length;
    return len ? Math.min(1, before.toString().length / len) : 0;
  } catch {
    return 0;
  }
}

/** While the ebook downloads: how far it's got (MB, %), so a big file doesn't look stuck. */
function DownloadBar() {
  const [p, setP] = useState(null);
  useEffect(() => onDownloadProgress((x) => setP(x.done ? null : x)), []);
  if (!p) return null;
  const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
  const pct = p.total ? Math.min(99, Math.round((p.got / p.total) * 100)) : 0;
  return (
    <div class="reader-dl">
      {p.total > 0 && (
        <div class="reader-dl-bar">
          <span style={{ width: `${pct}%` }} />
        </div>
      )}
      <small>{p.total ? `Downloading · ${mb(Math.min(p.got, p.total))} of ${mb(p.total)} · ${pct}%` : `Downloading · ${mb(p.got)} so far`}</small>
      <small class="reader-dl-note">You can go back — it keeps downloading and tells you when it’s ready.</small>
    </div>
  );
}
