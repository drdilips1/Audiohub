// The comic reader: CBZ comics (pictures in a zip) page by page or as one long strip.
// Separate from the text reader and the audiobook player. Your page, direction (left to right
// or right to left for manga), mode and fit are remembered per comic; brightness for all.
// Comics opened here are kept on the phone (Library → Ebooks → Downloaded) and read offline.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../../components/icons.jsx';
import { nav, useBackClose } from '../lib/nav.js';
import { loadCloudEbook, savedEbooks } from '../lib/epub.js';
import { progress, summarize, persisted, useStore } from '../../lib/store.js';
import { turnPage, resumePage, pageList, issueList, seriesBook, chapterIndex, seriesPercent, spreadStart, turnSpread } from '../../lib/comics.js';
import { PageSheet, RecapCard } from './comic-extras.jsx';
import { comicStatus, setComicStatus } from '../../lib/comicstatus.js';
import { aiReady } from '../lib/ai.js';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { comicJson } from '../lib/comicjson.js';
import { keptChapter, keepChapter, forgetChapter, keptChapters, canKeepChapters, seriesList } from '../lib/chapters.js';
import { fmtSize } from '../sources/sourceaddons.js';
import { openExternal } from '../sources/summaries.js';
import { startComicDownload, follow, runningFor, canDownloadInBackground } from '../lib/comicdl.js';

// How comics look and behave, for all comics: brightness, theme, page turn, volume keys, screen lock, spreads.
const look = persisted('comicLook', { bright: 1, theme: 'oled', turn: 'slide', volume: true, orient: 'auto', pages: 'auto' });
const Web = registerPlugin('InkwellWeb');
const onAndroid = Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('InkwellWeb');
// Reader themes: the page's tint (the background is in styles.css).
const THEME_FILTER = { oled: '', paper: 'sepia(.22) saturate(.92) brightness(.98)', sepia: 'sepia(.65) brightness(.97)', gray: 'grayscale(1) contrast(1.05)' };

/**
 * The comic reader. When a comic's site won't give the file to the app, it's fetched by the
 * phone's own downloader instead and the reader carries on with that copy (onReplace).
 */
export function ComicReader({ book, startChapter = '', startPage = null }) {
  const [current, setCurrent] = useState(() => ({ ...asSeries(book, startChapter), page: startPage }));
  return <ComicView key={current.book.uid} book={current.book} startChapter={current.start} startPage={current.page} onReplace={(b) => setCurrent({ book: b, start: '', page: null })} />;
}

// A chapter opened on its own before series were one book: its series, at that chapter.
function asSeries(book, start) {
  if (book.ebookFormat !== 'PAGES' || !book.seriesUrl) return { book, start };
  const title = String(book.title || '').split(' · ')[0];
  return { book: seriesBook({ title, author: book.author, cover: book.cover, issuesUrl: book.seriesUrl, direction: book.direction }), start: book.ebookUrl };
}

// "Solo Leveling · Chapter 13" → "Chapter 13".
const shortTitle = (t) =>
  String(t || '')
    .split(' · ')
    .pop();

