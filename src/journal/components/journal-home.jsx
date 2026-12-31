// Home in the Journal look (owner, 28 Dec): the banner's cover runs the full width and fades into its
// own colour, then an eyebrow, a big serif title, a capitals line, a short blurb and LISTEN / READ
// LATER; "Where you left off" as cards with a progress line. Rows get their look in common.jsx (Row
// `look`: list, numbered, tall).
import { useEffect, useMemo, useState } from 'preact/hooks';
import { BgImage } from '../../components/bg-image.jsx';
import { Cover, toast, withMeta } from './common.jsx';
import { Icon } from '../../components/icons.jsx';
import { useMeta, useSquareCover } from '../lib/meta.js';
import { useLocalCover } from '../sources/local.js';
import { useTileRating } from '../lib/ratings.js';
import { useStore, progress, library, hideFromContinue } from '../../lib/store.js';
import { readLater, toggleReadLater } from '../lib/readlists.js';
import { fmtDuration, hiResCover } from '../../lib/format.js';
import { coverColor } from '../../lib/color.js';
import { sameWork } from '../lib/works.js';
import { nav } from '../lib/nav.js';
import { getDetails, findOwnedQuick } from '../sources/index.js';
import * as player from '../lib/player.js';
import { STORE } from '../../lib/edition.js';
import { FilmContinueCards } from './film-lazy.jsx';

