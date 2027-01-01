// Book page → "On screen" (owner, 31 Dec): the films and series based on the book, from your movie
// add-on, played inside the app. ▶ on a poster plays the best ready copy; a tap on the poster opens its
// details (director, cast, IMDb, trailer, Want to watch, Book vs film); "Timeline" shows every version
// oldest first. Shared by both looks (lib/onscreen.js does the work); the Watchroom uses FilmSheets too.
import { useEffect, useState } from 'preact/hooks';
import { registerPlugin } from '@capacitor/core';
import { canWatch, adaptations, filmMeta, movieAddons, streamsFor, watch, filmPlaces, filmList, markFilm, isRetelling, bookVsFilm, filmSource, seriesLine } from '../lib/onscreen.js';
import { useStore, progress } from '../../lib/store.js';
import { fmtDuration } from '../../lib/format.js';
import { sameWork } from '../lib/works.js';
import { nav } from '../lib/nav.js';
import { Cover } from './common.jsx';
import { useSharp } from '../../lib/image.js';

// Speed (owner, 1 Jan: "these all load too slow"): a small episode picture (w300, ~18 KB, was w780 ~94 KB),
// and the top picture from the film's ID at once — a small one first, the medium one swapped in when loaded.
const epThumb = (film, v) => (v.thumb || `https://episodes.metahub.space/${film.imdb}/${v.season}/${v.episode}/w780.jpg`).replace(/\/w780\.jpg$/, '/w300.jpg');

const say = (t) => window.dispatchEvent(new CustomEvent('inkwell-toast', { detail: t }));
const Web = registerPlugin('InkwellWeb');
const openLink = (url) => Web.openExternal({ url }).catch(() => window.open(url, '_blank'));
/**
 * One tap plays (owner, 31 Dec): the copy is picked in the fixed order, no list shown before or after.
 * The first choice starts as soon as it's in; else the best ready copy once all add-ons answered; a copy
 * that won't open → the next ready one (up to three).
 */
export async function quickPlay({ film, meta, book, ep }) {
  if (!movieAddons().length) return say('Add your movie add-on in Settings → Add-ons first');
  const type = ((meta && meta.type) || film.type) === 'series' ? 'series' : 'movie';
  const id = ep ? ep.id : film.imdb;
  const name = (meta && meta.name) || film.title;
  say(`Finding the best copy of ${ep ? `S${ep.season} E${ep.episode}` : name}…`);
  let early = null;
  const all = await new Promise((resolve) => {
    streamsFor(type, id, (r) => {
      if (!early && r[0]?.top) (early = r), resolve(r);
    }).then((r) => resolve(early || r));
  });
  const ready = all.filter((x) => x.d.ready).slice(0, 3);
  if (!ready.length) return say(all.length ? 'No ready copy — long-press Watch to pick one' : 'Your add-on has no copies of this right now');
  for (const x of ready) {
    try {
      const sub = [film.year || (meta && meta.year), x.d.quality, x.d.where || x.s.addon].filter(Boolean).join(' · ');
      await watch(x.s, { id, title: ep ? `${name} · S${ep.season} E${ep.episode}` : name, sub, film, meta, ep, book }, () => {});
      return;
    } catch (e) {
      if (x === ready[ready.length - 1]) say(e.message || "Couldn't play it — long-press Watch to pick a copy");
    }
  }
}

/** Tap and long press (about half a second) on one button. */
export function press(onTap, onLong) {
  let timer = 0;
  let long = false;
  return {
    onPointerDown: () => {
      long = false;
      clearTimeout(timer);
      timer = setTimeout(() => ((long = true), onLong()), 550);
    },
    onPointerUp: () => clearTimeout(timer),
    onPointerLeave: () => clearTimeout(timer),
    onPointerCancel: () => clearTimeout(timer),
    onContextMenu: (e) => e.preventDefault(),
    onClick: () => (long ? (long = false) : onTap()),
  };
}

export const mins = (r) => {
  const m = String(r || '').match(/(\d+)\s*min/);
  if (!m) return r || '';
  const n = +m[1];
  return n >= 60 ? `${Math.floor(n / 60)}h ${n % 60 ? `${n % 60}m` : ''}`.trim() : `${n}m`;
};

