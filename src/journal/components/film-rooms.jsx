// Films away from the book page (owner, 31 Dec, "build all"): the Watchroom (Library) — Carry on, Want to
// watch, Watched, and films of the books you've read — and "Books behind the films" (Discover).
// Android full edition only; loaded on demand (lazy) so the store edition never carries it.
import { useEffect, useState } from 'preact/hooks';
import { TopBar, Cover } from './common.jsx';
import { FilmSheets, quickPlay } from './on-screen.jsx';
import { canWatch, filmPlaces, filmList, adaptations, filmMeta, yourBooks, booksBehindFilms, behindBook } from '../lib/onscreen.js';
import { useStore, progress } from '../../lib/store.js';
import { firstCover } from '../lib/meta.js';
import { nav } from '../lib/nav.js';

const left = (p) => {
  const m = Math.max(0, Math.round(((p.dur || 0) - (p.pos || 0)) / 60));
  return p.dur ? `${m} min left` : `Stopped at ${Math.round((p.pos || 0) / 60)} min`;
};

/** Library → the card that opens the Watchroom (only with something in it). */
export function WatchroomEntry() {
  const places = useStore(filmPlaces);
  const list = useStore(filmList);
  if (!canWatch()) return null;
  const going = Object.values(places).filter((p) => p.film && p.pos > 30 && !p.done).length;
  const want = Object.values(list).filter((x) => x.want).length;
  return (
    <button class="wr-entry" onClick={() => nav.push('watchroom')}>
      <span class="wr-ico">🎬</span>
      <span class="wr-txt">
        <b>Watchroom</b>
        <small>{going || want ? [going && `${going} to carry on`, want && `${want} to watch`].filter(Boolean).join(' · ') : 'Films and series of your books'}</small>
      </span>
      <span class="wr-go">›</span>
    </button>
  );
}

function Row({ film, line, pct, onClick }) {
  return (
    <button class="wr-row" onClick={onClick}>
      <img src={film.poster} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
      <span class="wr-m">
        <b>{film.title}</b>
        <small>{line}</small>
        {pct > 0 && (
          <span class="wr-bar">
            <i style={{ width: `${Math.min(100, pct)}%` }} />
          </span>
        )}
      </span>
      <span class="wr-play">▶</span>
    </button>
  );
}

export function Watchroom() {
  const places = useStore(filmPlaces);
  const list = useStore(filmList);
  const prog = useStore(progress);
  const [tab, setTab] = useState('going');
  const [open, setOpen] = useState(null);
  const [after, setAfter] = useState(null);
  // Films of the books you've read / are reading: from the same lookup as the book page (kept 30 days).
  useEffect(() => {
    let alive = true;
    (async () => {
      const out = [];
      for (const y of yourBooks(prog, 10)) {
        const films = await adaptations(y.book).catch(() => []);
        const f = films.find((x) => x.type === 'movie') || films[0];
        if (!f) continue;
        const m = await filmMeta(f).catch(() => null);
        if (!m?.found) continue;
        out.push({ ...y, film: { imdb: f.imdb, type: m.type, title: m.name, year: m.year, poster: m.poster }, rating: m.rating });
        if (alive) setAfter([...out]);
      }
      if (alive) setAfter(out);
    })();
    return () => (alive = false);
  }, []);
  const going = Object.entries(places)
    .filter(([, p]) => p.film && p.pos > 30 && !p.done)
    .sort((a, b) => b[1].at - a[1].at);
  const want = Object.values(list).filter((x) => x.want).sort((a, b) => b.at - a.at);
  const watched = Object.values(list).filter((x) => x.watched).sort((a, b) => b.at - a.at);
  const tabs = [
    ['going', 'Carry on', going.length],
    ['want', 'Want to watch', want.length],
    ['watched', 'Watched', watched.length],
  ];
  const details = (film, book) => setOpen({ kind: 'details', film, book });
  return (
    <div class="screen watchroom">
      <TopBar title="Watchroom" ask={false} />
      <div class="pad">
        <p class="os-sub">Films and series of your books</p>
        <div class="os-seasons">
          {tabs.map(([k, label, n]) => (
            <button class={'pill small' + (tab === k ? ' active' : '')} onClick={() => setTab(k)}>
              {label}
              {n ? ` · ${n}` : ''}
            </button>
          ))}
        </div>
        {tab === 'going' &&
          (going.length ? (
            going.map(([id, p]) => (
              <Row
                key={id}
                film={p.film}
                line={[p.ep ? `S${p.ep.season} E${p.ep.episode}` : '', left(p), p.film.year].filter(Boolean).join(' · ')}
                pct={p.dur ? (p.pos / p.dur) * 100 : 0}
                onClick={() => quickPlay({ film: p.film, ep: p.ep, book: p.book })}
              />
            ))
          ) : (
            <p class="os-sub wr-empty">Nothing half-watched. Films you stop part-way show here.</p>
          ))}
        {tab === 'want' &&
          (want.length ? (
            want.map((x) => <Row key={x.film.imdb} film={x.film} line={[x.film.year, x.book?.title && `Book: ${x.book.title}`].filter(Boolean).join(' · ')} onClick={() => details(x.film, x.book)} />)
          ) : (
            <p class="os-sub wr-empty">Tap “＋ Want to watch” on a film to keep it here.</p>
          ))}
        {tab === 'watched' &&
          (watched.length ? (
            watched.map((x) => <Row key={x.film.imdb} film={x.film} line={[x.film.year, x.book?.title && `Book: ${x.book.title}`].filter(Boolean).join(' · ')} onClick={() => details(x.film, x.book)} />)
          ) : (
            <p class="os-sub wr-empty">Films you watch to the end (or mark) show here.</p>
          ))}
        {after?.length > 0 && (
          <>
            <div class="os-eye wr-after">After your books</div>
            <p class="os-sub">You read the book — here's the film</p>
            {after.map((x) => (
              <Row
                key={x.film.imdb}
                film={x.film}
                line={[x.finished ? `You read ${x.book.title}` : `You're ${x.kind === 'audio' ? 'listening to' : 'reading'} it`, x.film.year, x.rating && `IMDb ${x.rating}`].filter(Boolean).join(' · ')}
                onClick={() => details(x.film, x.book)}
              />
            ))}
          </>
        )}
        {after === null && <p class="os-sub">Looking for films of your books…</p>}
      </div>
      {open && <FilmSheets open={open} setOpen={setOpen} book={open.book} />}
      <div class="footer-space" />
    </div>
  );
}

