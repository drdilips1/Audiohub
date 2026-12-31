import { neutral } from '../../lib/edition.js';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { memo } from 'preact/compat';
import { Component } from 'preact';
import { hashHue, fmtDuration, cardCover, hiResCover } from '../../lib/format.js';
import { SOURCES, sourceOf } from '../sources/index.js';
import { Icon } from '../../components/icons.jsx';
import { nav } from '../lib/nav.js';
import { progress as progressStore, useStoreKey, persisted, useStore, settings } from '../../lib/store.js';
import { useImage, useSharp, coverFrame, frameStyle, frameTall } from '../../lib/image.js';
import { longPress } from './book-actions.jsx';
import { useSquareCover, fixFor, coverFailed, coverLoaded, markTyped } from '../lib/meta.js';
import { activePalette, isInk } from '../../lib/theme.js';
import { useMeta } from '../lib/meta.js';
import { useTileRating, lowRated } from '../lib/ratings.js';
import { useLocalCover } from '../sources/local.js';
import { markNotInterested, notInterested, alreadyRead, isHiddenRec } from '../lib/taste.js';
import { aiOff } from '../lib/ai.js';
import { Frame, CuratorShelf } from './journal-gallery.jsx';
import { isComicBook } from '../../lib/comics.js';
import { Stars, StarsTap } from './stars.jsx';
import { LaurelTag } from './honours.jsx';
import { flyOpen, coverIn } from '../lib/fly.js';

const FREE_SOURCES = new Set(['lv', 'ia', 'gba']);

export function Cover({ book, class: cls = '', eager, natural = false, hq = false }) {
  // A tall print cover: the square audiobook cover (Apple Books / Audible) instead, once found.
  const [tall, setTall] = useState(false);
  // A cover you chose (your own picture, or one picked in "Find cover") is never swapped.
  const chosen = /^data:/.test(book?.cover || '') || !!(book?.uid && fixFor(book.uid)?.cover && fixFor(book.uid).cover === book.cover);
  // Free library books (LibriVox, Internet Archive, Gutenberg audio) come with plain volunteer
  // covers: the audiobook cover from Apple Books / Audible when one is found, tall or not.
  const free = FREE_SOURCES.has(book?.source);
  const square = useSquareCover(book?.kind === 'text' || book?.comic || chosen ? null : book, tall || free);
  // `hq`: the big book-page cover (owner, 31 Dec: soft, pixelated) — the sharp picture swapped in when loaded.
  const { src, failed: proxyFailed } = useImage(square || cardCover(book?.cover || ''));
  // The big cover shows the normal picture at once, then the sharp one once it has loaded.
  const sharp = useSharp(hq && src ? (!chosen && book?.coverHi) || hiResCover(square || cardCover(book?.cover || '')) : '');
  const shown = sharp || src;
  // A tall (or wide) cover is shown whole — not cropped to the square — on a blur of itself.
  const [ratio, setRatio] = useState(0);
  const [failed, setFailed] = useState(!book?.cover);
  useEffect(() => setFailed(!book?.cover || proxyFailed), [book?.cover, proxyFailed]);
  // Showing the typed title instead of a picture: noted, so "missing covers" finds a real one.
  useEffect(() => {
    if (book?.uid && book.source !== 'pod') markTyped(book.uid, !!failed);
  }, [failed, book?.uid]);
  const hue = hashHue(book?.title || '');
  const [frame, setFrame] = useState(null);
  // A different book (or picture) here: start over (tall/whole, the trimmed frame).
  const imgRef = useRef(null);
  useEffect(() => {
    setTall(false);
    // A cover already loaded (cached: just seen in a list) has reported its shape before this ran — read it again.
    const im = imgRef.current;
    setRatio(im?.complete && im.naturalWidth > 10 ? im.naturalWidth / im.naturalHeight : 0);
  }, [book?.uid]);
  useEffect(() => {
    setFrame(null);
    if (!src) return;
    let alive = true;
    coverFrame(src).then((f) => alive && setFrame(f));
    return () => (alive = false);
  }, [src]);
  // A picture that is itself tall or wide (a comic's or print book's cover) is shown whole. The frame
  // (the trimmed real cover inside a picture) is measured in parts of the picture, so it only tells
  // tall from square for square pictures — a full tall cover measured 1 × 1 and was cropped.
  const shaped = ratio > 0 && (ratio < 0.88 || ratio > 1.14);
  const whole = shaped || (frame ? frameTall(frame) : false);
  useEffect(() => {
    if (whole && !square) setTall(true);
  }, [whole, square]);
  // The player: a tall cover shown whole, in its own shape (not squeezed into a square on a blur
  // of itself — r/Audiohubapp, 7 Dec).
  const own = natural && shaped && ratio < 0.88;
  return (
    <div class={'cover ' + cls + (own ? ' natural' : whole ? ' whole' : '')} style={{ '--h': hue, ...(own ? { '--ar': ratio.toFixed(3) } : {}), ...(whole && !own && shown ? { '--cover-img': `url("${shown}")` } : {}) }}>
      <div class="cover-fallback">
        {/* Clothbound edition (owner, 29 Dec, sample 1b-B): a gold frame and an ornament; colour from the title. */}
        <span class="cover-orn" aria-hidden="true">{'❦✦❧✧'[hue % 4]}</span>
        <span class="cover-title">{String(book?.title || '').replace(/^[\s\-–—_.,:;]+/, '')}</span>
        <span class="cover-author">{book?.author}</span>
      </div>
      {!failed && src && (
        <img
          ref={imgRef}
          src={shown}
          alt=""
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          style={shaped ? undefined : frameStyle(frame)}
          onError={() => (setFailed(true), !square && coverFailed(book?.cover))}
          onLoad={(e) => {
            // Open Library returns a 1x1 gif for missing covers.
            const im = e.currentTarget;
            if (im.naturalWidth < 10) return setFailed(true), !square && coverFailed(book?.cover);
            if (!square) coverLoaded(book?.cover);
            setRatio(im.naturalWidth / im.naturalHeight);
            im.classList.add('loaded');
          }}
        />
      )}
    </div>
  );
}

