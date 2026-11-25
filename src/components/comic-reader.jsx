// The comic reader: CBZ comics (pictures in a zip) page by page or as one long strip.
// Separate from the text reader and the audiobook player. Your page, direction (left to right
// or right to left for manga), mode and fit are remembered per comic; brightness for all.
// Comics opened here are kept on the phone (Library → Ebooks → Downloaded) and read offline.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { nav, useBackClose } from '../lib/nav.js';
import { loadCloudEbook } from '../lib/epub.js';
import { progress, summarize, persisted, useStore } from '../lib/store.js';
import { turnPage, resumePage, pageList, issueList, nearChapters, chapterBook } from '../lib/comics.js';
import { getJson } from '../lib/http.js';
import { fmtSize } from '../sources/sourceaddons.js';
import { openExternal } from '../sources/summaries.js';
import { Capacitor, registerPlugin } from '@capacitor/core';

const WebPlugin = registerPlugin('InkwellWeb');
// Android: a file its site won't give the app is fetched by the phone's own downloader instead.
const canHandOff = Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('InkwellWeb');
const MIMES = { CBZ: 'application/vnd.comicbook+zip', PDF: 'application/pdf', EPUB: 'application/epub+zip' };

const look = persisted('comicLook', { bright: 1 });

/**
 * The comic reader. When a comic's site won't give the file to the app, it's fetched by the
 * phone's own downloader instead and the reader carries on with that copy (onReplace).
 */
export function ComicReader({ book }) {
  const [current, setCurrent] = useState(book);
  return <ComicView key={current.uid} book={current} onReplace={setCurrent} />;
}