/** Discover → "Books behind the films": known films, each with the book it came from. Tap → the book page. */
export function BooksBehindFilms() {
  const [list, setList] = useState(null);
  const [covers, setCovers] = useState({});
  useEffect(() => {
    if (!canWatch()) return;
    let alive = true;
    booksBehindFilms()
      .then((l) => {
        if (!alive) return;
        const day = Math.floor(Date.now() / 864e5);
        // Popular-now first, the rest turned a little each day so the row changes.
        const pick = [...l.slice(0, 4), ...l.slice(4).sort((a, b) => ((a.imdb.charCodeAt(4) + day) % 7) - ((b.imdb.charCodeAt(4) + day) % 7))].slice(0, 12);
        setList(pick);
        (async () => {
          for (const x of pick) {
            const c = await firstCover({ title: x.title, author: x.author }).catch(() => '');
            if (!alive) return;
            if (c) setCovers((all) => ({ ...all, [x.imdb]: c }));
          }
        })();
      })
      .catch(() => alive && setList([]));
    return () => (alive = false);
  }, []);
  if (!canWatch() || !list?.length) return null;
  return (
    <section class="pad bbf">
      <div class="os-eye">On screen</div>
      <h3 class="os-title">Books behind the films</h3>
      <p class="os-sub">Loved the film? Here's where it started</p>
      <div class="os-row bbf-row">
        {list.map((x) => {
          const book = behindBook({ ...x, cover: covers[x.imdb] || '' });
          return (
            <button class="bbf-pair" key={x.imdb} onClick={() => nav.push('book', { book })}>
              <span class="bbf-pp">
                <img class="bbf-f" src={`https://images.metahub.space/poster/medium/${x.imdb}/img`} alt="" loading="lazy" />
                <span class="bbf-k">{covers[x.imdb] ? <img src={covers[x.imdb]} alt="" /> : <Cover book={book} />}</span>
              </span>
              <b>{x.film || x.title}</b>
              <small>
                Book: {x.author}
                {x.year ? ` · ${x.year}` : ''}
              </small>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Films and episodes you're part-way through (one per film, newest first) — for Home's Continue. */
function filmsGoing(places) {
  const seen = new Set();
  return Object.entries(places)
    .filter(([, p]) => p.film && p.pos > 30 && !p.done && !(p.dur && p.pos / p.dur > 0.95))
    .sort((a, b) => (b[1].at || 0) - (a[1].at || 0))
    .filter(([, p]) => !seen.has(p.film.imdb) && seen.add(p.film.imdb))
    .slice(0, 4);
}
const epText = (p) => (p.ep ? `S${p.ep.season} E${p.ep.episode} · ` : '') + left(p);

/** Journal Home → "Where you left off": your films sit in the same row as your books (owner, 31 Dec). */
export function FilmContinueCards() {
  const places = useStore(filmPlaces);
  if (!canWatch()) return null;
  return filmsGoing(places).map(([id, p]) => (
    <div key={id} class="jr-cc jr-cc-film" role="button" onClick={() => quickPlay({ film: p.film, ep: p.ep, book: p.book })}>
      <span class="cover jr-film-poster">{p.film.poster && <img src={p.film.poster} alt="" loading="lazy" />}</span>
      <div class="jr-cc-text">
        <b>{p.film.title}</b>
        <span class="jr-caps">{[p.film.year, p.ep ? 'Series' : 'Film'].filter(Boolean).join(' · ')}</span>
        <i class="jr-prog">
          <i style={{ width: `${p.dur ? Math.round((p.pos / p.dur) * 100) : 0}%` }} />
        </i>
        <small>{epText(p)}</small>
      </div>
    </div>
  ));
}

/** Classic Home → the Continue card: a slim line for the film or episode you stopped part-way. */
export function FilmContinueLine() {
  const places = useStore(filmPlaces);
  if (!canWatch()) return null;
  const top = filmsGoing(places)[0];
  if (!top) return null;
  const [, p] = top;
  const play = (e) => (e.stopPropagation(), quickPlay({ film: p.film, ep: p.ep, book: p.book }));
  return (
    <div class="cb-line film-line" role="button" onClick={play}>
      <span class="cb-cover film-line-poster">{p.film.poster && <img src={p.film.poster} alt="" loading="lazy" />}</span>
      <div class="cb-text">
        <span>
          Carry on watching <b>{p.film.title}</b>
        </span>
        <small>{epText(p)}</small>
      </div>
      <button class="pill small active cb-play" aria-label="Carry on watching" onClick={play}>
        ▶
      </button>
    </div>
  );
}
