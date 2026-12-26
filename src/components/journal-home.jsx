// Journal design: Home as "the daily edition" — a masthead, one feature listen a day, then a few
// composed blocks (where you left off, the curator's shelf, recently released, a numbered list).
// The same books and loaders as the Classic Home; only the layout differs.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { BookCover, cachedRow, keepRow, toast, withMeta } from './common.jsx';
import { useMeta } from '../lib/meta.js';
import { progress, library, toggleLibrary, persisted, useStore } from '../lib/store.js';
import { notInterested, alreadyRead, isHiddenRec } from '../lib/taste.js';
import { fmtDuration } from '../lib/format.js';
import { sameWork } from '../lib/works.js';
import { nav } from '../lib/nav.js';
import { getDetails } from '../sources/index.js';
import * as player from '../lib/player.js';
import { useCoverGlow } from '../lib/useglow.js';
import { useTileRating } from '../lib/ratings.js';

const tall = (b) => b?.kind === 'text' || b?.kind === 'comic';
const dayOfYear = (d = new Date()) => Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
const listen = (b) => {
  if (b.kind === 'text') return nav.push('reader', { book: b });
  nav.openOverlay('player');
  player.openAndPlay(b, getDetails);
};
const open = (b) => nav.push('book', { book: b });

/** A list from a loader, showing last time's at once (shared with the Classic rows' saved lists). */
function useList(load, key) {
  const [items, setItems] = useState(() => (cachedRow(key).length ? cachedRow(key) : null));
  useEffect(() => {
    let alive = true;
    load()
      .then((r) => alive && Array.isArray(r) && (setItems(r), keepRow(key, r)))
      .catch(() => alive && setItems((x) => x || []));
    return () => (alive = false);
  }, []);
  const hidden = useStore(notInterested);
  const read = useStore(alreadyRead);
  return useMemo(() => (items || []).filter((b) => b?.title && !isHiddenRec(b, hidden, read)), [items, hidden, read]);
}

export function JrHead({ kicker, title, sub }) {
  return (
    <header class="jr-head">
      {kicker && <p class="jr-kicker">{kicker}</p>}
      <h2 class="jr-h2">{title}</h2>
      {sub && <p class="jr-sub">{sub}</p>}
    </header>
  );
}