function ComicView({ book, startChapter = '', startPage = null, onReplace }) {
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');
  const [got, setGot] = useState(null); // { received, total } while downloading
  const [attempt, setAttempt] = useState(0);
  const saved = progress.get()[book.uid] || {};
  const [page, setPage] = useState(0);
  const [chrome, setChrome] = useState(true);
  const [panel, setPanel] = useState(false);
  // First time: the way the source says it reads (manga right to left, webtoons as one strip).
  const [mode, setMode] = useState(saved.comicMode || (book.direction === 'vertical' ? 'strip' : 'page')); // 'page' | 'strip'
  const [rtl, setRtl] = useState(saved.comicRtl ?? book.direction === 'rtl');
  const [fit, setFit] = useState(saved.comicFit || 'screen'); // 'screen' | 'width'
  const [zoom, setZoom] = useState(1);
  const [full, setFull] = useState(false);
  const lk = useStore(look);
  const bright = lk.bright;
  const status = useStore(comicStatus)[book.uid] || '';
  const lastRead = useRef(saved.updatedAt || 0); // when you were last here (for the recap)
  const strip = useRef();
  const stage = useRef();
  const ctrl = useRef(null);
  useBackClose(panel, () => setPanel(false));

  // A series read as one book: its chapter list (kept on the phone too, for offline), then the
  // chapter you were on — or the one you picked, or chapter 1.
  const isSeries = book.ebookFormat === 'SERIES';
  const [chapters, setChapters] = useState(null);
  const [ch, setCh] = useState(-1);
  // Where the next pages open: 'saved' | 'start' | 'end' | 'p12' (a page: a panel memory).
  const landAt = useRef(startPage != null ? `p${startPage}` : 'saved');
  useEffect(() => {
    if (!isSeries) return;
    let alive = true;
    setError('');
    seriesList(book.ebookUrl)
      .then((d) => {
        if (!alive) return;
        const list = issueList(d, book.ebookUrl).filter((c) => c.pagesUrl);
        if (!list.length) return setError(d?.error || 'No chapters found for this series');
        setChapters(list);
        if (!String(landAt.current).startsWith('p')) landAt.current = startChapter && startChapter !== saved.comicChapter ? 'start' : 'saved';
        setCh(chapterIndex(list, { want: startChapter, saved: saved.comicChapter }));
        // One place on the shelves: chapters opened one by one before are folded into the series.
        progress.set((all) => Object.fromEntries(Object.entries(all).filter(([, x]) => x?.book?.seriesUrl !== book.ebookUrl)));
      })
      .catch((e) => alive && setError(e.message || "Couldn't get this series' chapters"));
    return () => (alive = false);
  }, [book.uid, attempt]);
  const chapter = isSeries && chapters && ch >= 0 ? chapters[ch] : null;

  // A chapter's pages: loaded ahead (the next chapter, near the end of this one), from the phone
  // when it's downloaded, else the addon's server.
  const prefetched = useRef({});
  const pagesOf = async (url) =>
    prefetched.current[url] ||
    (await keptChapter(url)) ||
    comicJson(url, { timeout: 30000 }).then((d) => {
      const pages = pageList(d);
      if (!pages.length) throw new Error(d?.error || 'No pages found for this chapter');
      return { comic: true, pages, urls: [] };
    });

  // A comic file from a source on Android, not on the phone yet: downloaded in the background (below).
  const background =
    canDownloadInBackground() && !book.uid.startsWith('loc:') && !isSeries && /^https?:/i.test(book.ebookUrl || '') && /^CB[ZR]$/.test(book.ebookFormat || '') && !savedEbooks.get()[book.uid];

  // Download (with progress and Cancel) or open the copy kept on the phone.
  useEffect(() => {
    if ((isSeries && !chapter) || background) return;
    let alive = true;
    ctrl.current = new AbortController();
    setError('');
    setGot(null);
    setDoc(null);
    const load = isSeries
      ? pagesOf(chapter.pagesUrl)
      : book.ebookFormat === 'PAGES'
        ? pagesOf(book.ebookUrl)
        : loadCloudEbook(book, { signal: ctrl.current.signal, onProgress: (received, total) => alive && setGot({ received, total: total || book.ebookFile?.size || 0 }) });
    let mine = [];
    load
      .then((d) => {
        if (!alive) return;
        if (!d?.comic) return setError("This file isn't a comic — open it from the book page instead");
        if (isSeries || book.ebookFormat === 'PAGES') mine = d.urls || []; // a downloaded chapter's pictures: freed when it closes
        setDoc(d);
        const n = d.pages.length;
        const where = landAt.current;
        landAt.current = 'saved';
        const mark = progress.get()[book.uid];
        const at = String(where).startsWith('p') ? Math.min(Math.max(Number(String(where).slice(1)) || 0, 0), n - 1) : -1;
        setPage(at >= 0 ? at : where === 'end' ? n - 1 : where === 'start' || (isSeries && mark?.comicChapter !== chapter.pagesUrl) ? 0 : resumePage(mark, n));
      })
      .catch((e) => alive && setError(e.message || "Couldn't open this comic"));
    return () => {
      alive = false;
      ctrl.current?.abort();
      mine.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [book.uid, attempt, chapter?.pagesUrl]);

  // The site refused the app (HTTP 403 — GetComics' file server, for one) while a downloader
  // gets the file: the phone's downloads fetch it in the background (progress here and in the
  // notifications), then it's added to the app and opened here.
  const [handoff, setHandoff] = useState(''); // '' | 'running' | 'failed'
  const refusedNow = /HTTP (401|403|429)|web page/i.test(error);
  // A comic file from a source (Android): the phone's own downloader gets it, so it keeps going when
  // you leave this page; it's added to Library → Comics by itself and opens here if you're still
  // here. Also used when a site refuses the app (GetComics' file server answers 403).
  useEffect(() => {
    if (!(background || refusedNow) || handoff || !canDownloadInBackground() || !/^https?:/i.test(book.ebookUrl || '')) return;
    let alive = true;
    setHandoff('running');
    setGot(null);
    const onChange = (m) => {
      if (!alive) return;
      if (m.status === 'running') setGot({ received: m.bytes, total: m.total });
      else if (m.status === 'done' && m.book) onReplace(m.book);
      else if (m.status === 'failed') {
        setHandoff('failed');
        setError(`Couldn't download it: ${m.error}`);
      }
    };
    let unfollow = () => {};
    const going = runningFor(book.ebookUrl);
    if (going) unfollow = follow(going, onChange);
    else
      startComicDownload({ url: book.ebookUrl, name: book.ebookName || `${book.title}.cbz`, title: book.title, size: book.ebookFile?.size || 0 })
        .then((id) => alive && (unfollow = follow(id, onChange)))
        .catch((e) => alive && (setHandoff('failed'), setError(`Couldn't start the download: ${e.message || e}`)));
    return () => {
      alive = false;
      unfollow();
    };
  }, [refusedNow, background]);

  const total = doc?.pages.length || 0;
  // Chapters of a series: on into the next one, back into the previous (the list is newest first).
  const hasNext = isSeries && ch > 0;
  const hasPrev = isSeries && !!chapters && ch < chapters.length - 1;
  const goNext = () => hasNext && ((landAt.current = 'start'), setCh(ch - 1));
  const goPrev = () => hasPrev && ((landAt.current = 'end'), setCh(ch + 1));
  const pickChapter = (i) => ((landAt.current = 'start'), setCh(i), setSheet(false));
  const [sheet, setSheet] = useState(false);
  useBackClose(sheet, () => setSheet(false));
  // Two pages side by side on a tablet or a phone held sideways (or always / never, in settings).
  const [landscape, setLandscape] = useState(() => window.innerWidth > window.innerHeight * 1.1);
  useEffect(() => {
    const on = () => setLandscape(window.innerWidth > window.innerHeight * 1.1);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const spread = mode === 'page' && total > 2 && (lk.pages === 'double' || (lk.pages !== 'single' && landscape));
  // A page turn past the end of a chapter goes straight into the next one (and back into the last).
  const turnDir = useRef('');
  const flip = (side) => {
    const forward = rtl ? side === 'left' : side === 'right';
    turnDir.current = forward ? 'fwd' : 'back';
    if (spread) {
      const n = turnSpread(page, total, side, rtl);
      if (n >= 0) return setPage(n);
      if (forward && hasNext) return goNext();
      if (!forward && hasPrev) return goPrev();
      return;
    }
    if (forward && page >= total - 1 && hasNext) return goNext();
    if (!forward && page <= 0 && hasPrev) return goPrev();
    setPage((p) => turnPage(p, total, side, rtl));
  };
  const latest = useRef({});
  latest.current = { flip, rtl, mode };

  // Android: the volume buttons turn pages while a comic is open (down: next page).
  useEffect(() => {
    if (!onAndroid) return;
    Web.volumeKeys({ on: !!lk.volume }).catch(() => {});
    const handle = Web.addListener('volumeKey', (e) => {
      const L = latest.current;
      if (L.mode !== 'page') return strip.current?.scrollBy({ top: (e.dir === 'next' ? 1 : -1) * strip.current.clientHeight * 0.85, behavior: 'smooth' });
      L.flip((e.dir === 'next') !== L.rtl ? 'right' : 'left');
    });
    return () => {
      Web.volumeKeys({ on: false }).catch(() => {});
      handle.then?.((h) => h.remove());
    };
  }, [lk.volume]);
  // The screen lock you chose for comics (back to turning freely when you leave).
  useEffect(() => {
    if (!onAndroid) return;
    Web.orientation({ mode: lk.orient || 'auto' }).catch(() => {});
    return () => Web.orientation({ mode: 'auto' }).catch(() => {});
  }, [lk.orient]);

  // Near the end of a chapter the next one is loaded (pages and the first pictures): no wait.
  const [nextReady, setNextReady] = useState(false);
  const nearEnd = !!total && page >= total - 3;
  useEffect(() => {
    setNextReady(false);
    if (!hasNext || !nearEnd) return;
    const c = chapters[ch - 1];
    let alive = true;
    pagesOf(c.pagesUrl)
      .then((d) => {
        prefetched.current[c.pagesUrl] = d;
        d.pages.slice(0, 3).forEach((u) => (new Image().src = u));
        if (alive) setNextReady(true);
      })
      .catch(() => {});
    return () => (alive = false);
  }, [nearEnd, ch, total]);

  // "This page" (ask your AI, save a panel) — long-press a page, or the button at the top.
  const [pageSheet, setPageSheet] = useState(false);
  useBackClose(pageSheet, () => setPageSheet(false));
  // "Previously, in …": back to a series after a week or more (offered, never asked by itself).
  const [recap, setRecap] = useState('');
  useBackClose(!!recap, () => setRecap(''));
  useEffect(() => {
    if (doc && isSeries && lastRead.current && Date.now() - lastRead.current > 7 * 864e5 && aiReady()) setRecap('auto');
    if (doc) lastRead.current = 0; // once per opening
  }, [!!doc]);
  const where = chapter ? `${shortTitle(chapter.title)}, page ${page + 1}` : `page ${page + 1} of ${total}`;
  const upTo = chapter ? shortTitle(chapter.title) : `page ${page + 1}`;
  // Zoomed in: Save panel keeps what's on screen.
  const cropNow = () => {
    const el = stage.current;
    if (!el || zoom <= 1 || mode !== 'page' || spread) return null;
    return { x: el.scrollLeft / el.scrollWidth, y: el.scrollTop / el.scrollHeight, w: el.clientWidth / el.scrollWidth, h: el.clientHeight / el.scrollHeight };
  };
  // Remember the page and this comic's reading settings (also puts it in Continue / Library).
  useEffect(() => {
    if (!total) return;
    progress.set((all) => ({
      ...all,
      [book.uid]: {
        ...(all[book.uid] || {}),
        hidden: false,
        kind: 'text',
        comicPage: page,
        comicMode: mode,
        comicRtl: rtl,
        comicFit: fit,
        ...(chapter ? { comicChapter: chapter.pagesUrl, comicChapterTitle: chapter.title } : {}),
        percent: chapter ? seriesPercent(ch, chapters.length, page, total) : total > 1 ? page / (total - 1) : 1,
        finished: chapter ? ch === 0 && page >= total - 1 : page >= total - 1,
        updatedAt: Date.now(),
        book: summarize(book),
      },
    }));
  }, [page, mode, rtl, fit, total, ch]);

  // Strip mode: start at your page; the page counter follows the scrolling.
  useEffect(() => {
    if (mode !== 'strip' || !strip.current || !total) return;
    const el = strip.current;
    let stopScroll = () => {};
    let alive = true;
    // The pages above yours need their real heights first, or it would land a page early
    // (and creep back each time you reopen). Then the counter follows your scrolling.
    const above = [...el.querySelectorAll('img')].slice(0, page + 1);
    Promise.all(above.map((i) => i.decode?.().catch(() => {}))).then(() => {
      if (!alive) return;
      el.querySelector(`[data-p="${page}"]`)?.scrollIntoView({ block: 'start' });
      // Your page: the first one whose bottom is below the top of the screen.
      let frame = 0;
      const onScroll = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          const top = el.getBoundingClientRect().top + 2;
          const nodes = el.querySelectorAll('[data-p]');
          const at = [...nodes].findIndex((n) => n.getBoundingClientRect().bottom > top);
          if (at >= 0) setPage(at);
        });
      };
      el.addEventListener('scroll', onScroll, { passive: true });
      stopScroll = () => (cancelAnimationFrame(frame), el.removeEventListener('scroll', onScroll));
    });
    return () => {
      alive = false;
      stopScroll();
    };
  }, [mode, total]);

  // A new page starts unzoomed, at its top.
  useEffect(() => {
    setZoom(1);
    if (stage.current) stage.current.scrollTo(0, 0);
  }, [page]);

  // Arrow keys and the volume rocker on keyboards turn pages too.
  useEffect(() => {
    const onKey = (e) => {
      if (mode !== 'page' || !total) return;
      if (e.key === 'ArrowRight') flip('right');
      if (e.key === 'ArrowLeft') flip('left');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, total, rtl, page, ch]);

  // Full screen: the whole phone screen (status bar hidden where the phone allows).
  const toggleFull = async () => {
    const on = !full;
    setFull(on);
    setChrome(!on);
    try {
      if (on) await document.documentElement.requestFullscreen?.();
      else if (document.fullscreenElement) await document.exitFullscreen();
    } catch {}
    try {
      const { StatusBar } = await import('@capacitor/status-bar');
      on ? await StatusBar.hide() : await StatusBar.show();
    } catch {}
  };
  useEffect(() => () => document.fullscreenElement && document.exitFullscreen().catch(() => {}), []);

  // Taps: the outer thirds turn pages (by direction), the middle shows / hides the controls.
  // Double tap zooms in on that spot; zoomed in, you pan by dragging and taps don't turn pages.
  const lastTap = useRef(0);
  // A long-press or a swipe also ends in a click: that one isn't a tap.
  const skipClick = useRef(false);
  const onTap = (e) => {
    if (skipClick.current) {
      skipClick.current = false;
      return;
    }
    const now = Date.now();
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      const next = zoom > 1 ? 1 : 2;
      setZoom(next);
      if (next > 1)
        requestAnimationFrame(() => {
          const el = stage.current;
          if (el) el.scrollTo((e.clientX - rect.left) * 2 - el.clientWidth / 2, (e.clientY - rect.top) * 2 - el.clientHeight / 2);
        });
      return;
    }
    lastTap.current = now;
    setTimeout(() => {
      if (lastTap.current !== now) return; // it was a double tap
      if (zoom > 1 || mode !== 'page') return setChrome((c) => !c);
      if (x < 0.33) flip('left');
      else if (x > 0.67) flip('right');
      else setChrome((c) => !c);
    }, 300);
  };
  // Swipes turn pages (when not zoomed in).
  const swipe = useRef(null);
  const press = useRef(0);
  const onDown = (e) => {
    swipe.current = { x: e.clientX, y: e.clientY, t: Date.now() };
    clearTimeout(press.current);
    // Long-press a page: "This page".
    press.current = setTimeout(() => {
      if (!swipe.current) return;
      lastTap.current = -1;
      skipClick.current = true;
      swipe.current = null;
      setPageSheet(true);
    }, 700);
  };
  // The phone took the touch over (a scroll) or the page moved: not a long-press.
  const cancelPress = () => {
    clearTimeout(press.current);
    swipe.current = null;
  };
  const onMove = (e) => {
    const s = swipe.current;
    if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 12) clearTimeout(press.current);
  };
  const onUp = (e) => {
    clearTimeout(press.current);
    const s = swipe.current;
    swipe.current = null;
    if (!s || zoom > 1 || mode !== 'page') return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5 && Date.now() - s.t < 600) {
      lastTap.current = -1; // not a tap
      skipClick.current = true;
      flip(dx < 0 ? 'right' : 'left');
    }
  };

  if (error || !doc) {
    const refused = refusedNow || handoff === 'failed' || /took too long/i.test(error);
    const pct = got?.total ? got.received / got.total : null;
    const handing = handoff === 'running';
    return (
      <div class="comic-reader">
        <header class="comic-bar">
          <button class="icon-btn" onClick={() => nav.back()} aria-label="Back">
            <Icon name="back" />
          </button>
          <div class="comic-title">
            <b>{book.title}</b>
          </div>
        </header>
        <div class="comic-wait">
          {handing ? (
            <>
              <span class="spinner" />
              <p>{got?.received ? `Downloading the comic… ${fmtSize(got.received)}${got.total ? ` of ${fmtSize(got.total)}` : ''}` : 'Downloading the comic…'}</p>
              {pct != null && (
                <div class="comic-dl">
                  <i style={{ width: `${Math.round(pct * 100)}%` }} />
                </div>
              )}
              <p class="muted small">
                The phone's downloads are getting it (also in your notifications), so it keeps going if you leave. It opens here when it's done, and goes on your Comics shelf in Library either way.
              </p>
            </>
          ) : error ? (
            <>
              <p>{error}</p>
              {/* Some file sites only hand the file to a browser (HTTP 403 here, while their own
                  download button works): download it there, then add it to the app. */}
              {refused && (
                <p class="muted small">
                  The file's site didn't let the app download it. In the browser it downloads as usual — then add it with Library → Add EPUB / PDF / comics (it goes on the Comics shelf).
                </p>
              )}
              {refused && /^https?:/i.test(book.ebookUrl || '') && (
                <button class="btn primary" onClick={() => openExternal(book.ebookUrl)}>
                  Download in the browser
                </button>
              )}
              <button class={refused ? 'btn secondary' : 'btn primary'} onClick={() => setAttempt((a) => a + 1)}>
                Try again
              </button>
            </>
          ) : (
            <>
              <span class="spinner" />
              <p>{got ? `Downloading the comic… ${fmtSize(got.received)}${got.total ? ` of ${fmtSize(got.total)}` : ''}` : 'Opening the comic…'}</p>
              {pct != null && (
                <div class="comic-dl">
                  <i style={{ width: `${Math.round(pct * 100)}%` }} />
                </div>
              )}
              <button class="link-btn" onClick={() => ctrl.current?.abort()}>
                Cancel
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  const filter = [THEME_FILTER[lk.theme], bright < 1 && `brightness(${bright})`].filter(Boolean).join(' ') || undefined;
  const img = (i, extra = {}) => <img src={doc.pages[i]} alt={`Page ${i + 1}`} draggable={false} style={{ filter, ...extra }} />;
  const start = spread ? spreadStart(page) : page;
  const second = spread && start > 0 && start + 1 < total;

  return (
    <div class={`comic-reader fit-${fit} theme-${lk.theme}${full ? ' full' : ''}${rtl ? ' is-rtl' : ''}`}>
      <header class={'comic-bar' + (chrome ? '' : ' hidden')}>
        <button class="icon-btn" onClick={() => nav.back()} aria-label="Back">
          <Icon name="back" />
        </button>
        <div class="comic-title">
          <b>{book.title}</b>
          <span>
            {chapter ? `${shortTitle(chapter.title)} · ` : ''}
            {second ? `Pages ${start + 1}–${start + 2}` : `Page ${start + 1}`} of {total}
          </span>
        </div>
        {isSeries && (
          <button class={'icon-btn' + (sheet ? ' on' : '')} onClick={() => setSheet(!sheet)} aria-label="Chapters">
            <Icon name="list" />
          </button>
        )}
        <button class={'icon-btn' + (pageSheet ? ' on' : '')} onClick={() => setPageSheet(!pageSheet)} aria-label="This page: ask, translate, save">
          <Icon name="sparkle" />
        </button>
        <button class="icon-btn" onClick={toggleFull} aria-label={full ? 'Leave full screen' : 'Full screen'}>
          <Icon name={full ? 'down' : 'up'} />
        </button>
        <button class={'icon-btn' + (panel ? ' on' : '')} onClick={() => setPanel(!panel)} aria-label="Reading settings">
          <Icon name="settings" />
        </button>
      </header>

      {mode === 'page' ? (
        <div
          class={'comic-stage' + (zoom > 1 ? ' zoomed' : '')}
          ref={stage}
          onClick={onTap}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={cancelPress}
          onScroll={cancelPress}
          onContextMenu={(e) => e.preventDefault()}
        >
          {/* Keyed by the page: each turn plays the chosen page-turn animation. */}
          <div key={`${ch}:${start}`} class={`comic-page turn-${lk.turn} ${turnDir.current}`} style={zoom > 1 ? { width: `${zoom * 100}%` } : null}>
            {spread ? (
              <div class="comic-spread">
                {img(start)}
                {second && img(start + 1)}
              </div>
            ) : (
              img(page)
            )}
          </div>
          {/* The pages either side, loaded ahead so turning is instant. */}
          <div class="comic-preload" aria-hidden="true">
            {[start - 1, start + 1, start + 2]
              .filter((i) => i >= 0 && i < total && i !== start)
              .map((i) => (
                <img key={i} src={doc.pages[i]} alt="" />
              ))}
          </div>
        </div>
      ) : (
        <div
          class="comic-strip"
          ref={strip}
          onClick={() => setChrome((c) => !c)}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={cancelPress}
          onPointerCancel={cancelPress}
          onScroll={cancelPress}
          onContextMenu={(e) => e.preventDefault()}
        >
          {doc.pages.map((_, i) => (
            <div key={i} data-p={i} class="comic-strip-page">
              {img(i)}
            </div>
          ))}
          {hasNext && (
            <div class="comic-strip-next">
              <button class="btn primary" onClick={(e) => (e.stopPropagation(), goNext())}>
                Next chapter ›
              </button>
            </div>
          )}
        </div>
      )}

      <footer class={'comic-foot' + (chrome ? '' : ' hidden')}>
        {(hasNext || hasPrev) && (
          // Another chapter of this series: straight on, no going back to the list.
          <div class="comic-chapters">
            <button class="pill small ghost" disabled={!hasPrev} onClick={goPrev}>
              ‹ Previous chapter
            </button>
            <button class={'pill small' + (page >= total - 1 ? '' : ' ghost')} disabled={!hasNext} onClick={goNext}>
              {nextReady && chapters?.[ch - 1] ? `${shortTitle(chapters[ch - 1].title)} ready ›` : 'Next chapter ›'}
            </button>
          </div>
        )}
        <div class={'comic-nav' + (rtl ? ' rtl' : '')}>
          <button class="icon-btn" disabled={rtl ? page >= total - 1 && !hasNext : page <= 0 && !hasPrev} onClick={() => flip('left')} aria-label={rtl ? 'Next page' : 'Previous page'}>
            <Icon name="prev" />
          </button>
          <input
            type="range"
            min="0"
            max={total - 1}
            value={page}
            style={{ direction: rtl ? 'rtl' : 'ltr' }}
            onInput={(e) => {
              const p = Number(e.currentTarget.value);
              setPage(p);
              if (mode === 'strip') strip.current?.querySelector(`[data-p="${p}"]`)?.scrollIntoView({ block: 'start' });
            }}
            aria-label="Go to page"
          />
          <button class="icon-btn" disabled={rtl ? page <= 0 && !hasPrev : page >= total - 1 && !hasNext} onClick={() => flip('right')} aria-label={rtl ? 'Previous page' : 'Next page'}>
            <Icon name="next" />
          </button>
        </div>
        {mode === 'page' && (
          <div class="comic-zoom">
            <button class="pill small ghost" disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z - 0.5))} aria-label="Zoom out">
              −
            </button>
            <span>{Math.round(zoom * 100)}%</span>
            <button class="pill small ghost" disabled={zoom >= 4} onClick={() => setZoom((z) => Math.min(4, z + 0.5))} aria-label="Zoom in">
              +
            </button>
            <span class="muted small">{rtl ? 'Right to left' : 'Left to right'} · double-tap to zoom</span>
          </div>
        )}
      </footer>

      {sheet && chapters && <ChapterSheet chapters={chapters} current={ch} onPick={pickChapter} onClose={() => setSheet(false)} />}
      {pageSheet && (
        <PageSheet
          src={doc.pages[start]}
          book={book}
          where={where}
          chapter={chapter?.pagesUrl || ''}
          chapterTitle={chapter?.title || ''}
          page={start}
          crop={cropNow()}
          onClose={() => setPageSheet(false)}
        />
      )}
      {recap && <RecapCard book={book} upTo={upTo} auto={recap === 'auto'} onClose={() => setRecap('')} />}

      {panel && (
        <div class="comic-sheet" role="dialog" aria-label="Reading settings">
          <h3>Reading settings · this comic</h3>
          <Choice
            label="Direction"
            value={rtl ? 'rtl' : 'ltr'}
            onPick={(v) => setRtl(v === 'rtl')}
            options={[
              ['ltr', 'Left → right'],
              ['rtl', 'Right → left'],
            ]}
          />
          <Choice
            label="Mode"
            value={mode}
            onPick={setMode}
            options={[
              ['page', 'Page by page'],
              ['strip', 'Vertical scroll'],
            ]}
          />
          <Choice
            label="Fit"
            value={fit}
            onPick={setFit}
            options={[
              ['screen', 'Whole page'],
              ['width', 'Fit width'],
            ]}
          />
          <Choice
            label="Theme"
            value={lk.theme}
            onPick={(v) => look.set((l) => ({ ...l, theme: v }))}
            options={[
              ['oled', 'OLED black'],
              ['paper', 'Warm paper'],
              ['sepia', 'Sepia'],
              ['gray', 'Grayscale'],
            ]}
          />
          <Choice
            label="Page turn"
            value={lk.turn}
            onPick={(v) => look.set((l) => ({ ...l, turn: v }))}
            options={[
              ['slide', 'Slide'],
              ['curl', 'Curl'],
              ['fade', 'Fade'],
              ['none', 'None'],
            ]}
          />
          {mode === 'page' && (
            <Choice
              label="Pages"
              value={lk.pages}
              onPick={(v) => look.set((l) => ({ ...l, pages: v }))}
              options={[
                ['single', 'Single'],
                ['double', 'Two pages'],
                ['auto', 'Auto (sideways: two)'],
              ]}
            />
          )}
          {onAndroid && (
            <Choice
              label="Volume buttons"
              value={lk.volume ? 'on' : 'off'}
              onPick={(v) => look.set((l) => ({ ...l, volume: v === 'on' }))}
              options={[
                ['on', 'Turn pages'],
                ['off', 'Change volume'],
              ]}
            />
          )}
          {onAndroid && (
            <Choice
              label="Screen"
              value={lk.orient}
              onPick={(v) => look.set((l) => ({ ...l, orient: v }))}
              options={[
                ['auto', 'Auto-rotate'],
                ['portrait', 'Portrait'],
                ['landscape', 'Landscape'],
              ]}
            />
          )}
          <Choice
            label="On your shelf"
            value={status || 'reading'}
            onPick={(v) => setComicStatus(book.uid, v === 'reading' ? '' : v)}
            options={[
              ['reading', 'Reading'],
              ['hold', 'On hold'],
              ['completed', 'Completed'],
            ]}
          />
          <button class="btn secondary" onClick={() => (setPanel(false), setRecap('asked'))}>
            <Icon name="sparkle" size={15} /> Recap so far
          </button>
          <div class="comic-choice">
            <span>Brightness</span>
            <input type="range" min="0.35" max="1" step="0.05" value={bright} onInput={(e) => look.set((l) => ({ ...l, bright: Number(e.currentTarget.value) }))} aria-label="Brightness" />
          </div>
          <p class="muted small">Manga reads right to left. Long-press a page to ask about it or save it. Theme, page turn and buttons are for all comics.</p>
          <button class="btn secondary" onClick={() => setPanel(false)}>
            Done
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * A series' chapters (newest first): yours marked, tap one to read it. On the phone app each can
 * be downloaded to read offline — or the next five from yours at once.
 */
function ChapterSheet({ chapters, current, onPick, onClose }) {
  const kept = useStore(keptChapters);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const list = useRef();
  useEffect(() => list.current?.querySelector('.on')?.scrollIntoView({ block: 'center' }), []);
  const keep = async (items) => {
    for (const c of items) {
      if (keptChapters.get()[c.pagesUrl]) continue;
      setBusy(c.pagesUrl);
      try {
        await keepChapter(c.pagesUrl, c.title, (done, total) => setNote(`${shortTitle(c.title)}: page ${done} of ${total}`));
      } catch (e) {
        setNote(`${shortTitle(c.title)}: ${e.message}`);
        setBusy('');
        return;
      }
    }
    setBusy('');
    setNote(items.length > 1 ? 'Downloaded — they open without internet' : '');
  };
  const nextFive = chapters.slice(Math.max(0, current - 4), current + 1).reverse();
  const offline = canKeepChapters();
  return (
    <div class="comic-sheet comic-chapter-sheet" role="dialog" aria-label="Chapters">
      <h3>Chapters</h3>
      {offline && (
        <button class="btn secondary" disabled={!!busy} onClick={() => keep(nextFive)}>
          {busy ? <span class="spinner" /> : <Icon name="download" size={16} />} Download the next 5 to read offline
        </button>
      )}
      {note && <p class="muted small">{note}</p>}
      <ul class="comic-chapter-list" ref={list}>
        {chapters.map((c, i) => (
          <li key={c.pagesUrl} class={i === current ? 'on' : ''}>
            <button class="comic-chapter-name" onClick={() => onPick(i)}>
              {shortTitle(c.title)}
              {kept[c.pagesUrl] && <small> · on this phone</small>}
            </button>
            {offline &&
              (kept[c.pagesUrl] ? (
                <button class="icon-btn" onClick={() => forgetChapter(c.pagesUrl)} aria-label={`Remove ${shortTitle(c.title)} from this phone`}>
                  <Icon name="check" size={16} />
                </button>
              ) : (
                <button class="icon-btn" disabled={!!busy} onClick={() => keep([c])} aria-label={`Download ${shortTitle(c.title)}`}>
                  {busy === c.pagesUrl ? <span class="spinner small" /> : <Icon name="download" size={16} />}
                </button>
              ))}
          </li>
        ))}
      </ul>
      <button class="btn secondary" onClick={onClose}>
        Done
      </button>
    </div>
  );
}

function Choice({ label, value, options, onPick }) {
  return (
    <div class="comic-choice">
      <span>{label}</span>
      <div class="seg">
        {options.map(([v, text]) => (
          <button key={v} class={v === value ? 'on' : ''} onClick={() => onPick(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
