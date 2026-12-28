// Discover's gallery (owner, 28 Dec — the Dipash journal pattern made for books): one wide picture
// with its story, then two tall covers, then three, and again. A cover that doesn't reach its frame's
// edges is carried on by mirrored, blurred copies of itself, so the join can't be seen.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { memo } from 'preact/compat';
import { nav } from '../lib/nav.js';
import { longPress } from './book-actions.jsx';
import { useMeta } from '../lib/meta.js';
import { useLocalCover } from '../sources/local.js';
import { withMeta } from './common.jsx';
import { useTileRating } from '../lib/ratings.js';
import { cardCover, hiResCover, fmtDuration } from '../lib/format.js';
import { Icon } from './icons.jsx';

const str = (v) => (v == null ? '' : typeof v === 'string' ? v : Array.isArray(v) ? v.filter((x) => typeof x === 'string').join(', ') : String(v.name || v.title || v));
// Tidy a listing's description to plain text.
const plain = (s) => str(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/** One picture in a frame of the given shape (width / height), the whole cover always shown. */
export function Frame({ src, shape }) {
  // The cover's own width / height, once loaded — kept per picture. (Resetting it in an effect wiped
  // the size of a cover that was already cached, so it was filled and cut — owner, 28 Dec.)
  const [seen, setSeen] = useState({ src, r: 0 });
  const r = seen.src === src ? seen.r : 0;
  const setR = (v) => setSeen({ src, r: v });
  if (!src) return <div class="jg-frame" />;
  const near = r && Math.abs(r - shape) / shape < 0.06; // the cover fits the frame: just fill it
  // Blurred mirrored edges only on the few wide pictures: on every tall card (rows of dozens, mostly
  // square audiobook covers) the blur layers made pages freeze and stop scrolling (owner, 28 Dec).
  if (shape <= 1)
    return (
      <div class="jg-frame lite">
        <img src={src} alt="" loading="lazy" decoding="async" class={near ? 'fill' : ''} onLoad={(e) => e.currentTarget.naturalWidth > 10 && !r && setR(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
      </div>
    );
  const horiz = r > 0 && shape > r; // the frame is wider than the cover: carry it on left and right
  const pct = horiz ? (r / shape) * 100 : r ? (shape / r) * 100 : 100; // the cover's share of the frame
  const at = (100 - pct) / 2;
  const layer = (pos, flip) => (
    <i
      style={
        horiz
          ? { left: `${pos}%`, width: `${pct}%`, top: '-8%', height: '116%', backgroundImage: `url("${src}")`, transform: flip ? 'scaleX(-1)' : undefined }
          : { top: `${pos}%`, height: `${pct}%`, left: '-8%', width: '116%', backgroundImage: `url("${src}")`, transform: flip ? 'scaleY(-1)' : undefined }
      }
    />
  );
  return (
    <div class="jg-frame">
      {r > 0 && !near && (
        <span class="jg-ext" aria-hidden="true">
          {layer(at)}
          {layer(at - pct, true)}
          {layer(at + pct, true)}
          {layer(at - 2 * pct)}
          {layer(at + 2 * pct)}
        </span>
      )}
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        class={r ? (near ? 'fill' : horiz ? 'h' : 'v') : ''}
        style={r && !near ? (horiz ? { left: `${at}%`, width: `${pct}%` } : { top: `${at}%`, height: `${pct}%` }) : undefined}
        onLoad={(e) => e.currentTarget.naturalWidth > 10 && setR(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
        onError={(e) => (e.currentTarget.style.visibility = 'hidden')}
      />
    </div>
  );
}

const Tile = memo(function Tile({ book: raw, wide }) {
  const localCover = useLocalCover(raw);
  const meta = useMeta(localCover ? { ...raw, cover: localCover } : raw);
  const book = withMeta(localCover ? { ...raw, cover: localCover } : raw, meta);
  const rt = useTileRating(book) || (book.source === 'au' && Number(book.rating) > 0 ? { rating: Number(book.rating) } : null);
  const ref = useRef(book);
  ref.current = book;
  const hold = useMemo(() => longPress(() => ref.current), []);
  const open = () => nav.push('book', { book });
  const title = str(book.title).replace(/^[\s\-–—_.,:;]+/, '');
  const secs = book.kind === 'text' ? 0 : Number(book.duration) || Number(meta?.runtime) || 0;
  const genre = str((book.genres || book.subjects || [])[0]);
  const star = rt?.rating > 0 ? `★ ${Number(rt.rating).toFixed(1)}` : '';
  if (wide)
    return (
      <button class="jg-wide" {...hold} onClick={open}>
        <Frame src={hiResCover(book.cover)} shape={16 / 9} />
        <span class="jg-caps">{[book.year, genre, secs && fmtDuration(secs), star].filter(Boolean).join(' · ') || str(book.author)}</span>
        <span class="jg-title">{title}</span>
        <span class="jg-blurb">{plain(book.description || meta?.description) || [str(book.author).split(',')[0], book.narrator && `read by ${str(book.narrator).split(',')[0]}`].filter(Boolean).join(' · ')}</span>
      </button>
    );
  return (
    <button class="jg-tall" {...hold} onClick={open}>
      <Frame src={cardCover(book.cover)} shape={2 / 3} />
      <span class="jg-name">{title}</span>
      <span class="jg-sub">
        {[str(book.author).split(',')[0], book.year].filter(Boolean).join(' · ')}
        {star && (
          <>
            {' · '}
            <Icon name="star" size={10} fill /> {Number(rt.rating).toFixed(1)}
          </>
        )}
      </span>
    </button>
  );
});

// The rhythm: 1 wide, 2 tall, 3 tall — 6 books a round.
function rounds(items) {
  const out = [];
  for (let i = 0; i < items.length; ) {
    const k = out.length % 3 === 0 ? 1 : out.length % 3 === 1 ? 2 : 3;
    out.push({ wide: k === 1, books: items.slice(i, i + k) });
    i += k;
  }
  return out;
}

/** Discover's books as a gallery; more rounds load as you scroll near the end. */
export function JournalGallery({ items, step = 24 }) {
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
    <div class="jg">
      {rounds(items.slice(0, count)).map((g) =>
        g.wide ? (
          <Tile key={g.books[0].uid} book={g.books[0]} wide />
        ) : (
          <div class={'jg-row n' + (g.books.length === 1 ? 2 : g.books.length)} key={g.books[0].uid}>
            {g.books.map((b) => (
              <Tile key={b.uid} book={b} />
            ))}
          </div>
        ),
      )}
      {count < items.length && <div ref={more} class="grid-more" />}
    </div>
  );
}

/** The same rhythm for anything (podcast shows, episodes): `tile(item, wide)` draws one. */
export function JGallery({ items, keyOf, tile, step = 24 }) {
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
    <div class="jg">
      {rounds(items.slice(0, count)).map((g) =>
        g.wide ? (
          <div key={keyOf(g.books[0])}>{tile(g.books[0], true)}</div>
        ) : (
          <div class={'jg-row n' + (g.books.length === 1 ? 2 : g.books.length)} key={keyOf(g.books[0])}>
            {g.books.map((x) => (
              <div key={keyOf(x)}>{tile(x, false)}</div>
            ))}
          </div>
        ),
      )}
      {count < items.length && <div ref={more} class="grid-more" />}
    </div>
  );
}

// ---------- The curator's shelf (owner, 28 Dec — Dipash's home): one big cover with its story, two beside it
// set one under the other and stepped in, then the rest as numbered lines. ----------

const Poster = memo(function Poster({ book: raw, blurb = false }) {
  const localCover = useLocalCover(raw);
  const meta = useMeta(localCover ? { ...raw, cover: localCover } : raw);
  const book = withMeta(localCover ? { ...raw, cover: localCover } : raw, meta);
  const ref = useRef(book);
  ref.current = book;
  const hold = useMemo(() => longPress(() => ref.current), []);
  const open = () => nav.push('book', { book });
  const about = blurb ? plain(book.description || meta?.description) : '';
  return (
    <button class="jsh-poster" {...hold} onClick={open}>
      <Frame src={cardCover(book.cover)} shape={2 / 3} />
      <span class="jsh-name">{str(book.title).replace(/^[\s\-–—_.,:;]+/, '')}</span>
      {about ? <span class="jsh-blurb">{about}</span> : <span class="jsh-by">{str(book.author).split(',')[0]}</span>}
    </button>
  );
});

function NumLine({ book: raw, n }) {
  const meta = useMeta(raw);
  const book = withMeta(raw, meta);
  const hold = useMemo(() => longPress(() => book), [book]);
  const genre = str((book.genres || book.subjects || [])[0]);
  return (
    <button class="jsh-line" {...hold} onClick={() => nav.push('book', { book })}>
      <em>{String(n).padStart(2, '0')}</em>
      <span>
        <b>{str(book.title).replace(/^[\s\-–—_.,:;]+/, '')}</b>
        <small>{[str(book.author).split(',')[0], book.year, genre].filter(Boolean).join(' · ')}</small>
      </span>
    </button>
  );
}

export function CuratorShelf({ items }) {
  const [a, b, c, ...rest] = items;
  return (
    <div class="jsh">
      <div class="jsh-posters">
        <div class="jsh-l">{a && <Poster book={a} blurb />}</div>
        <div class="jsh-r">
          {b && <Poster book={b} />}
          {c && (
            <div class="jsh-step">
              <Poster book={c} />
            </div>
          )}
        </div>
      </div>
      {rest.slice(0, 3).map((x, i) => (
        <NumLine key={x.uid} book={x} n={i + 4} />
      ))}
    </div>
  );
}