/** A book's cover with whatever was found for it (its phone file's cover, a looked-up one). */
export function BookCover({ book, class: cls = '' }) {
  const localCover = useLocalCover(book);
  const b = localCover ? { ...book, cover: localCover } : book;
  return <Cover book={withMeta(b, useMeta(b))} class={cls} />;
}

// Paper & Ink: where a book lives, in plain words, instead of each provider's name and colour.
const PLAIN = { abs: 'Server', tb: 'Cloud', rd: 'Cloud', loc: 'Local' };

export function SourceBadge({ uid, book }) {
  const key = sourceOf(uid || '');
  const plain = isInk(activePalette(useStore(settings))) && PLAIN[key];
  if (plain) return <span class="badge">{plain}</span>;
  // Books from places without a source entry (e.g. direct ebook links) get a plain badge.
  const s = SOURCES[key] || { short: book?.addon || (key === 'pod' || book?.source === 'pod' ? 'Podcast' : isComicBook(book) ? 'Comic' : book?.kind === 'text' ? 'Ebook' : 'Book'), hue: 210 };
  const label = key === 'addon' ? book?.addonName || s.short : book?.via === 'lv' ? 'LibriVox' : s.short;
  return (
    <span class="badge" style={{ '--h': key === 'ia' && book?.via === 'lv' ? SOURCES.lv.hue : s.hue }}>
      {label}
    </span>
  );
}