export function OnScreen({ book }) {
  const [films, setFilms] = useState(null);
  const [metas, setMetas] = useState({});
  const [open, setOpen] = useState(null); // { kind: 'details' | 'watch' | 'timeline', film, meta }
  useEffect(() => {
    if (!canWatch()) return;
    let alive = true;
    setFilms(null);
    adaptations(book)
      .then((list) => {
        if (!alive) return;
        setFilms(list);
        list.forEach((f) => filmMeta(f).then((m) => alive && setMetas((all) => ({ ...all, [f.imdb]: m }))));
      })
      .catch(() => alive && setFilms([]));
    return () => (alive = false);
  }, [book.uid]);
  // Only once Cinemeta knows it as a film or series (its type wins over Wikidata's).
  const shown = (films || [])
    .filter((f) => metas[f.imdb]?.found)
    .map((f) => ({ ...f, type: metas[f.imdb].type, year: metas[f.imdb].year || f.year }))
    .sort((a, b) => (b.year || 0) - (a.year || 0));
  if (!canWatch() || !shown.length) return null;
  const haveAddon = movieAddons().length > 0;
  return (
    <section class="pad on-screen">
      <div class="os-eye">On screen · {shown.length} adaptation{shown.length > 1 ? 's' : ''}</div>
      <div class="os-head">
        <h3 class="os-title">Watch the adaptations</h3>
        {shown.length >= 3 && (
          <button class="pill small" onClick={() => setOpen({ kind: 'timeline', films: shown, metas })}>
            Timeline ›
          </button>
        )}
      </div>
      <p class="os-sub">{haveAddon ? 'Films and series based on this book' : 'Add your movie add-on (the one you use in Dipash) in Settings → Add-ons to watch these here'}</p>
      <div class="os-row">
        {shown.map((f) => {
          const m = metas[f.imdb];
          const tag = `${f.type === 'series' ? 'Series' : 'Film'}${f.year ? ` · ${f.year}` : ''}`;
          return (
            <div class="os-film" key={f.imdb}>
              <div class="os-poster" role="button" onClick={() => setOpen({ kind: 'details', film: f, meta: m })}>
                {m?.poster ? <img src={m.poster} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <span class="os-ph">{f.title}</span>}
                <span class="os-tag">{tag}</span>
                {m?.rating && <span class="os-rate">IMDb {m.rating}</span>}
                {haveAddon && f.type === 'movie' && (
                  <button
                    class="os-play"
                    aria-label={`Play ${f.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      quickPlay({ film: f, meta: m, book });
                    }}
                  >
                    ▶
                  </button>
                )}
              </div>
              <b>{m?.name || f.title}</b>
              <small>{[m?.director || m?.cast, mins(m?.runtime)].filter(Boolean).join(' · ')}</small>
            </div>
          );
        })}
      </div>
      {open && <FilmSheets open={open} setOpen={setOpen} book={book} onBookPage />}
    </section>
  );
}

/** The copies of a film (or the episodes of a series, then their copies); the best one can start by itself. */
function WatchSheet({ film, meta, book, startEp, onClose }) {
  const places = useStore(filmPlaces);
  const [ep, setEp] = useState(startEp || null); // a series' episode picked
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState('');
  const [playing, setPlaying] = useState(null);
  const isSeries = film.type === 'series';
  const target = isSeries ? ep : { id: film.imdb, label: '' };
  const name = meta?.name || film.title;
  useEffect(() => {
    if (!target) return;
    let alive = true;
    setList(null);
    // The sources, to pick from (a long press on Watch / an episode); one tap elsewhere plays without this list.
    streamsFor(isSeries ? 'series' : 'movie', target.id, (r) => alive && setList(r)).then((r) => {
      if (!alive) return;
      setList(r);
      if (!r.length) say('Your add-on has no copies of this right now');
    });
    return () => (alive = false);
  }, [target?.id]);
  const play = async (x) => {
    setBusy(x.s.url ? 'Opening…' : 'Getting it from your debrid service…');
    try {
      const sub = [film.year, x.d.quality, x.d.where || x.s.addon].filter(Boolean).join(' · ');
      setPlaying(x.s);
      await watch(x.s, { id: target.id, title: isSeries ? `${name} · S${ep.season} E${ep.episode}` : name, sub, film, meta, ep, book }, (msg) => setBusy(msg));
      // The sheet stays: back from the film, another copy is one tap away (no sound, wrong language…).
    } catch (e) {
      say(e.message || "Couldn't play this copy");
    }
    setBusy('');
  };
  const seasons = isSeries ? [...new Set((meta?.videos || []).map((v) => v.season))] : [];
  const [season, setSeason] = useState(seasons[0] || 1);
  return (
    <div class="os-dim" onClick={onClose}>
      <div class="os-sheet" onClick={(e) => e.stopPropagation()}>
        <div class="os-grab" />
        <div class="os-eye">{[name, film.year].filter(Boolean).join(' · ')}</div>
        <h3 class="os-title">{isSeries && !ep ? 'Episodes' : isSeries ? `S${ep.season} E${ep.episode} · ${ep.name}` : 'Watch'}</h3>
        {isSeries && ep && (
          <button class="pill small os-back" onClick={() => setEp(null)}>
            ‹ Episodes
          </button>
        )}
        {busy && <p class="os-busy">{busy}</p>}
        {isSeries && !ep && (
          <>
            <div class="os-seasons">
              {seasons.map((s) => (
                <button class={'pill small' + (s === season ? ' active' : '')} onClick={() => setSeason(s)}>
                  Season {s}
                </button>
              ))}
            </div>
            <div class="os-list">
              {(meta?.videos || [])
                .filter((v) => v.season === season)
                .map((v) => (
                  <button class="os-st" {...press(() => quickPlay({ film, meta, book, ep: v }), () => setEp(v))}>
                    <span class="os-q">E{v.episode}</span>
                    <span class="os-m">
                      <b>{v.name}</b>
                      {places[v.id]?.pos > 30 && <small>Carry on from {Math.round(places[v.id].pos / 60)} min</small>}
                    </span>
                  </button>
                ))}
              {!meta?.videos?.length && <p class="os-sub">No episode list for this series.</p>}
            </div>
          </>
        )}
        {target && (
          <div class="os-list">
            {list === null && <p class="os-sub">Asking your add-on…</p>}
            {(list || []).slice(0, 25).map((x, k) => (
              <button class={'os-st' + (playing === x.s ? ' now' : '')} disabled={!!busy} onClick={() => play(x)}>
                <span class={'os-q' + (k === 0 && x.d.ready ? ' best' : '')}>{x.d.quality || '—'}</span>
                <span class="os-m">
                  <b>{[x.d.kind, x.d.size, ...x.d.extra].filter(Boolean).join(' · ') || String(x.s.title || x.s.name || 'Copy').split('\n')[0].slice(0, 60)}</b>
                  <small class={x.d.ready ? '' : 'later'}>
                    {x.d.ready ? `Ready${x.d.where ? ` in ${x.d.where}` : ''}` : x.d.torrent ? 'Torrent — your debrid service gets it first' : 'Not ready — your debrid service fetches it first'}
                    {x.s.subtitles?.length ? ` · subtitles` : ''} · {x.s.addon}
                  </small>
                </span>
                <span class="os-go">{playing === x.s ? 'Played' : x.d.ready ? '▶' : 'Get'}</span>
              </button>
            ))}
          </div>
        )}
        {!isSeries && places[film.imdb]?.pos > 30 && !places[film.imdb]?.done && <p class="os-sub">Plays from where you stopped ({Math.round(places[film.imdb].pos / 60)} min).</p>}
      </div>
    </div>
  );
}

/** One of: a film's details, its copies (Watch), or the book's timeline. Shared with the Watchroom. */
export function FilmSheets({ open, setOpen, book, onBookPage = false }) {
  const close = () => setOpen(null);
  const [meta, setMeta] = useState(open.meta || null);
  useEffect(() => {
    setMeta(open.meta || null);
    if (open.film && !open.meta?.found) filmMeta(open.film).then(setMeta, () => {});
  }, [open.film?.imdb]);
  if (open.kind === 'timeline') return <Timeline book={book} films={open.films} metas={open.metas} onPick={(f) => setOpen({ kind: 'details', film: f, meta: open.metas[f.imdb], back: open })} onClose={close} />;
  if (open.kind === 'watch') return <WatchSheet film={{ ...open.film, type: meta?.type || open.film.type }} meta={meta} book={book} startEp={open.ep} onClose={open.back ? () => setOpen(open.back) : close} />;
  return (
    <FilmDetails
      film={open.film}
      meta={meta}
      book={book}
      onWatch={() => ((meta?.type || open.film.type) === 'series' ? setOpen({ ...open, kind: 'watch', meta }) : quickPlay({ film: open.film, meta, book }))}
      onSources={(ep) => setOpen({ ...open, kind: 'watch', meta, ep, back: open })}
      onBookPage={onBookPage}
      onFilm={(f, fm) => setOpen({ kind: 'details', film: f, meta: fm, back: open })}
      onBack={open.back ? () => setOpen(open.back) : null}
      onClose={close}
    />
  );
}

function FilmDetails({ film, meta, book, onWatch, onSources, onFilm, onBookPage, onBack, onClose }) {
  const list = useStore(filmList);
  const mine = list[film.imdb] || {};
  const [diff, setDiff] = useState(undefined); // undefined: asking; null: none
  const [spoil, setSpoil] = useState(false);
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let alive = true;
    setDiff(undefined);
    setSpoil(false);
    setSrc(null);
    bookVsFilm(film.imdb).then((d) => alive && setDiff(d), () => alive && setDiff(null));
    filmSource(film.imdb).then((x) => alive && setSrc(x), () => {});
    return () => (alive = false);
  }, [film.imdb]);
  const m = meta || {};
  const type = (m.type || film.type) === 'series' ? (m.videos?.length && m.videos.length <= 10 ? 'Miniseries' : 'Series') : 'Film';
  const haveAddon = movieAddons().length > 0;
  const bgSmall = `https://images.metahub.space/background/small/${film.imdb}/img`;
  const bgSharp = useSharp(m.background || `https://images.metahub.space/background/medium/${film.imdb}/img`);
  return (
    <div class="os-dim os-full" onClick={onClose}>
      <div class="os-sheet os-details" onClick={(e) => e.stopPropagation()}>
        <div class="os-hero" style={{ backgroundImage: `url(${bgSharp || bgSmall})` }}>
          <button class="os-x" aria-label="Back" onClick={onClose}>
            ‹
          </button>
        </div>
        <div class="os-body">
          {onBack && (
            <button class="pill small os-back" onClick={onBack}>
              ‹ Timeline
            </button>
          )}
          <div class="os-eye">{[type, m.year || film.year, mins(m.runtime)].filter(Boolean).join(' · ')}</div>
          <h3 class="os-title big">{m.name || film.title}</h3>
          <div class="os-chips">
            {m.rating && <span class="os-chip">★ IMDb {m.rating}</span>}
            {(m.genres || []).map((g) => (
              <span class="os-chip">{g}</span>
            ))}
          </div>
          <div class="os-btns">
            <button class="os-btn pri" title="Tap to play · hold for the sources" {...press(() => (haveAddon ? onWatch() : say('Add your movie add-on in Settings → Add-ons first')), () => (haveAddon ? onSources() : say('Add your movie add-on in Settings → Add-ons first')))}>
              ▶ Watch
            </button>
            {m.trailer && (
              <button class="os-btn" onClick={() => openLink(`https://www.youtube.com/watch?v=${m.trailer}`)}>
                ▶ Trailer
              </button>
            )}
            <button class={'os-btn' + (mine.want ? ' on' : '')} onClick={() => markFilm(film, meta, book, 'want', !mine.want)}>
              {mine.want ? '✓ Want to watch' : '＋ Want to watch'}
            </button>
          </div>
          <div class="os-facts">
            {m.director && (
              <div>
                <b>Director</b> {m.director}
              </div>
            )}
            {m.castList?.length > 0 && (
              <div>
                <b>Cast</b> {m.castList.join(', ')}
              </div>
            )}
            {(src?.book || book?.title) && (
              <div>
                <b>Based on</b> {src?.book || book.title}
                {book?.author ? ` · ${book.author}` : ''}
                {seriesLine(src) && <span class="os-chip os-ser">{seriesLine(src)}</span>}
              </div>
            )}
          </div>
          {m.about && !/^plot unknown/i.test(m.about) && <p class="os-about">{m.about}</p>}
          <p class="os-hint">Tap Watch to play the best copy · hold it to pick one</p>
          {book?.title && <BothBars film={film} meta={m} book={book} />}
          <button class="os-link" onClick={() => markFilm(film, meta, book, 'watched', !mine.watched)}>
            {mine.watched ? '✓ Watched' : 'Mark as watched'}
          </button>
          {(m.type || film.type) === 'series' && m.videos?.length > 0 && <Episodes film={film} meta={m} book={book} onSources={onSources} />}
          {book?.title && <FromBook book={book} onBookPage={onBookPage} onClose={onClose} />}
          {book?.title && <OtherVersions book={book} film={film} onFilm={onFilm} />}
          {m.trailer && (
            <section class="os-sec">
              <h4 class="os-h">Trailer</h4>
              <button class="os-trl" onClick={() => openLink(`https://www.youtube.com/watch?v=${m.trailer}`)}>
                <img src={`https://img.youtube.com/vi/${m.trailer}/hqdefault.jpg`} alt="" loading="lazy" />
                <span>▶</span>
              </button>
            </section>
          )}
          {diff && (
            <div class="os-diff">
              <div class="os-eye">Book vs film · {diff.heading}</div>
              {!spoil ? (
                <div class="os-spoil">
                  Spoilers for the book and the film
                  <button class="os-btn pri" onClick={() => setSpoil(true)}>
                    Show the differences
                  </button>
                </div>
              ) : (
                <>
                  {diff.items.map((t) => (
                    <p class="os-dif">{t}</p>
                  ))}
                  <p class="os-src">
                    From Wikipedia's “{diff.title}” (CC BY-SA) ·{' '}
                    <a href={diff.url} onClick={(e) => (e.preventDefault(), openLink(diff.url))}>
                      read it there
                    </a>
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** A series' episodes on its details page: season tabs; tap plays, hold for the sources; a bar where you stopped. */
function Episodes({ film, meta, book, onSources }) {
  const places = useStore(filmPlaces);
  const seasons = [...new Set(meta.videos.map((v) => v.season))];
  // Opens on the season you were last watching, else the first.
  const last = Object.entries(places)
    .filter(([k]) => k.startsWith(film.imdb + ':'))
    .sort((a, b) => (b[1].at || 0) - (a[1].at || 0))[0];
  const [season, setSeason] = useState(last ? Number(last[0].split(':')[1]) || seasons[0] : seasons[0]);
  const [all, setAll] = useState(false);
  const eps = meta.videos.filter((v) => v.season === season);
  // Spoiler guard (owner, 31 Dec): summaries after the furthest episode you've reached stay blurred until tapped.
  const order = (v) => v.season * 1000 + v.episode;
  const reached = Math.max(0, ...meta.videos.filter((v) => places[v.id]).map(order));
  const [shown, setShown] = useState({});
  return (
    <section class="os-sec">
      <h4 class="os-h">Episodes</h4>
      {seasons.length > 1 && (
        <div class="os-seasons">
          {seasons.map((n) => (
            <button class={'pill small' + (n === season ? ' on' : '')} onClick={() => (setSeason(n), setAll(false))}>
              Season {n}
            </button>
          ))}
        </div>
      )}
      {(all ? eps : eps.slice(0, 8)).map((v, i) => {
        const p = places[v.id];
        return (
          <button class="os-ep" {...press(() => quickPlay({ film, meta, book, ep: v }), () => onSources(v))}>
            <img src={epThumb(film, v)} alt="" loading={i < 4 ? 'eager' : 'lazy'} decoding="async" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
            <span class="os-ep-t">
              <b>
                {v.episode} · {v.name}
              </b>
              {v.about &&
                (order(v) > reached + 1 && !shown[v.id] ? (
                  <small
                    class="os-blur"
                    role="button"
                    title="Tap to show"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => (e.stopPropagation(), setShown({ ...shown, [v.id]: true }))}
                  >
                    {v.about}
                  </small>
                ) : (
                  <small>{v.about}</small>
                ))}
              {p?.dur > 0 && (
                <i class="os-ep-bar">
                  <i style={{ width: `${Math.min(100, (p.pos / p.dur) * 100)}%` }} />
                </i>
              )}
            </span>
          </button>
        );
      })}
      {!all && eps.length > 8 && (
        <button class="os-link" onClick={() => setAll(true)}>
          All {eps.length} episodes
        </button>
      )}
      <p class="os-hint">Tap an episode to play · hold it for the sources{reached ? '' : ' · later summaries blurred: tap to show'}</p>
    </section>
  );
}

/** The book it came from: opens its page (where it plays / reads), or goes back to it if that's where we came from. */
function FromBook({ book, onBookPage, onClose }) {
  // The card: from the book's own page back to it; from the Watchroom / elsewhere, open it.
  const open = () => (onClose(), onBookPage ? window.scrollTo({ top: 0, behavior: 'smooth' }) : nav.push('book', { book }));
  const mine = bookPlace(book);
  const by = [book.author, book.narrator && `read by ${String(book.narrator).split(',')[0]}`].filter(Boolean).join(' · ');
  const facts = [book.year, book.duration > 0 && fmtDuration(book.duration), mine && `${Math.round(mine.frac * 100)}% ${mine.p.kind === 'text' ? 'read' : 'listened'}`].filter(Boolean).join(' · ');
  return (
    <section class="os-sec">
      <h4 class="os-h">Read or listen first</h4>
      <div class="os-book" role="button" onClick={open}>
        <Cover book={book} />
        <span>
          <b>{book.title}</b>
          {by && <small>{by}</small>}
          {facts && <small>{facts}</small>}
        </span>
        {book.kind !== 'text' && (
          <button class="os-btn pri" onClick={(e) => (e.stopPropagation(), onClose(), listenTo(book))}>
            ▶ {mine ? 'Carry on' : 'Listen'}
          </button>
        )}
      </div>
    </section>
  );
}

const hm = (sec) => {
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m} min`;
};

/** Your place in this book (any copy of it): { p, frac } or null. */
function bookPlace(book) {
  const p = Object.values(progress.get())
    .filter((x) => x?.book && sameWork(x.book, book))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
  if (!p) return null;
  const frac = p.finished ? 1 : p.kind === 'text' ? Number(p.percent) || 0 : p.total ? (p.global || 0) / p.total : Number(p.percent) || 0;
  return { p, frac: Math.min(1, Math.max(0, frac)) };
}

/**
 * ▶ Listen on the film page (owner, 31 Dec): plays at once — your place in it or a copy you have, else the
 * best copy from your sources through TorBox / Real-Debrid (instant first, then most seeds): the same
 * search "play <book>" by voice uses. Nothing found: the book page.
 */
async function listenTo(b) {
  say(`Finding ${b.title}…`);
  try {
    const { playScene } = await import('../lib/voicecmd.js');
    await playScene(`play ${b.title}`, (t) => t && say(t), { action: 'play_book', moment: false, title: b.title, author: b.author || '', anySource: true });
    nav.openOverlay('player');
  } catch (e) {
    nav.push('book', { book: b });
    say(String(e?.message || '').includes('downloading') ? e.message : 'No copy ready yet — pick one on the book page');
  }
}

/** Book and screen side by side (owner, 31 Dec): how far you are in each — two bars, not a match. */
function BothBars({ film, meta, book }) {
  const places = useStore(filmPlaces);
  useStore(progress);
  const mine = bookPlace(book);
  const series = (meta.type || film.type) === 'series';
  let screen = null;
  if (series) {
    const eps = meta.videos || [];
    const seen = eps.filter((v) => places[v.id]?.done).length;
    const last = Object.entries(places).filter(([k]) => k.startsWith(film.imdb + ':')).sort((a, b) => (b[1].at || 0) - (a[1].at || 0))[0];
    if (eps.length && (seen || last)) {
      const [, s, e] = last ? last[0].split(':') : [];
      screen = { frac: seen / eps.length, text: last ? `S${s} E${e} · ${seen} of ${eps.length} episodes watched` : `${seen} of ${eps.length} episodes` };
    }
  } else {
    const p = places[film.imdb];
    if (p?.dur > 0) screen = { frac: p.done ? 1 : p.pos / p.dur, text: p.done ? 'Watched' : `${hm(p.pos)} of ${hm(p.dur)}` };
  }
  if (!mine && !screen) return null;
  const Bar = ({ label, frac, text }) => (
    <div class="os-both-r">
      <span>{label}</span>
      <i class="os-ep-bar">
        <i style={{ width: `${Math.round((frac || 0) * 100)}%` }} />
      </i>
      <small>{text}</small>
    </div>
  );
  return (
    <div class="os-both">
      <Bar label={mine?.p.kind === 'text' ? 'Book' : 'Audiobook'} frac={mine?.frac} text={mine ? (mine.p.finished ? 'Finished' : `${Math.round(mine.frac * 100)}%`) : 'Not started'} />
      <Bar label={series ? 'Series' : 'Film'} frac={screen?.frac} text={screen ? screen.text : 'Not started'} />
    </div>
  );
}

/** The book's other films and series (from the same Wikidata list; already cached from the book page). */
function OtherVersions({ book, film, onFilm }) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    let alive = true;
    adaptations(book)
      .then((list) => Promise.all(list.filter((f) => f.imdb !== film.imdb).slice(0, 12).map((f) => filmMeta(f).then((m) => ({ f, m }), () => null))))
      .then((r) => alive && setItems(r.filter((x) => x?.m.found).sort((a, b) => (b.m.year || 0) - (a.m.year || 0))))
      .catch(() => {});
    return () => (alive = false);
  }, [book.uid, film.imdb]);
  if (!items.length) return null;
  return (
    <section class="os-sec">
      <h4 class="os-h">Same story, other visions</h4>
      <div class="os-row">
        {items.map(({ f, m }) => (
          <button class="os-film" onClick={() => onFilm({ ...f, type: m.type, year: m.year || f.year }, m)}>
            <span class="os-poster">
              <img src={m.poster} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
            </span>
            <b>{m.name || f.title}</b>
            <small>{[m.type === 'series' ? 'Series' : 'Film', m.year].filter(Boolean).join(' · ')}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Same story, different visions: the book, then every version oldest first. */
function Timeline({ book, films, metas, onPick, onClose }) {
  const [tab, setTab] = useState('all');
  const of = (f) => metas[f.imdb] || {};
  const kind = (f) => (isRetelling(of(f).name || f.title, book.title) ? 'retell' : f.type === 'series' ? 'series' : 'movie');
  const rows = [...films].sort((a, b) => (a.year || 9999) - (b.year || 9999)).filter((f) => tab === 'all' || kind(f) === tab);
  const tabs = [['all', 'Timeline'], ['movie', 'Films'], ['series', 'Series'], ['retell', 'Retellings']].filter(([k]) => k === 'all' || films.some((f) => kind(f) === k));
  const first = films.map((f) => f.year).filter(Boolean).sort()[0];
  const last = films.map((f) => f.year).filter(Boolean).sort().pop();
  return (
    <div class="os-dim" onClick={onClose}>
      <div class="os-sheet" onClick={(e) => e.stopPropagation()}>
        <div class="os-grab" />
        <div class="os-eye">Same story, different visions</div>
        <h3 class="os-title">{book.title} on screen</h3>
        <p class="os-sub">
          {films.length} adaptations{first && last > first ? ` over ${last - first} years` : ''} · oldest to newest
        </p>
        <div class="os-seasons">
          {tabs.map(([k, label]) => (
            <button class={'pill small' + (tab === k ? ' active' : '')} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>
        <div class="os-tl">
          {tab === 'all' && (
            <div class="os-ti book">
              <span class="os-y">{book.year || book.published || ''}</span>
              <div>
                <b>{book.title}</b>
                <small>The book{book.author ? ` · ${book.author}` : ''}</small>
              </div>
            </div>
          )}
          {rows.map((f) => {
            const m = of(f);
            return (
              <button class="os-ti" onClick={() => onPick(f)}>
                <span class="os-y">{f.year || '—'}</span>
                {m.poster && <img src={m.poster} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />}
                <div>
                  <b>{m.name || f.title}</b>
                  <small>{[kind(f) === 'retell' ? 'Retelling' : f.type === 'series' ? 'Series' : 'Film', m.castList?.slice(0, 2).join(', '), m.rating && `IMDb ${m.rating}`].filter(Boolean).join(' · ')}</small>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