function ComicView({ book, onReplace }) {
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
  const { bright } = useStore(look);
  const strip = useRef();
  const stage = useRef();
  const ctrl = useRef(null);
  useBackClose(panel, () => setPanel(false));

  // Download (with progress and Cancel) or open the copy kept on the phone.
  useEffect(() => {
    let alive = true;
    ctrl.current = new AbortController();
    setError('');
    setGot(null);
    // A chapter read online: its pages come as a list of pictures from the addon's server.
    const load =
      book.ebookFormat === 'PAGES'
        ? getJson(book.ebookUrl, { timeout: 30000 }).then((d) => {
            const pages = pageList(d);
            if (!pages.length) throw new Error(d?.error || 'No pages found for this chapter');
            return { comic: true, pages, urls: [] };
          })
        : loadCloudEbook(book, { signal: ctrl.current.signal, onProgress: (received, total) => alive && setGot({ received, total }) });
    load
      .then((d) => {
        if (!alive) return;
        if (!d?.comic) return setError("This file isn't a comic — open it from the book page instead");
        setDoc(d);
        setPage(resumePage(progress.get()[book.uid], d.pages.length));
      })
      .catch((e) => alive && setError(e.message || "Couldn't open this comic"));
    return () => {
      alive = false;
      ctrl.current?.abort();
    };
  }, [book.uid, attempt]);

  // The site refused the app (HTTP 403 — GetComics' file server, for one) while a downloader
  // gets the file: the phone's downloads fetch it in the background (progress here and in the
  // notifications), then it's added to the app and opened here.
  const [handoff, setHandoff] = useState(''); // '' | 'running' | 'failed'
  const refusedNow = /HTTP (401|403|429)|web page/i.test(error);
  useEffect(() => {
    if (!refusedNow || handoff || !canHandOff || !/^https?:/i.test(book.ebookUrl || '')) return;
    let alive = true;
    setHandoff('running');
    setGot(null);
    (async () => {
      try {
        const name = book.ebookName || `${book.title}.cbz`;
        const fmt = (/\.([a-z0-9]+)$/i.exec(name)?.[1] || 'cbz').toUpperCase();
        const { id } = await WebPlugin.saveToDownloads({ url: book.ebookUrl, name, mime: MIMES[fmt] || 'application/octet-stream' });
        for (;;) {
          await new Promise((r) => setTimeout(r, 800));
          if (!alive) return;
          const st = await WebPlugin.downloadState({ id });
          setGot({ received: Number(st.bytes) || 0, total: Number(st.total) > 0 ? Number(st.total) : 0 });
          if (st.status === 'failed') throw new Error(st.reason >= 400 && st.reason < 600 ? `the site refused it too (HTTP ${st.reason})` : 'the download stopped');
          if (st.status === 'done') break;
        }
        const { importDownload } = await import('../sources/local.js');
        const added = await importDownload(id, name);
        if (alive && added) onReplace({ ...added, title: book.title, comic: true });
      } catch (e) {
        if (!alive) return;
        setHandoff('failed');
        setError(`Couldn't get it with the phone's downloads either: ${e.message || e}`);
      }
    })();
    return () => (alive = false);
  }, [refusedNow]);

  const total = doc?.pages.length || 0;
  // A chapter of a series: the chapters either side, for Next / Previous chapter.
  const [near, setNear] = useState({ next: null, prev: null });
  useEffect(() => {
    if (!book.seriesUrl || book.ebookFormat !== 'PAGES') return;
    let alive = true;
    getJson(book.seriesUrl, { timeout: 30000 })
      .then((d) => alive && setNear(nearChapters(issueList(d, book.seriesUrl), book.ebookUrl)))
      .catch(() => {});
    return () => (alive = false);
  }, [book.uid]);
  const series = { author: book.author, cover: book.cover, issuesUrl: book.seriesUrl, direction: book.direction };
  const goChapter = (c) => c && onReplace(chapterBook(c, series));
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
        percent: total > 1 ? page / (total - 1) : 1,
        finished: page >= total - 1,
        updatedAt: Date.now(),
        book: summarize(book),
      },
    }));
  }, [page, mode, rtl, fit, total]);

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
      if (e.key === 'ArrowRight') setPage((p) => turnPage(p, total, rtl ? 'left' : 'right', rtl));
      if (e.key === 'ArrowLeft') setPage((p) => turnPage(p, total, rtl ? 'right' : 'left', rtl));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, total, rtl]);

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
  const onTap = (e) => {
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
      if (x < 0.33) setPage((p) => turnPage(p, total, 'left', rtl));
      else if (x > 0.67) setPage((p) => turnPage(p, total, 'right', rtl));
      else setChrome((c) => !c);
    }, 300);
  };
  // Swipes turn pages (when not zoomed in).
  const swipe = useRef(null);
  const onDown = (e) => (swipe.current = { x: e.clientX, y: e.clientY, t: Date.now() });
  const onUp = (e) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || zoom > 1 || mode !== 'page') return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5 && Date.now() - s.t < 600) {
      lastTap.current = -1; // not a tap
      setPage((p) => turnPage(p, total, dx < 0 ? 'right' : 'left', rtl));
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
                Its site only gives the file to a downloader, so the phone's downloads are getting it (also in your notifications). It opens here when it's done, and stays in Library → Comics.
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

  const img = (i, extra = {}) => <img src={doc.pages[i]} alt={`Page ${i + 1}`} draggable={false} style={{ filter: bright < 1 ? `brightness(${bright})` : undefined, ...extra }} />;

  return (
    <div class={`comic-reader fit-${fit}${full ? ' full' : ''}`}>
      <header class={'comic-bar' + (chrome ? '' : ' hidden')}>
        <button class="icon-btn" onClick={() => nav.back()} aria-label="Back">
          <Icon name="back" />
        </button>
        <div class="comic-title">
          <b>{book.title}</b>
          <span>
            Page {page + 1} of {total}
          </span>
        </div>
        <button class="icon-btn" onClick={toggleFull} aria-label={full ? 'Leave full screen' : 'Full screen'}>
          <Icon name={full ? 'down' : 'up'} />
        </button>
        <button class={'icon-btn' + (panel ? ' on' : '')} onClick={() => setPanel(!panel)} aria-label="Reading settings">
          <Icon name="settings" />
        </button>
      </header>

      {mode === 'page' ? (
        <div class={'comic-stage' + (zoom > 1 ? ' zoomed' : '')} ref={stage} onClick={onTap} onPointerDown={onDown} onPointerUp={onUp}>
          <div class="comic-page" style={zoom > 1 ? { width: `${zoom * 100}%` } : null}>
            {img(page)}
          </div>
          {/* The pages either side, loaded ahead so turning is instant. */}
          <div class="comic-preload" aria-hidden="true">
            {[page - 1, page + 1]
              .filter((i) => i >= 0 && i < total)
              .map((i) => (
                <img key={i} src={doc.pages[i]} alt="" />
              ))}
          </div>
        </div>
      ) : (
        <div class="comic-strip" ref={strip} onClick={() => setChrome((c) => !c)}>
          {doc.pages.map((_, i) => (
            <div key={i} data-p={i} class="comic-strip-page">
              {img(i)}
            </div>
          ))}
          {near.next && (
            <div class="comic-strip-next">
              <button class="btn primary" onClick={(e) => (e.stopPropagation(), goChapter(near.next))}>
                Next chapter ›
              </button>
            </div>
          )}
        </div>
      )}

      <footer class={'comic-foot' + (chrome ? '' : ' hidden')}>
        {(near.next || near.prev) && (
          // Another chapter of this series (read online): straight on, no going back to the list.
          <div class="comic-chapters">
            <button class="pill small ghost" disabled={!near.prev} onClick={() => goChapter(near.prev)}>
              ‹ Previous chapter
            </button>
            <button class={'pill small' + (page >= total - 1 ? '' : ' ghost')} disabled={!near.next} onClick={() => goChapter(near.next)}>
              Next chapter ›
            </button>
          </div>
        )}
        <div class={'comic-nav' + (rtl ? ' rtl' : '')}>
          <button class="icon-btn" disabled={rtl ? page >= total - 1 : page <= 0} onClick={() => setPage((p) => turnPage(p, total, 'left', rtl))} aria-label={rtl ? 'Next page' : 'Previous page'}>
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
          <button class="icon-btn" disabled={rtl ? page <= 0 : page >= total - 1} onClick={() => setPage((p) => turnPage(p, total, 'right', rtl))} aria-label={rtl ? 'Previous page' : 'Next page'}>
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
          <div class="comic-choice">
            <span>Brightness</span>
            <input type="range" min="0.35" max="1" step="0.05" value={bright} onInput={(e) => look.set({ bright: Number(e.currentTarget.value) })} aria-label="Brightness" />
          </div>
          <p class="muted small">Manga reads right to left. Kept on this phone: Library → Ebooks → Downloaded.</p>
          <button class="btn secondary" onClick={() => setPanel(false)}>
            Done
          </button>
        </div>
      )}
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