// Debrid/addon items borrow cover + tidy title/author from metadata providers.
export function withMeta(book, meta) {
  if (!meta) return book;
  if (meta.fixed) return { ...book, cover: meta.cover || book.cover || '', title: meta.title || book.title, author: meta.author || book.author || '' };
  const cloudItem = book.source === 'tb' || book.source === 'rd' || book.source === 'loc';
  return {
    ...book,
    cover: book.cover || meta.cover || '',
    title: cloudItem && meta.title ? meta.title : book.title,
    author: (cloudItem && meta.author) || book.author || meta.author || '',
    rating: book.rating || meta.rating || 0,
    ratings: book.rating ? book.ratings : meta.ratings || 0,
  };
}


/**
 * Keeps one broken piece (a book with odd data, a screen that fails) from taking
 * the whole app down: shows `fallback(error, retry)` instead.
 */
export class Guard extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  componentDidCatch(error) {
    console.error(error);
    this.setState({ error });
  }
  render({ children, fallback }, { error }) {
    if (!error) return children;
    return fallback ? fallback(error, () => this.setState({ error: null })) : null;
  }
}

// Ebooks read in the app from TorBox / Real-Debrid / a direct link open straight in the reader.

const str = (v) => (v == null ? '' : typeof v === 'string' ? v : Array.isArray(v) ? v.filter((x) => typeof x === 'string').join(', ') : typeof v === 'object' ? String(v.name || v.title || '') : String(v));

/** A book card that can't break its grid: bad data shows a plain placeholder. */
function SafeCard({ book, wide, rec, direct, minStars }) {
  return (
    <Guard
      fallback={() => (
        <div class="book-card broken">
          <div class="book-card-cover" data-fly={book.uid}>
            <div class="cover" />
          </div>
          <div class="book-card-title">{str(book?.title) || 'Untitled'}</div>
        </div>
      )}
    >
      <BookCard book={book} wide={wide} rec={rec} direct={direct} minStars={minStars} />
    </Guard>
  );
}

/** Small lines under the author: file format · length (e.g. "M4B · 11h 10m"), then the narrator. */

// Memoized, and it listens to its own book's progress only: saving the position of
// the book that's playing (every few seconds) no longer re-renders every card.
/** Library's tap (owner, 28 Dec): an ebook or comic opens in the reader, anything else plays. Details: long-press. */
export function openDirect(book) {
  // A catalogue entry (no file of yours yet — e.g. on the Found shelf): its page, where copies are found.
  if (book.kind === 'discover' || /^(au|gr|hc|ol|ab|sp)$/.test(book.source || '')) return nav.push('book', { book });
  if (book.kind === 'text' || book.comic) return nav.push('reader', { book });
  nav.openOverlay('player');
  Promise.all([import('../lib/player.js'), import('../sources/index.js')])
    .then(([pl, src]) => pl.openAndPlay(book, src.getDetails))
    .catch((e) => toast(e.message));
}