const HEADLINES = [
  [5, 'A quiet morning for a good beginning.'],
  [12, 'An afternoon with room for a chapter.'],
  [17, 'Tonight deserves a good story.'],
];
export function JrMasthead({ children }) {
  const now = new Date();
  const h = now.getHours();
  const line = h < 5 ? HEADLINES[2][1] : [...HEADLINES].reverse().find(([from]) => h >= from)[1];
  return (
    <header class="jr-mast">
      <div class="jr-mast-top">
        <span class="jr-name">
          AudioYam<i>.</i>
        </span>
        <span class="jr-mast-right">
          <span class="jr-kicker quiet">{now.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
          {children}
        </span>
      </div>
      <p class="jr-kicker">The daily edition · Nº {dayOfYear(now)}</p>
      <h1 class="jr-display">{line}</h1>
    </header>
  );
}

// The day's feature stays the same all day.
const featureOfDay = persisted('jrFeature', { day: '', book: null });

/** The feature listen: the whole cover on its glow, a few lines about it, Listen and Save. */
export function JrFeature({ load, cacheKey, skip }) {
  const list = useList(load, cacheKey);
  const today = new Date().toDateString();
  const kept = useStore(featureOfDay);
  const pick = kept.day === today && kept.book ? kept.book : list.find((b) => b.cover && b.kind !== 'text') || null;
  useEffect(() => {
    if (pick && kept.day !== today) featureOfDay.set({ day: today, book: pick });
  }, [pick?.uid]);
  useEffect(() => skip?.(pick?.uid), [pick?.uid]);
  const meta = useMeta(pick);
  const b = pick && withMeta(pick, meta);
  const [about, setAbout] = useState('');
  useEffect(() => {
    if (!pick) return;
    let alive = true;
    getDetails(pick)
      .then((d) => alive && setAbout(String(d?.description || d?.summary || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()))
      .catch(() => {});
    return () => (alive = false);
  }, [pick?.uid]);
  useCoverGlow(b?.cover);
  const saved = !!useStore(library)[b?.uid];
  const rt = useTileRating(b || null);
  if (!b) return null;
  const text = about || String(pick.description || '').trim();
  const bits = [b.year || meta?.year, (meta?.genres || [])[0], b.duration ? fmtDuration(b.duration) : ''].filter(Boolean);
  return (
    <section class="jr-day">
      {/* A square cover fills the width and fades into the page (nothing cropped); a tall one stays framed. */}
      <button class={'jr-band jr-book' + (tall(b) ? ' framed' : '')} onClick={() => open(b)} aria-label={b.title}>
        <BookCover book={b} class={'jr-cover' + (tall(b) ? ' tall' : ' jr-bleed')} />
        {rt?.rating > 0 && (
          <span class="jr-score">
            <b>{Number(rt.rating).toFixed(1)}</b>
            <small>{rt.count > 0 ? `from ${Number(rt.count).toLocaleString()} ratings` : 'average rating'}</small>
          </span>
        )}
      </button>
      <div class="jr-feature">
        <p class="jr-kicker">The feature listen</p>
        <h2 class="jr-title jr-clamp" style={{ '--lines': 3 }}>
          {b.title}
        </h2>
        {bits.length > 0 && <p class="jr-kicker quiet">{bits.join(' · ')}</p>}
        {text && (
          <p class="jr-body jr-clamp" style={{ '--lines': 4 }}>
            {text}
          </p>
        )}
        {pick.why && <p class="jr-small jr-why">{pick.why}</p>}
        {(b.author || b.narrator) && <p class="jr-small jr-by">{[b.author && `By ${b.author}`, b.narrator && `read by ${b.narrator}`].filter(Boolean).join(' · ')}</p>}
        <div class="jr-btns">
          <button class="jr-btn main" onClick={() => listen(b)}>
            ▶ {b.kind === 'text' ? 'Read' : 'Listen'}
          </button>
          <button class="jr-btn" onClick={() => (toggleLibrary(b), toast(saved ? 'Removed from library' : 'Saved to library'))}>
            {saved ? 'Saved ✓' : 'Save'}
          </button>
        </div>
        <button class="jr-link" onClick={() => open(b)}>
          Read the full story →
        </button>
      </div>
    </section>
  );
}

/** Where you left off: small cover, how far, the title, what's left, a thin progress line. */
export function JrContinue() {
  const prog = useStore(progress);
  const items = useMemo(
    () =>
      Object.entries(prog)
        .filter(([uid, p]) => !p.finished && !p.hidden && p.book && !/^(lbl?|sum):/.test(uid))
        .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
        .filter(([, p], i, all) => !all.slice(0, i).some(([, q]) => sameWork(q.book, p.book)))
        .slice(0, 8),
    [prog]
  );
  if (!items.length) return null;
  return (
    <section class="jr-sec">
      <JrHead kicker="Continue your story" title="Where you left off" />
      <div class="jr-row wide">
        {items.map(([uid, p]) => {
          const pct = Math.round(Math.min(1, p.total ? p.global / p.total : p.pct || 0) * 100);
          const left = p.kind === 'text' ? 'Reading' : p.total ? `${fmtDuration(p.total - p.global)} left` : 'Listening';
          return (
            <button key={uid} class="jr-book jr-cont2" onClick={() => listen(p.book)}>
              <BookCover book={p.book} class={'jr-cover' + (tall(p.book) ? ' tall' : '')} />
              <div class="jr-line">
                <i style={{ width: pct + '%' }} />
              </div>
              <p class="jr-kicker small">
                {pct}% {p.kind === 'text' ? 'read' : 'heard'} · {left}
              </p>
              <b>{p.book.title}</b>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Tile({ b }) {
  return (
    <button class="jr-book" onClick={() => open(b)}>
      <BookCover book={b} class={'jr-cover' + (tall(b) ? ' tall' : '')} />
      <b>{b.title}</b>
    </button>
  );
}

/** The curator's shelf: one large cover, two smaller ones set off-centre, the rest numbered. */
export function JrShelf({ load, cacheKey, skip = [], kicker = 'The curator’s shelf', title = 'Picked for you', sub }) {
  const list = useList(load, cacheKey).filter((b) => !skip.includes(b.uid));
  if (list.length < 3) return null;
  const [big, a, c, ...rest] = list;
  return (
    <section class="jr-sec">
      <JrHead kicker={kicker} title={title} sub={sub} />
      <div class="jr-shelf">
        <Tile b={big} />
        <div>
          <Tile b={a} />
          <Tile b={c} />
        </div>
      </div>
      <div class="jr-nums">
        {rest.slice(0, 3).map((b, i) => (
          <button class="jr-num" onClick={() => open(b)}>
            <span>{String(i + 4).padStart(2, '0')}</span>
            <div>
              <p class="jr-h3 jr-clamp" style={{ '--lines': 2 }}>
                {b.title}
              </p>
              {b.author && <p class="jr-kicker quiet">{b.author}</p>}
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Recently released: small cover, name, who wrote it. */
export function JrList({ load, cacheKey, kicker, title, sub, skip = [] }) {
  const list = useList(load, cacheKey).filter((b) => !skip.includes(b.uid)).slice(0, 5);
  if (!list.length) return null;
  return (
    <section class="jr-sec">
      <JrHead kicker={kicker} title={title} sub={sub} />
      {list.map((b) => (
        <button class="jr-item" onClick={() => open(b)}>
          <BookCover book={b} class={'jr-cover' + (tall(b) ? ' tall' : '')} />
          <div>
            <p class="jr-h3 jr-clamp" style={{ '--lines': 2 }}>
              {b.title}
            </p>
            {b.author && <p class="jr-kicker quiet">{b.author}</p>}
            {b.description ? (
              <p class="jr-sub jr-clamp" style={{ '--lines': 3 }}>
                {b.description}
              </p>
            ) : (
              (b.narrator || b.duration) && <p class="jr-small">{[b.narrator && `Read by ${b.narrator}`, b.duration && fmtDuration(b.duration)].filter(Boolean).join(' · ')}</p>
            )}
          </div>
        </button>
      ))}
    </section>
  );
}

/** A numbered list (the month's best sellers). */
export function JrNumbered({ load, cacheKey, kicker, title, sub, skip = [] }) {
  const list = useList(load, cacheKey).filter((b) => !skip.includes(b.uid)).slice(0, 6);
  if (!list.length) return null;
  return (
    <section class="jr-sec">
      <JrHead kicker={kicker} title={title} sub={sub} />
      {list.map((b, i) => (
        <button class="jr-num" onClick={() => open(b)}>
          <span>{String(i + 1).padStart(2, '0')}</span>
          <div>
            <p class="jr-h3 jr-clamp" style={{ '--lines': 2 }}>
              {b.title}
            </p>
            {b.author && <p class="jr-kicker quiet">{b.author}</p>}
          </div>
        </button>
      ))}
    </section>
  );
}

/** A world worth exploring: one large cover with its first lines, then two staggered beside each other. */
export function JrWorld({ load, cacheKey, skip = [] }) {
  const list = useList(load, cacheKey).filter((b) => !skip.includes(b.uid) && b.cover);
  if (list.length < 3) return null;
  const [big, a, c] = list;
  return (
    <section class="jr-sec">
      <JrHead kicker="A world worth exploring" title="Three books. Three different worlds." />
      <button class="jr-book jr-world-big" onClick={() => open(big)}>
        <BookCover book={big} class={'jr-cover' + (tall(big) ? ' tall' : '')} />
        <p class="jr-h3">{big.title}</p>
        {big.description && (
          <p class="jr-sub jr-clamp" style={{ '--lines': 2 }}>
            {big.description}
          </p>
        )}
      </button>
      <div class="jr-wall">
        <div>
          <Tile b={a} />
        </div>
        <div>
          <Tile b={c} />
        </div>
      </div>
    </section>
  );
}
