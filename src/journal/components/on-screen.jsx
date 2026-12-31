// Book page → "On screen" (owner, 31 Dec): the films and series based on the book, from your movie
// add-on, played inside the app. ▶ on a poster plays the best ready copy; a tap on the poster lists
// the copies (and a series' episodes) to pick from. Shared by both looks (lib/onscreen.js does the work).
import { useEffect, useState } from 'preact/hooks';
import { canWatch, adaptations, filmMeta, movieAddons, streamsFor, watch, filmPlaces } from '../lib/onscreen.js';
import { useStore } from '../../lib/store.js';

const say = (t) => window.dispatchEvent(new CustomEvent('inkwell-toast', { detail: t }));
const mins = (r) => {
  const m = String(r || '').match(/(\d+)\s*min/);
  if (!m) return r || '';
  const n = +m[1];
  return n >= 60 ? `${Math.floor(n / 60)}h ${n % 60 ? `${n % 60}m` : ''}`.trim() : `${n}m`;
};

export function OnScreen({ book }) {
  const [films, setFilms] = useState(null);
  const [metas, setMetas] = useState({});
  const [open, setOpen] = useState(null); // { film, meta }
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
      <div class="os-eye">On screen</div>
      <h3 class="os-title">Watch the adaptations</h3>
      <p class="os-sub">{haveAddon ? 'Films and series based on this book' : 'Add your movie add-on (the one you use in Dipash) in Settings → Add-ons to watch these here'}</p>
      <div class="os-row">
        {shown.map((f) => {
          const m = metas[f.imdb];
          const tag = `${f.type === 'series' ? 'Series' : 'Film'}${f.year ? ` · ${f.year}` : ''}`;
          return (
            <div class="os-film" key={f.imdb}>
              <div class="os-poster" role="button" onClick={() => (haveAddon ? setOpen({ film: f, meta: m }) : say('Add your movie add-on in Settings → Add-ons first'))}>
                {m?.poster ? <img src={m.poster} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <span class="os-ph">{f.title}</span>}
                <span class="os-tag">{tag}</span>
                {haveAddon && f.type === 'movie' && (
                  <button
                    class="os-play"
                    aria-label={`Play ${f.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpen({ film: f, meta: m });
                    }}
                  >
                    ▶
                  </button>
                )}
              </div>
              <b>{m?.name || f.title}</b>
              <small>{[m?.cast, mins(m?.runtime)].filter(Boolean).join(' · ')}</small>
            </div>
          );
        })}
      </div>
      {open && <WatchSheet {...open} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** The copies of a film (or the episodes of a series, then their copies); the best one can start by itself. */
function WatchSheet({ film, meta, onClose }) {
  const places = useStore(filmPlaces);
  const [ep, setEp] = useState(null); // a series' episode picked
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState('');
  const [playing, setPlaying] = useState(null);
  const isSeries = film.type === 'series';
  const target = isSeries ? ep : { id: film.imdb, label: '' };
  const name = meta?.name || film.title;
  useEffect(() => {
    if (!target) return;
    let alive = true;
    let started = false;
    setList(null);
    // Plays by itself (owner, 31 Dec): the first choice as soon as it's in, else the best ready copy once all add-ons answered.
    const tryAuto = (ranked, all) => {
      if (started || !ranked[0]?.d.ready || !(all || ranked[0].top)) return;
      started = true;
      play(ranked[0]);
    };
    streamsFor(isSeries ? 'series' : 'movie', target.id, (r) => alive && (setList(r), tryAuto(r, false))).then((r) => {
      if (!alive) return;
      setList(r);
      tryAuto(r, true);
      if (!r.length) say('Your add-on has no copies of this right now');
      else if (!started && !r[0].d.ready) say('No ready copy — pick one and your debrid service fetches it');
    });
    return () => (alive = false);
  }, [target?.id]);
  const play = async (x) => {
    setBusy(x.s.url ? 'Opening…' : 'Getting it from your debrid service…');
    try {
      const sub = [film.year, x.d.quality, x.d.where || x.s.addon].filter(Boolean).join(' · ');
      setPlaying(x.s);
      await watch(x.s, { id: target.id, title: isSeries ? `${name} · S${ep.season} E${ep.episode}` : name, sub }, (msg) => setBusy(msg));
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
                  <button class="os-st" onClick={() => setEp(v)}>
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