const kindOf = (b) => (b.source === 'pod' ? 'Podcast' : b.kind === 'text' ? 'Ebook' : 'Audiobook');
const firstName = (s) => String(s || '').split(',')[0].trim();
const short = (t, n = 150) => {
  const s = String(t || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  return cut.slice(0, Math.max(cut.lastIndexOf('. ') + 1, cut.lastIndexOf(' '))).trim() + '…';
};

/** The banner colour: the cover's own, darkened so white text reads on it in every theme. */
export function useWash(book) {
  const [c, setC] = useState('');
  useEffect(() => {
    let alive = true;
    if (book) coverColor(book.cover, book.title).then((x) => alive && setC(x || ''));
    return () => (alive = false);
  }, [book?.cover]);
  return c;
}

/**
 * LISTEN on the banner (owner, 31 Dec): the book's page opens, and at the same time a copy plays when
 * one is at hand — the book itself, the copy you played last (from your place), one in your library,
 * else one on your Audiobookshelf / TorBox / Real-Debrid, else a free one (Free to stream: LibriVox and the
 * free sites). Tapping the banner itself only opens the page.
 */
async function listenTo(b) {
  nav.push('book', { book: b });
  if (b.kind === 'audio') return player.openAndPlay(b, getDetails);
  const audio = (x) => x && x.kind !== 'text' && x.source !== 'pod' && !/\.(epub|pdf|mobi|azw3?|cbz|cbr)$/i.test(x.rawName || '');
  const mine = (x) => audio(x) && x.uid !== b.uid && sameWork(x, b);
  const last = Object.values(progress.get())
    .filter((p) => mine(p?.book) && !p.finished)
    .sort((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0))[0]?.book;
  let copy = last || Object.values(library.get()).find(mine);
  let free = '';
  if (!copy) {
    // Free to stream is asked at the same time (full edition only), used when you have no copy.
    const freeJob = STORE ? Promise.resolve(null) : import('./free-streams.jsx').then((m) => m.searchFree(b.title, b.author).then((h) => h[0] && { h: h[0], site: m.freeSite(h[0]) })).catch(() => null);
    const f = await findOwnedQuick(b).catch(() => null);
    copy = [...(f?.server || []), ...(f?.cloud || [])].find(audio);
    if (!copy) {
      const hit = await freeJob;
      if (hit) (copy = hit.h), (free = hit.site);
    }
  }
  if (!copy) return toast('No copy ready to play yet — pick one on this page');
  toast(last ? 'Carrying on from your place' : free ? `Playing it free from ${free}` : 'Playing your copy');
  player.openAndPlay(copy, getDetails);
}

/** One banner slide. */
export function JrSlide({ book: raw, active, tag }) {
  const meta = useMeta(raw);
  const b = withMeta(raw, meta);
  const later = !!useStore(readLater)[b.uid];
  const rt = useTileRating(active ? b : null);
  const square = useSquareCover(b.kind === 'text' || /^data:/.test(b.cover || '') || meta?.fixed ? null : b, true);
  // Audible's sharp picture (its 500 px cover is a smaller file — owner, 31 Dec), swapped in once loaded.
  const art = square || hiResCover(b.cover);
  const artSharp = b.kind !== 'text' && !/^data:/.test(b.cover || '') && !meta?.fixed ? b.coverHi : '';
  const by = [b.author && `By ${firstName(b.author)}`, b.narrator && (firstName(b.narrator) === firstName(b.author) ? 'read by the author' : `read by ${firstName(b.narrator)}`)].filter(Boolean).join(' · ');
  const facts = [b.year || meta?.year, b.duration ? fmtDuration(b.duration) : '', (meta?.genres || [])[0], rt && `★ ${rt.rating.toFixed(1)}`].filter(Boolean).join(' · ');
  const blurb = short(b.description || meta?.description);
  return (
    <div class={'jr-slide' + (active ? ' on' : '')} aria-hidden={!active}>
      <div class="jr-art">{art ? <BgImage url={art} sharp={active ? artSharp : ''} /> : <div class="jr-art-empty">{b.title}</div>}</div>
      {active && (
        <div class="jr-body">
          <div class="jr-eye">{[tag || raw.heroTag, kindOf(b)].filter(Boolean).join(' · ')}</div>
          <h2 class="jr-title">{b.title}</h2>
          {by && <p class="jr-caps">{by}</p>}
          {facts && <p class="jr-caps">{facts}</p>}
          {blurb && <p class="jr-blurb">{blurb}</p>}
          <div class="jr-btns">
            <button
              class="jr-btn primary"
              onClick={(e) => {
                e.stopPropagation();
                if (b.kind === 'text') return nav.push('book', { book: b });
                listenTo(b);
              }}
            >
              <Icon name={b.kind === 'text' ? 'book' : 'play'} size={15} /> {b.kind === 'text' ? 'Read' : 'Listen'}
            </button>
            <button
              class="jr-btn"
              onClick={(e) => {
                e.stopPropagation();
                toggleReadLater(b);
                toast(later ? 'Removed from Read later' : 'Added to Read later');
              }}
            >
              <Icon name={later ? 'check' : 'plus'} size={15} /> {later ? 'In Read later' : 'Read later'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// A Continue card's cover: the book's own current cover (the phone copy's, or one you picked),
// not only the picture saved with your place — that one can be out of date or another book's.
function ContinueCover({ book }) {
  const local = useLocalCover(book);
  const meta = useMeta(book);
  return <Cover book={withMeta(local ? { ...book, cover: local } : book, meta?.fixed ? meta : null)} />;
}

/** Where you left off: a card each (cover, title, progress line, what's left). */
export function JrContinue({ empty }) {
  const prog = useStore(progress);
  const items = useMemo(
    () =>
      Object.entries(prog)
        .filter(([uid, p]) => !p.finished && !p.hidden && p.book && !/^(lbl?|sum):/.test(uid))
        .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
        .filter(([, p], i, all) => !all.slice(0, i).some(([, q]) => sameWork(q.book, p.book)))
        .slice(0, 12),
    [prog]
  );
  const topUid = items[0]?.[0];
  useEffect(() => {
    if (!topUid || items[0][1].kind === 'text') return;
    const t = setTimeout(() => player.prefetch(items[0][1].book, getDetails), 1500);
    return () => clearTimeout(t);
  }, [topUid]);
  if (!items.length) return empty || null;
  const open = (p) => {
    if (p.kind === 'text') return nav.push('reader', { book: p.book });
    nav.openOverlay('player');
    player.openAndPlay(p.book, getDetails);
  };
  return (
    <section class="row jr-sec">
      <header class="row-head">
        <div>
          <div class="jr-eye">Continue your story</div>
          <h2>Where you left off</h2>
        </div>
      </header>
      <div class="jr-cont">
        {items.map(([uid, p]) => {
          const text = p.kind === 'text';
          const frac = text ? Number(p.percent) || 0 : p.total ? (p.global || 0) / p.total : 0;
          const left = text ? `${Math.round(frac * 100)}% read` : p.total ? `${fmtDuration(Math.max(0, p.total - (p.global || 0)))} left` : 'Listening';
          return (
            <div key={uid} class="jr-cc" role="button" onClick={() => open(p)}>
              <ContinueCover book={p.book} />
              <div class="jr-cc-text">
                <b>{p.book.title}</b>
                <span class="jr-caps">{[firstName(p.book.author), text ? 'Ebook' : 'Audiobook'].filter(Boolean).join(' · ')}</span>
                <i class="jr-prog">
                  <i style={{ width: `${Math.round(Math.min(1, frac) * 100)}%` }} />
                </i>
                <small>{left}</small>
              </div>
              <span
                class="jr-cc-hide"
                role="button"
                aria-label={`Remove ${p.book.title} from Continue`}
                onClick={(e) => {
                  e.stopPropagation();
                  hideFromContinue(Object.entries(prog).filter(([, q]) => q.book && sameWork(q.book, p.book)).map(([u]) => u));
                  toast('Removed from Continue — your place is kept');
                }}
              >
                <Icon name="close" size={13} />
              </span>
            </div>
          );
        })}
        <FilmContinueCards />
      </div>
    </section>
  );
}