export const BookCard = memo(function BookCard({ book: raw, wide, rec = false, direct = false, minStars = 0 }) {
  const localCover = useLocalCover(raw);
  const meta = useMeta(localCover ? { ...raw, cover: localCover } : raw);
  const merged = withMeta(localCover ? { ...raw, cover: localCover } : raw, meta);
  // Data from many sources: make sure what we print is plain text / numbers.
  const book = { ...merged, title: str(merged.title), author: str(merged.author), rating: Number(merged.rating) || 0, ratings: Number(merged.ratings) || 0 };
  const prog = useStoreKey(progressStore, book.uid);
  // Same careful lookup everywhere (your Audible store, else Goodreads), not whatever rating a listing carried.
  const looked = useTileRating(book);
  // A book from Audible's own lists carries Audible's stars: shown when Goodreads has none.
  const rt =
    looked ||
    (book.source === 'au' && book.rating > 0
      ? { rating: book.rating, count: book.ratings || 0, url: book.link || '', from: 'Audible' }
      : null);
  const pct = prog ? Math.round((prog.percent || 0) * 100) : 0;
  // Press and hold: the book's actions (play, download, tag, finished…).
  const hold = useMemo(() => longPress(() => bookRef.current), []);
  const bookRef = useRef(book);
  bookRef.current = rec ? { ...book, rec: true } : book;
  if (lowRated(book, minStars, rt)) return null; // a suggestion whose stars came in under the bar
  return (
    // Discover's tall tile everywhere (owner, 28 Dec: "Want like discover"): a 2:3 frame with the cover
    // carried past its edges, the title, then author · year · stars. Nothing else under it.
    // A cover always opens its book page (owner, 28 Dec: an ebook opened the reader, an audiobook its page —
    // confusing); Read / Play are on that page and on Continue.
    <button class={'book-card jcard' + (wide ? ' wide' : '')} {...hold} onClick={(e) => (direct ? openDirect(book) : flyOpen(e.currentTarget.querySelector('.book-card-cover'), book, () => nav.push('book', { book })))}>
      <div class="book-card-cover">
        {book.cover ? <Frame src={cardCover(book.cover)} shape={2 / 3} /> : <Cover book={book} />}
        {book.rank > 0 && <span class="rank-badge">#{book.rank}</span>}
        <LaurelTag book={book} />
        {book.copies > 1 && <span class="copies-badge">{book.copies} copies</span>}
        {book.fetching != null && <span class="fetch-badge">{Math.round((book.fetching || 0) * 100)}%</span>}
        {rec && (
          <span
            class="card-not"
            role="button"
            aria-label="Not interested"
            title="Not interested — show less like this (or press and hold the book)"
            onClick={(e) => {
              e.stopPropagation();
              markNotInterested(book);
              toast('Hidden — you’ll see less like this (undo in Settings → AI)');
            }}
          >
            <Icon name="close" size={11} />
          </span>
        )}
      </div>
      {pct > 0 && (
        <div class="progress-under">
          <div style={{ width: pct + '%' }} />
        </div>
      )}
      <span class="jg-name">{String(book.title || '').replace(/^[\s\-–—_.,:;]+/, '')}</span>
      {/* The stars always show (owner: "ratings missing"): author · year shrink and cut off, not the stars. */}
      <span class="jg-sub">
        <span class="jg-sub-t">{[str(book.author).split(',')[0], book.year].filter(Boolean).join(' · ')}</span>
        {rt && <StarsTap rt={rt} />}
      </span>
    </button>
  );
});

// Last contents of slow rows (your cloud, your server), shown at once on the next open.
const rowCache = persisted('rowCache', {}, { delay: 1500 });
/** Forget rows' saved lists (they load afresh next time), e.g. after Your taste changes. */
export const clearRowCache = (keys) =>
  rowCache.set((c) => {
    const next = { ...c };
    for (const k of keys) delete next[k];
    return next;
  });
/** The last list a cached row showed (e.g. Home's recommendations), or []. */
export const cachedRow = (key) => rowCache.get()[key] || [];
const ROW_KEEP = ['uid', 'source', 'kind', 'title', 'author', 'narrator', 'cover', 'coverHi', 'year', 'duration', 'addedAt', 'hash', 'format', 'fetching', 'genres', 'why', 'match'];
const slim = (b) => Object.fromEntries(ROW_KEEP.filter((k) => b?.[k] !== undefined).map((k) => [k, b[k]]));

/** A Journal-look list line: cover, title, author in capitals, format and length (Home rows with look="list" / "numbered"). */
function JrLine({ book: raw, n, minStars = 0 }) {
  const meta = useMeta(raw);
  const b = withMeta(raw, meta);
  const rt = useTileRating(minStars ? raw : null);
  const who = String(b.author || '').split(',').slice(0, 2).join(',').trim();
  const reader = String(b.narrator || '').split(',')[0].trim();
  const info = reader ? `Read by ${reader}` : '';
  const about = n ? '' : String(b.description || meta?.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (lowRated(b, minStars, rt)) return null;
  return (
    <div class="jr-line" role="button" data-fly={b.uid} onClick={(e) => flyOpen(coverIn(e.currentTarget), b, () => nav.push('book', { book: b }))} {...longPress(() => b)}>
      {n ? <em class="jr-n">{String(n).padStart(2, '0')}</em> : null}
      {n ? (
        <Cover book={b} />
      ) : (
        // Dipash's "New this year" (owner, 28 Dec): a 2:3 cover, the name, one caps line, the story's first lines.
        <div class="jr-fresh-cover">{b.cover ? <Frame src={cardCover(b.cover)} shape={2 / 3} /> : <Cover book={b} />}</div>
      )}
      <div class="jr-line-text">
        <b>{b.title}</b>
        {n ? (
          who && (
            <span class="jr-caps">
              {who} <Stars book={b} />
            </span>
          )
        ) : (
          <span class="jr-caps">
            {[who.split(',')[0], b.year, b.kind === 'text' ? 'Ebook' : b.duration ? fmtDuration(b.duration) : ''].filter(Boolean).join(' · ')} <Stars book={b} />
          </span>
        )}
        {!n && (about ? <small class="jr-about">{about}</small> : info && <small>{info}</small>)}
      </div>
    </div>
  );
}

export function Row({ title, subtitle, load, items: given, icon, onMore, deps = [], showErrors = false, emptyText = '', cacheKey = '', shuffle = false, rec = false, eyebrow = '', look = '', minStars = 0 }) {
  const [all, setAll] = useState(false);
  const hidden = useStore(notInterested);
  const read = useStore(alreadyRead);
  const scroller = useRef(null);
  const [items, setItems] = useState(() => given || (cacheKey && rowCache.get()[cacheKey]) || null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (given) return setItems(given);
    let alive = true;
    const last = cacheKey && rowCache.get()[cacheKey];
    setItems(last || null);
    setError(null);
    load()
      .then((r) => {
        if (!alive) return;
        setItems(r);
        if (cacheKey && Array.isArray(r)) rowCache.set((c) => ({ ...c, [cacheKey]: r.slice(0, 24).map(slim) }));
      })
      .catch((e) => alive && !last && setError(e)); // keep showing the last list if a refresh fails
    return () => (alive = false);
  }, deps);
  // Integration rows (your server, cloud, shelves) show what went wrong instead of vanishing.
  if (showErrors && (error || (items && !items.length && emptyText))) {
    return (
      <section class="row">
        <header class="row-head">
          <div>
            <h2>
              {icon && <Icon name={icon} size={18} />} {title}
            </h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
        </header>
        <p class={'row-note' + (error ? ' bad' : '')}>{error ? `Couldn't load: ${error.message || error}` : typeof emptyText === 'function' ? emptyText() : emptyText}</p>
      </section>
    );
  }
  if (error || (items && !items.length)) return null;
  const listed = look === 'list' || look === 'numbered';
  const shown = items ? items.filter((b) => (!rec || !isHiddenRec(b, hidden, read)) && !lowRated(b, minStars)) : null;
  return (
    <section class={'row' + (look ? ` jr-sec look-${look}` : eyebrow ? ' jr-sec' : '')}>
      <header class={'row-head' + (onMore ? ' tappable' : '')} onClick={onMore}>
        <div>
          {eyebrow && <div class="jr-eye">{eyebrow}</div>}
          <h2>
            {icon && <Icon name={icon} size={18} />} {title}
            {/* How many books this source / shelf has (with "See all"). */}
            {onMore && items?.length > 0 && <span class="row-count">{items.length}</span>}
          </h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {shuffle && items?.length > 2 && (
          <button
            class="icon-btn row-shuffle"
            aria-label={`Shuffle ${title}`}
            onClick={(e) => {
              e.stopPropagation();
              const next = [...items];
              for (let i = next.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [next[i], next[j]] = [next[j], next[i]];
              }
              setItems(next);
              if (scroller.current) scroller.current.scrollLeft = 0;
            }}
          >
            <Icon name="shuffle" size={18} />
          </button>
        )}
        {onMore && (
          <span class="link-btn see-all">
            See all ›
          </span>
        )}
      </header>
      {look === 'shelf' && shown ? (
        <CuratorShelf items={shown} />
      ) : listed && shown ? (
        <div class="jr-list">
          {(all ? shown : shown.slice(0, 5)).map((b, i) => (
            <JrLine key={b.uid} book={b} n={look === 'numbered' ? i + 1 : 0} minStars={minStars} />
          ))}
          {shown.length > 5 && (
            <button class="jr-all" onClick={() => setAll(!all)}>
              {all ? 'Show fewer' : `Show all ${shown.length}`}
            </button>
          )}
        </div>
      ) : (
        <div class="row-scroll" ref={scroller}>
          {shown ? shown.map((b) => <SafeCard key={b.uid} book={b} rec={rec} minStars={minStars} />) : Array.from({ length: 6 }, (_, i) => <Skeleton key={i} />)}
        </div>
      )}
    </section>
  );
}

/** Book grid that renders a screenful first and adds more as you scroll (big libraries open instantly). */
export function Grid({ items, step = 36, direct = false }) {
  const [count, setCount] = useState(step);
  const more = useRef(null);
  useEffect(() => {
    const el = more.current;
    if (!el || count >= items.length) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setCount((c) => c + step), { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [count, items.length]);
  return (
    <>
      <div class="grid">
        {items.slice(0, count).map((b) => (
          <SafeCard key={b.uid} book={b} direct={direct} />
        ))}
      </div>
      {count < items.length && <div ref={more} class="grid-more" />}
    </>
  );
}

export function Skeleton() {
  return (
    <div class="book-card skeleton">
      <div class="book-card-cover shimmer" />
      <div class="line shimmer" />
      <div class="line short shimmer" />
    </div>
  );
}

/** ✨ Ask AI, in the top corner of every screen: about this book, or about all your books. */
export function AskButton({ book = null, cls = 'icon-btn ask-btn glass' }) {
  if (useStore(aiOff)) return null; // AI switched off
  return (
    <button
      class={cls}
      aria-label={book ? 'Ask AI about this book' : 'Ask AI about your books'}
      onClick={() => nav.push('ask', book ? { book, description: book.description || '' } : {})}
    >
      <Icon name="ai" size={cls.includes('hdr-btn') ? 18 : 20} />
    </button>
  );
}

export function TopBar({ title, back = true, right, transparent, ask = true }) {
  return (
    <header class={'topbar' + (transparent ? ' transparent' : '')}>
      {back ? (
        <button class="icon-btn" onClick={() => nav.back()} aria-label="Back">
          <Icon name="back" />
        </button>
      ) : (
        <span />
      )}
      <h1>{title}</h1>
      <div class="topbar-right">
        {right}
        {ask && <AskButton />}
      </div>
    </header>
  );
}

export function Empty({ icon = 'sparkle', title, children }) {
  return (
    <div class="empty">
      <div class="empty-icon">
        <Icon name={icon} size={34} />
      </div>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

let toastSet;
export function Toaster() {
  const [msg, setMsg] = useState(null);
  toastSet = setMsg;
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), msg.ms || 2600);
    return () => clearTimeout(t);
  }, [msg]);
  if (!msg) return null;
  // A message you can tap (e.g. "… is ready to read — Open").
  if (msg.onTap)
    return (
      <div class="toast tap" role="button" onClick={() => (setMsg(null), msg.onTap())}>
        {msg.text} <b>Open</b>
      </div>
    );
  return <div class="toast">{msg.text || msg}</div>;
}
/** A short message at the bottom; `ms` keeps an important one up longer. */
export const toast = (text, ms = 0, onTap = null) => toastSet?.({ text: neutral(text), t: Date.now(), ms, onTap });
// Messages from code that can't import this file (the player).
if (typeof window !== 'undefined') window.addEventListener('inkwell-toast', (e) => toast(e.detail));
