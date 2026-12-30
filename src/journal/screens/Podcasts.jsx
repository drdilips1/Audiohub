import { useEffect, useRef, useState } from 'preact/hooks';
import { FeedGone, feedGone } from '../components/feed-gone.jsx';
import { Icon } from '../../components/icons.jsx';
import { toast, Empty, TopBar, AskButton } from '../components/common.jsx';
import { longPress } from '../components/book-actions.jsx';
import { JGallery, Frame } from '../components/journal-gallery.jsx';
import { useBackClose } from '../lib/nav.js';
import { getDetails } from '../sources/index.js';
import { useStore, progress, useStoreKey, useSelect, persisted } from '../../lib/store.js';
import { nav } from '../lib/nav.js';
import { fmtDuration } from '../../lib/format.js';
import * as player from '../lib/player.js';
import { usePlayer } from '../components/player-ui.jsx';
import * as pod from '../sources/podcasts.js';
import { downloads, canDownload, downloadBook } from '../lib/downloads.js';

const ago = (t) => {
  if (!t) return '';
  const d = Math.round((Date.now() - t) / 86400e3);
  return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 7 ? `${d} days ago` : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d > 300 ? 'numeric' : undefined });
};

// Episode filters: unplayed (show page), short, downloaded, started.
const FILTERS = [
  ['all', 'All'],
  ['short', 'Under 30 min'],
  ['downloaded', 'Downloaded'],
  ['started', 'Started'],
];
// Which episodes are started / finished: changes rarely, unlike the position saves every few seconds.
const progSig = (all) =>
  Object.entries(all || {})
    .filter(([, p]) => p && ((p.time || 0) > 0 || p.finished))
    .map(([k, p]) => (p.finished ? k + '!' : k))
    .join('|');

function passes(ep, f, dls, prog = progress.get()) {
  if (f === 'short') return ep.duration > 0 && ep.duration < 30 * 60;
  if (f === 'downloaded') return dls[ep.uid]?.status === 'done';
  if (f === 'started') return (prog[ep.uid]?.time || 0) > 0 && !prog[ep.uid]?.finished;
  if (f === 'unplayed') return !pod.isPlayed(ep);
  return true;
}
/** One "Filter & Sort" pill ("Unplayed · Newest"); tap it for the choices. */
function FilterSort({ value, onChange, oldest, onOrder, base = 'All' }) {
  const [open, setOpen] = useState(false);
  const label = value === 'all' ? base : FILTERS.find(([k]) => k === value)?.[1];
  return (
    <>
      <button class={'pill small pod-fs' + (open ? ' active' : '')} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="sliders" size={14} /> {label} · {oldest ? 'Oldest' : 'Newest'}
      </button>
      {open && (
        <div class="pod-fs-panel">
          <div class="chips ep-filters">
            {FILTERS.map(([k, l]) => (
              <button class={'pill small' + (value === k ? ' active' : '')} onClick={() => onChange(k)}>
                {k === 'all' ? base : l}
              </button>
            ))}
          </div>
          <div class="chips ep-filters">
            {[
              [false, 'Newest first'],
              [true, 'Oldest first'],
            ].map(([o, l]) => (
              <button class={'pill small' + (!!oldest === o ? ' active' : '')} onClick={() => onOrder(o)}>
                {l}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/** Per-show settings: own speed, skip the intro and the outro. */
function ShowSettings({ feedUrl }) {
  const prefs = useStore(pod.showPrefs)[feedUrl] || {};
  const set = (patch) => pod.setShowPref(feedUrl, patch);
  const secs = [0, 10, 20, 30, 45, 60, 90, 120];
  const label = (n) => (n ? (n < 60 ? `${n}s` : `${n / 60} min`) : 'Off');
  return (
    <div class="show-settings pad">
      <b>Speed for this show</b>
      <div class="chips">
        {[0, 1, 1.2, 1.3, 1.5, 1.75, 2].map((r) => (
          <button class={'pill small' + ((prefs.speed || 0) === r ? ' active' : '')} onClick={() => set({ speed: r })}>
            {r ? `${r}×` : 'Usual'}
          </button>
        ))}
      </div>
      <b>Skip the intro</b>
      <div class="chips">
        {secs.map((n) => (
          <button class={'pill small' + ((prefs.intro || 0) === n ? ' active' : '')} onClick={() => set({ intro: n })}>
            {label(n)}
          </button>
        ))}
      </div>
      <b>Skip the outro</b>
      <div class="chips">
        {secs.map((n) => (
          <button class={'pill small' + ((prefs.outro || 0) === n ? ' active' : '')} onClick={() => set({ outro: n })}>
            {label(n)}
          </button>
        ))}
      </div>
      {canDownload && (
        <>
          <b>Download new episodes by themselves</b>
          <div class="chips">
            {[0, 1, 3, 5, 10].map((n) => (
              <button
                class={'pill small' + ((prefs.autoDl || 0) === n ? ' active' : '')}
                onClick={() => {
                  set({ autoDl: n });
                  if (n) import('../lib/podauto.js').then((m) => m.autoDownload({ refresh: false }));
                }}
              >
                {n ? `Newest ${n}` : 'Off'}
              </button>
            ))}
          </div>
        </>
      )}
      <small class="muted">
        Applies to every episode of this show. The outro skip ends the episode early and moves on to Up Next. New episodes download on Wi-Fi when the app opens; played ones beyond the newest few
        are removed.
      </small>
    </div>
  );
}

export function playEpisode(ep, podcast) {
  nav.openOverlay('player');
  player.playBook(pod.asBook(ep, podcast));
}

/** One episode: tap plays one you've started (else opens its menu); Up next, Download and ⋯ on the row; hold for the menu too. */
export function EpisodeRow({ ep, podcast, showShow = false }) {
  const p = useStore(pod.podcasts);
  const prog = useStoreKey(progress, ep.uid);
  const dl = useStore(downloads)[ep.uid];
  const ps = usePlayer();
  const [menu, setMenu] = useState(false);
  const played = !!p.played[ep.uid] || !!prog?.finished;
  const queued = p.queue.some((q) => q.uid === ep.uid);
  const current = ps.book?.uid === ep.uid;
  const pct = prog && !prog.finished ? Math.round((prog.percent || 0) * 100) : 0;
  const left = ep.duration && prog && !prog.finished ? ep.duration - (prog.global || prog.time || 0) : 0;
  const art = ep.image || ep.podcast?.cover || podcast?.cover;
  const showName = ep.podcast?.title || ep.show || podcast?.title || '';
  const meta = [showShow && showName, ep.duration ? (left > 60 ? `${fmtDuration(left)} left` : fmtDuration(ep.duration)) : '', ago(ep.date), dl?.status === 'done' ? 'Downloaded' : dl?.status === 'downloading' ? 'Downloading…' : ''].filter(Boolean);
  const hold = longPress(() => ep, () => setMenu(true));
  const tap = () => (current ? nav.openOverlay('player') : pct > 0 ? playEpisode(ep, podcast) : setMenu(true));
  return (
    <div class={'ep ep2' + (played ? ' played' : '') + (current ? ' current' : '')}>
      <div class="ep-main" {...hold} onClick={tap}>
        {art ? <Thumb class="ep-art" src={art} size={120} /> : <div class="ep-art ep-art-ph">{showName[0] || '♪'}</div>}
        <div class="ep-text">
          <b>{ep.title}</b>
          <small>{meta.join(' · ')}</small>
          <div class="ep-tools" onClick={(e) => e.stopPropagation()}>
            <button class={'icon-btn' + (queued ? ' on' : '')} aria-label={queued ? 'In Up next — take it off' : 'Add to Up next'} onClick={() => (queued ? (pod.dequeue(ep.uid), toast('Taken off Up next')) : (pod.enqueue(ep, podcast || ep.podcast), toast('Added to Up next')))}>
              <Icon name={queued ? 'check' : 'list'} size={19} />
            </button>
            {canDownload && (
              <button
                class={'icon-btn' + (dl?.status === 'done' ? ' on' : '')}
                aria-label={dl?.status === 'done' ? 'Downloaded' : 'Download'}
                disabled={dl?.status === 'downloading' || dl?.status === 'done'}
                onClick={() =>
                  downloadBook(pod.asBook(ep, podcast || ep.podcast))
                    .then(() => toast('Episode downloaded'))
                    .catch((e) => toast(e.message))
                }
              >
                {dl?.status === 'downloading' ? <span class="spinner small" /> : <Icon name={dl?.status === 'done' ? 'check' : 'download'} size={19} />}
              </button>
            )}
            <button class="icon-btn" aria-label="More" onClick={() => setMenu(true)}>
              <Icon name="dots" size={19} />
            </button>
          </div>
        </div>
        <button
          class={'ep-ring' + (played ? ' done' : '')}
          aria-label={played ? 'Played — play again' : current && ps.playing ? 'Pause' : 'Play'}
          onClick={(e) => (e.stopPropagation(), current ? player.toggle() : playEpisode(ep, podcast))}
        >
          <svg viewBox="0 0 38 38" aria-hidden="true">
            <circle cx="19" cy="19" r="16" class="ep-ring-track" />
            {pct > 0 && <circle cx="19" cy="19" r="16" class="ep-ring-arc" pathLength="100" stroke-dasharray={`${pct} 100`} transform="rotate(-90 19 19)" />}
            {played && !current ? <path d="m13 19 4 4 8-9" class="ep-ring-tick" /> : current && ps.playing ? <path d="M14.5 13h3v12h-3zM20.5 13h3v12h-3z" class="ep-ring-fill" /> : <path d="M16 13v12l10-6z" class="ep-ring-fill" />}
          </svg>
        </button>
      </div>
      {menu && <EpisodeMenu ep={ep} podcast={podcast} close={() => setMenu(false)} />}
    </div>
  );
}

const showOf = (ep, podcast) => {
  const sh = podcast || ep.podcast;
  if (sh?.feedUrl) return sh;
  return { feedUrl: ep.feedUrl, title: ep.show || sh?.title || '', cover: ep.image || '' };
};

/** An episode's menu (⋯ or hold): taste, Play next, Mark played, the show, notes, share. */
function EpisodeMenu({ ep, podcast, close }) {
  const p = useStore(pod.podcasts);
  const vote = useStore(pod.episodeVotes)[ep.uid];
  useStoreKey(progress, ep.uid);
  const [full, setFull] = useState(false);
  useBackClose(true, close);
  const show = showOf(ep, podcast);
  const played = pod.isPlayed(ep);
  const subscribed = p.subs.some((x) => x.feedUrl === show.feedUrl);
  const art = ep.image || show.cover;
  const act = (fn) => () => (close(), fn());
  return (
    <div class="sheet-backdrop" onClick={close}>
      <div class="sheet book-actions ep-menu" onClick={(e) => e.stopPropagation()}>
        <div class="sheet-handle" />
        <div class="ba-book">
          {art ? <Thumb class="ep-art" src={art} size={120} /> : <div class="ep-art ep-art-ph">♪</div>}
          <span>
            <b>{ep.title}</b>
            {show.feedUrl && (
              <button class="ep-menu-show" onClick={act(() => nav.push('podcast', { show }))}>
                {show.title || 'The show'} ›
              </button>
            )}
          </span>
        </div>
        <div class="ba-taste">
          <button class={'pill small' + (vote === 1 ? ' active' : '')} onClick={() => pod.voteEpisode(ep, 1)}>
            Liked it
          </button>
          <button class={'pill small' + (vote === -1 ? ' active' : '')} onClick={() => pod.voteEpisode(ep, -1)}>
            Not for me
          </button>
        </div>
        <button class="menu-item" onClick={act(() => (pod.enqueue(ep, show, { next: true }), toast('Plays next')))}>
          <Icon name="next" size={18} /> Play next
        </button>
        <button class="menu-item" onClick={act(() => (pod.markPlayed(ep, !played), toast(played ? 'Marked unplayed' : 'Marked played')))}>
          <Icon name="check" size={18} /> {played ? 'Mark unplayed' : 'Mark played'}
        </button>
        {show.feedUrl && (
          <button class="menu-item" onClick={act(() => nav.push('podcast', { show }))}>
            <Icon name="podcast" size={18} /> Go to show
          </button>
        )}
        {ep.notes && (
          <button class="menu-item" onClick={() => setFull(!full)}>
            <Icon name="text" size={18} /> {full ? 'Shorter notes' : 'Show notes'}
          </button>
        )}
        <button class="menu-item" onClick={() => pod.shareEpisode(ep, show).then((r) => r === 'copied' && toast('Link copied'))}>
          <Icon name="external" size={18} /> Share episode
        </button>
        <button class="menu-item" onClick={act(() => (pod.voteEpisode(ep, 'no'), vote !== 'no' && toast('Hidden from new episodes')))}>
          <Icon name="close" size={18} /> {vote === 'no' ? 'Show in new episodes again' : 'Hide this episode'}
        </button>
        {subscribed && (
          <button
            class="menu-item danger"
            onClick={act(() => window.confirm(`Stop following ${show.title || 'this show'}?`) && (pod.unsubscribe(show.feedUrl), toast('Unsubscribed')))}
          >
            <Icon name="trash" size={18} /> Not interested in this show
          </button>
        )}
        {ep.notes && (
          <p class="ep-notes ep-menu-notes" onClick={() => setFull(!full)}>
            {full || ep.notes.length <= 280 ? ep.notes : ep.notes.slice(0, 280) + '…'}
          </p>
        )}
      </div>
    </div>
  );
}

/** Hold a show's cover: open it, mark all played, its settings, unsubscribe. */
function ShowMenu({ show, close }) {
  useBackClose(true, close);
  const act = (fn) => () => (close(), fn());
  return (
    <div class="sheet-backdrop" onClick={close}>
      <div class="sheet book-actions" onClick={(e) => e.stopPropagation()}>
        <div class="sheet-handle" />
        <div class="ba-book">
          {show.cover ? <Thumb class="ep-art" src={show.cover} size={120} /> : <div class="ep-art ep-art-ph">{show.title?.[0]}</div>}
          <span>
            <b>{show.title}</b>
            {show.author && <small>{show.author}</small>}
          </span>
        </div>
        <button class="menu-item" onClick={act(() => nav.push('podcast', { show }))}>
          <Icon name="podcast" size={18} /> Open show
        </button>
        <button class="menu-item" onClick={act(() => toast(pod.markAllPlayed(show.feedUrl) ? 'All episodes marked played' : 'Open the show once first, then try again'))}>
          <Icon name="check" size={18} /> Mark all played
        </button>
        <button class="menu-item" onClick={act(() => nav.push('podcast', { show, settings: true }))}>
          <Icon name="settings" size={18} /> Show settings
        </button>
        <button class="menu-item danger" onClick={act(() => window.confirm(`Unsubscribe from ${show.title}?`) && (pod.unsubscribe(show.feedUrl), toast('Unsubscribed')))}>
          <Icon name="trash" size={18} /> Unsubscribe
        </button>
      </div>
    </div>
  );
}

/** A show's cover in "Your shows": tap opens it, hold for its menu. */
function StripShow({ sh, n }) {
  const [menu, setMenu] = useState(false);
  return (
    <>
      <button class="pod-strip-show" {...longPress(() => sh, () => setMenu(true))} onClick={() => nav.push('podcast', { show: sh })}>
        {sh.cover ? <Thumb src={sh.cover} size={180} /> : <div class="show-ph">{sh.title?.[0]}</div>}
        {n > 0 && <span class="pod-new">{n > 9 ? '9+' : n}</span>}
        <small>{sh.title}</small>
      </button>
      {menu && <ShowMenu show={sh} close={() => setMenu(false)} />}
    </>
  );
}

/** A show you're part-way through: tap plays, the show's name opens the show. */
function ContinueCard({ x, ep, show }) {
  const play = () => {
    if (ep) return playEpisode(ep, ep.podcast);
    nav.openOverlay('player');
    player.openAndPlay(x.book, getDetails);
  };
  return (
    <div class="d-card pod-now">
      <button class="pod-now-art-btn" aria-label={`Play ${x.book.title}`} onClick={play}>
        {x.book.cover ? <Thumb class="pod-now-art" src={x.book.cover} size={300} /> : <div class="pod-now-art ep-art-ph">♪</div>}
      </button>
      <div class="pod-now-m">
        {show?.feedUrl ? (
          <button class="pod-now-show" onClick={() => nav.push('podcast', { show })}>
            Continue · {x.book.author}
          </button>
        ) : (
          <em>Continue · {x.book.author}</em>
        )}
        <button class="pod-now-title" onClick={play}>
          {x.book.title}
        </button>
        <div class="pod-now-foot">
          <div class="d-prog">
            <i style={{ width: `${Math.round((x.percent || 0) * 100)}%` }} />
          </div>
          <span>{x.total ? `${fmtDuration(Math.max(0, x.total - (x.global || x.time || 0)))} left` : ''}</span>
        </div>
      </div>
      <button class="d-play" aria-label="Play" onClick={play}>
        <Icon name="play" size={18} />
      </button>
    </div>
  );
}

const podTab = persisted('podTab', 'listen');
// New episodes: which ones and in what order (one Filter & Sort pill).
const podListOpts = persisted('podListOpts', { f: 'all', old: false });
const PTABS = [
  ['listen', 'Listen'],
  ['shows', 'Shows'],
  ['discover', 'Discover'],
];

// When an episode came out, in ms (feeds give a number; older saves a date text).
const epTime = (e) => (typeof e?.date === 'number' ? e.date : Date.parse(e?.date || '') || 0);

export function Podcasts() {
  const p = useStore(pod.podcasts);
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [latest, setLatest] = useState(null);
  const [charts, setCharts] = useState(null);
  const loadCharts = () => pod.top().then(setCharts).catch((e) => setCharts(Object.assign([], { error: e.message })));
  const [busy, setBusy] = useState(false);
  const fileRef = useRef();

  // New episodes across subscriptions (cached feeds first, then refreshed).
  useEffect(() => {
    if (!p.subs.length) return setLatest([]);
    let alive = true;
    // Saved episodes at once; feeds that are out of date update in the background.
    const saved = pod.cachedLatest();
    if (saved.length) setLatest(saved);
    pod.refreshAll().then((r) => {
      if (alive) setLatest(r);
      import('../lib/podauto.js').then((m) => m.autoDownload({ refresh: false }));
    });
    return () => (alive = false);
  }, [p.subs.length]);
  useEffect(() => {
    if (p.subs.length) return;
    loadCharts();
  }, [p.subs.length]);
  // Search: podcast names, or subscribe directly when a feed address is pasted.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2 || /^https?:\/\//i.test(term)) return setResults(null);
    let alive = true;
    const t = setTimeout(() => {
      setSearching(true);
      pod
        .search(term)
        .then((r) => alive && setResults(r))
        .catch((e) => alive && setResults(Object.assign([], { error: e.message })))
        .finally(() => alive && setSearching(false));
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);

  const isFeed = /^https?:\/\//i.test(q.trim());
  const listOpts = useStore(podListOpts);
  const epFilter = listOpts.f;
  const setEpFilter = (f) => podListOpts.set((o) => ({ ...o, f }));
  const dls = useStore(downloads);
  useSelect(progress, progSig);
  const prog = progress.get();
  useStore(pod.episodeVotes);
  const unplayedAll = (latest || []).filter((e) => !pod.isPlayed(e) && !pod.isHidden(e) && passes(e, epFilter, dls, prog));
  const unplayed = (listOpts.old ? unplayedAll.reverse() : unplayedAll).slice(0, 25);
  const picks = latest ? pod.recommendedEpisodes(latest, prog) : [];

  const tab = useStore(podTab);
  const [allQ, setAllQ] = useState(false);
  // New episodes per show (for the number on its artwork).
  const newBy = {};
  for (const e of (latest || []).filter((x) => !pod.isPlayed(x) && !pod.isHidden(x))) {
    const k = e.feedUrl || e.podcast?.feedUrl || '';
    if (k) newBy[k] = (newBy[k] || 0) + 1;
  }
  // Episodes you're part-way through: one card per show, the one you played last.
  const going = (() => {
    const seen = new Set();
    const out = [];
    const cur = Object.entries(prog)
      .filter(([, x]) => x?.book?.source === 'pod' && !x.finished && !x.hidden && (x.time || x.global || 0) > 30)
      .sort((x, y) => (y[1].updatedAt || 0) - (x[1].updatedAt || 0));
    for (const [uid, x] of cur) {
      const ep = (latest || []).find((e) => e.uid === uid) || pod.findEpisode(uid);
      const feedUrl = x.book.feedUrl || ep?.feedUrl || p.subs.find((s) => s.title === x.book.author)?.feedUrl || '';
      const key = feedUrl || x.book.author || uid;
      if (seen.has(key)) continue;
      seen.add(key);
      const show = p.subs.find((s) => s.feedUrl === feedUrl) || (feedUrl ? { feedUrl, title: x.book.author } : null);
      out.push({ uid, x, ep, show });
      if (out.length >= 4) break;
    }
    return out;
  })();
  const queueSecs = p.queue.reduce((t, e) => t + (e.duration || 0), 0);
  const [shortLen, setShortLen] = useState('20');
  const shortEps = (latest || [])
    .filter((e) => !pod.isPlayed(e) && !pod.isHidden(e) && e.duration > 0)
    .filter((e) => (shortLen === '20' ? e.duration < 20 * 60 : shortLen === '45' ? e.duration >= 20 * 60 && e.duration < 45 * 60 : e.duration >= 45 * 60))
    .slice(0, 6);
  useEffect(() => {
    if (tab !== 'discover' || (charts && !charts.error)) return;
    loadCharts();
  }, [tab]);
  // The journal heading (owner, 28 Dec — like Discover): a serif title, See all → beside it.
  const Head = ({ title, onMore, more = 'See all' }) => (
    <div class="jd-sec pod-jh">
      <h2>{title}</h2>
      {onMore && (
        <button class="link-btn" onClick={onMore}>
          {more} →
        </button>
      )}
    </div>
  );
  const opml = (
    <section class="d-sec pod-opml">
      <button class="pill small" disabled={busy} onClick={() => fileRef.current?.click()}>
        <Icon name="upload" size={14} /> Import from another app (OPML)
      </button>
      {p.subs.length > 0 && (
        <button
          class="pill small"
          onClick={() => {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([pod.exportOpml()], { type: 'text/x-opml' }));
            a.download = 'kathava-podcasts.opml';
            a.click();
          }}
        >
          <Icon name="download" size={14} /> Export OPML
        </button>
      )}
      <input
        ref={fileRef}
        type="file"
        accept=".opml,.xml,text/xml,text/x-opml"
        hidden
        onChange={async (e) => {
          const f = e.currentTarget.files?.[0];
          if (!f) return;
          setBusy(true);
          try {
            toast(await pod.importOpml(await f.text()));
          } catch (err) {
            toast(err.message);
          } finally {
            setBusy(false);
          }
        }}
      />
    </section>
  );

  return (
    <div class="screen podcasts pod2">
      {/* One search box, always there, with Ask inside — like Discover (the 🔍, chat and ↻ buttons
          went; pull down to refresh). */}
      <div class="search-box d-search">
        <Icon name="search" size={20} />
        <input value={q} placeholder="Search shows, or paste a feed link" onInput={(e) => setQ(e.currentTarget.value)} enterkeyhint="search" />
        {q ? (
          <button class="icon-btn" onClick={() => setQ('')} aria-label="Clear">
            <Icon name="close" size={18} />
          </button>
        ) : (
          <AskButton />
        )}
      </div>
      {isFeed && (
        <button class="btn ghost-wide" onClick={() => nav.push('podcast', { show: { feedUrl: q.trim(), title: '' } })}>
          <Icon name="search" size={16} /> Preview this feed
        </button>
      )}
      {searching && !results && <p class="muted pad">Searching…</p>}
      {results ? (
        <section class="d-sec">
          <Head title="Results" />
          <ShowGrid shows={results} />
          {!results.length && <p class="muted">{results.error || 'No podcasts found.'}</p>}
        </section>
      ) : (
        <>
          {/* One row of pills, like Discover (owner, 28 Dec). */}
          <div class="jd-pills pod-pills">
            {PTABS.map(([k, l]) => (
              <button class={'jd-tab' + (tab === k ? ' on' : '')} onClick={() => podTab.set(k)}>
                {l}
              </button>
            ))}
            {tab === 'discover' && (latest || []).length > 0 && (
              <label class="jd-pill">
                <select value={shortLen} aria-label="Episode length" onChange={(e) => setShortLen(e.currentTarget.value)}>
                  <option value="20">Under 20 min</option>
                  <option value="45">20–45 min</option>
                  <option value="long">45 min+</option>
                </select>
              </label>
            )}
          </div>

          {tab === 'listen' && (
            <>
              {going.length > 0 && (
                <section class="d-sec pod-going">
                  {going.map((g) => (
                    <ContinueCard key={g.uid} x={g.x} ep={g.ep} show={g.show} />
                  ))}
                </section>
              )}
              {p.subs.length > 0 && (
                <section class="d-sec">
                  <Head title="Your shows" onMore={() => podTab.set('shows')} />
                  <div class="pod-strip">
                    {p.subs.map((sh) => (
                      <StripShow key={sh.feedUrl} sh={sh} n={newBy[sh.feedUrl]} />
                    ))}
                  </div>
                </section>
              )}
              {p.queue.length > 0 && (
                <section class="d-sec">
                  <Head title="Up next" more={allQ ? 'Less' : 'See all'} onMore={p.queue.length > 3 ? () => setAllQ(!allQ) : null} />
                  <p class="d-note">
                    {p.queue.length} episode{p.queue.length === 1 ? '' : 's'}
                    {queueSecs ? ` · ${fmtDuration(queueSecs)}` : ''}
                  </p>
                  <div class="d-card pod-list">
                    {p.queue.slice(0, allQ ? 30 : 3).map((ep) => (
                      <EpisodeRow ep={ep} showShow />
                    ))}
                  </div>
                </section>
              )}
              {p.subs.length > 0 ? (
                <section class="d-sec">
                  <Head title="New episodes" />
                  <FilterSort value={epFilter} onChange={setEpFilter} oldest={listOpts.old} onOrder={(old) => podListOpts.set((o) => ({ ...o, old }))} base="Unplayed" />
                  {latest === null ? (
                    <p class="muted">
                      <span class="spinner small" /> Checking your podcasts…
                    </p>
                  ) : unplayed.length ? (
                    <div class="d-card pod-list">
                      {unplayed.map((ep, k) => {
                        const week = Date.now() - epTime(ep) < 7 * 864e5;
                        const prevWeek = k > 0 && Date.now() - epTime(unplayed[k - 1]) < 7 * 864e5;
                        return (
                          <>
                            {(k === 0 || week !== prevWeek) && <div class="pod-day">{week ? 'This week' : 'Earlier'}</div>}
                            <EpisodeRow ep={ep} podcast={ep.podcast} showShow />
                          </>
                        );
                      })}
                    </div>
                  ) : (
                    <p class="muted">{epFilter === 'all' ? "You're all caught up." : 'Nothing new matches this filter.'}</p>
                  )}
                </section>
              ) : (
                <section class="d-sec">
                  <Empty icon="headphones" title="Find your podcasts">
                    Tap the search icon, paste a feed link, or import from another app (Shows tab).
                  </Empty>
                  <button class="btn ghost-wide" onClick={() => podTab.set('discover')}>
                    <Icon name="compass" size={16} /> See top podcasts
                  </button>
                </section>
              )}
            </>
          )}

          {tab === 'shows' && (
            <>
              <section class="d-sec">
                <Head title={`Your shows${p.subs.length ? ` · ${p.subs.length}` : ''}`} />
                {p.subs.length ? <ShowGrid shows={p.subs} small /> : <p class="muted">No shows yet — search for one, or import from another app below.</p>}
              </section>
              {opml}
            </>
          )}

          {tab === 'discover' && (
            <>
              {picks.length > 0 && (
                <section class="d-sec">
                  <Head title="Recommended episodes" />
                  <JGallery
                    items={picks.slice(0, 12)}
                    keyOf={(ep) => ep.guid || ep.url || ep.title}
                    tile={(ep, wide) => (
                      <button class={wide ? 'jg-wide' : 'jg-tall sq'} onClick={() => playEpisode(ep, ep.podcast)}>
                        <Frame src={pod.thumbUrl(ep.image || ep.podcast?.cover || '', wide ? 640 : 320)} shape={wide ? 16 / 9 : 1} />
                        {wide && <span class="jg-caps">{[ep.podcast?.title || ep.show, ep.duration && fmtDuration(ep.duration)].filter(Boolean).join(' · ')}</span>}
                        <span class={wide ? 'jg-title' : 'jg-name'}>{ep.title}</span>
                        {wide ? <span class="jg-blurb">{ep.why || ''}</span> : <span class="jg-sub">{[ep.podcast?.title || ep.show, ep.duration && fmtDuration(ep.duration)].filter(Boolean).join(' · ')}</span>}
                      </button>
                    )}
                  />
                </section>
              )}
              {(latest || []).length > 0 && (
                <section class="d-sec">
                  <Head title={shortLen === '20' ? 'Short listens' : shortLen === '45' ? 'A commute’s worth' : 'Long listens'} />
                  {shortEps.length ? shortEps.map((ep) => <EpisodeRow ep={ep} podcast={ep.podcast} showShow />) : <p class="muted">Nothing new that length in your shows.</p>}
                </section>
              )}
              <section class="d-sec">
                <Head title="Top podcasts" />
                {charts === null ? (
                  <p class="muted">Loading…</p>
                ) : charts.length ? (
                  <ShowGallery shows={charts} />
                ) : (
                  <p class="muted">
                    {charts.error || 'No top podcasts right now.'}{' '}
                    <button class="link-btn" onClick={() => (setCharts(null), loadCharts())}>
                      Try again
                    </button>
                  </p>
                )}
              </section>
            </>
          )}
        </>
      )}
      <div class="footer-space" />
    </div>
  );
}

export function Thumb({ src, size = 200, class: cls = '' }) {
  const [broken, setBroken] = useState(false);
  const small = pod.thumbUrl(src, size);
  return <img class={cls} src={broken ? src : small} alt="" loading="lazy" decoding="async" onError={() => small !== src && !broken && setBroken(true)} />;
}

/** Shows as the journal gallery: one wide, then two, then three (square covers). */
export function ShowGallery({ shows }) {
  return (
    <JGallery
      items={shows}
      keyOf={(s) => s.feedUrl || s.id || s.title}
      tile={(s, wide) => (
        <button class={wide ? 'jg-wide' : 'jg-tall sq'} onClick={() => nav.push('podcast', { show: s })}>
          <Frame src={s.cover ? pod.thumbUrl(s.cover, wide ? 640 : 320) : ''} shape={wide ? 16 / 9 : 1} />
          {wide && <span class="jg-caps">{[s.genre, s.author].filter(Boolean).join(' · ') || 'Podcast'}</span>}
          <span class={wide ? 'jg-title' : 'jg-name'}>{s.title}</span>
          {wide ? <span class="jg-blurb">{String(s.description || '').replace(/<[^>]+>/g, ' ')}</span> : <span class="jg-sub">{s.author}</span>}
        </button>
      )}
    />
  );
}

export function ShowGrid({ shows, small }) {
  return (
    <div class={'show-grid' + (small ? ' small' : '')}>
      {shows.map((s) => (
        <button class="show-card" onClick={() => nav.push('podcast', { show: s })}>
          {s.cover ? <Thumb src={s.cover} size={small ? 160 : 240} /> : <div class="show-ph">{s.title?.[0]}</div>}
          <b>{s.title}</b>
          {!small && <small>{s.author}</small>}
        </button>
      ))}
    </div>
  );
}

/** A show: subscribe, description, all episodes. */
export function Podcast({ show, settings: openSettings = false }) {
  const p = useStore(pod.podcasts);
  const [feed, setFeed] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('all');
  const prefs = useStore(pod.showPrefs)[show.feedUrl] || {};
  const subscribed = p.subs.some((s) => s.feedUrl === show.feedUrl);
  useEffect(() => {
    let alive = true;
    pod
      .loadFeed(show.feedUrl)
      .then((f) => alive && setFeed(f))
      .catch((e) => alive && setError(e.message));
    return () => (alive = false);
  }, [show.feedUrl]);
  const info = { ...show, ...(feed?.podcast || {}) };
  const dls = useStore(downloads);
  useSelect(progress, progSig);
  const prog = progress.get();
  const [shown, setShown] = useState(40);
  const [showSet, setShowSet] = useState(openSettings);
  const hasPrefs = !!(prefs.speed || prefs.intro || prefs.outro || prefs.autoDl);
  // Newest / oldest first, played ones hidden, and the next one plays by itself: kept per show.
  const hidePlayed = !prefs.showPlayed;
  useStore(pod.podcasts);
  const all = (feed?.episodes || []).filter((e) => passes(e, filter, dls, prog) && (!hidePlayed || !pod.isPlayed(e)));
  const eps = prefs.oldest ? [...all].reverse() : all;
  const playedOut = hidePlayed && !eps.length && (feed?.episodes || []).some((e) => passes(e, filter, dls, prog));
  return (
    <div class="screen podcast">
      <TopBar title={info.title} />
      <div class="pod-hero">
        {info.cover && <Thumb src={info.cover} size={400} />}
        <div>
          <h2>{info.title}</h2>
          <p class="muted">{[info.author, feed?.episodes?.length ? `${feed.episodes.length}${feed.episodes.length >= 120 ? '+' : ''} episodes` : ''].filter(Boolean).join(' · ')}</p>
          <div class="pod-hero-btns">
          <button
            class={'btn ' + (subscribed ? 'outline' : 'primary')}
            disabled={busy}
            onClick={async () => {
              if (subscribed) return pod.unsubscribe(show.feedUrl);
              setBusy(true);
              try {
                toast(`Subscribed to ${await pod.subscribe(show)}`);
              } catch (e) {
                toast(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? <span class="spinner small" /> : <Icon name={subscribed ? 'check' : 'plus'} size={16} />} {subscribed ? 'Subscribed' : 'Subscribe'}
          </button>
          <button class={'icon-btn pod-gear' + (hasPrefs || showSet ? ' on' : '')} aria-label="Show settings" aria-expanded={showSet} onClick={() => setShowSet(!showSet)}>
            <Icon name="settings" size={18} />
          </button>
          </div>
        </div>
      </div>
      {showSet && <ShowSettings feedUrl={show.feedUrl} />}
      {info.description && <p class="pad pod-desc">{info.description.slice(0, 600)}</p>}
      <div class="pad-x pod2 pod-show-opts">
        <div class="pod-show-row">
          <FilterSort value={filter} onChange={setFilter} oldest={prefs.oldest} onOrder={(o) => pod.setShowPref(show.feedUrl, { oldest: o })} />
          <label class="pod-check">
            <input type="checkbox" checked={hidePlayed} onChange={(e) => pod.setShowPref(show.feedUrl, { showPlayed: !e.currentTarget.checked })} /> Hide played
          </label>
        </div>
        <label class="pod-check">
          <input type="checkbox" checked={!prefs.noAutoNext} onChange={(e) => pod.setShowPref(show.feedUrl, { noAutoNext: !e.currentTarget.checked })} /> Play the next episode when one ends
        </label>
      </div>
      <section class="pad">
        {error ? (
          feedGone(error) ? (
            <FeedGone show={info} subscribed={subscribed} />
          ) : (
            <p class="err">{/feed|xml|parse/i.test(error) ? "That link isn't a podcast feed (RSS). Check it's the feed address, not the show's web page." : error}</p>
          )
        ) : !feed ? (
          <p class="muted">
            <span class="spinner small" /> Loading episodes…
          </p>
        ) : eps.length ? (
          <>
            {eps.slice(0, shown).map((ep) => (
              <EpisodeRow ep={ep} podcast={info} />
            ))}
            {eps.length > shown && (
              <button class="btn ghost-wide" onClick={() => setShown(shown + 60)}>
                Show more ({eps.length - shown})
              </button>
            )}
          </>
        ) : (
          <p class="muted">{playedOut ? "You've played them all — untick Hide played to see them." : 'No episodes match this filter.'}</p>
        )}
      </section>
      <div class="footer-space" />
    </div>
  );
}
