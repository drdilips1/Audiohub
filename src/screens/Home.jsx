import { seenNow } from '../lib/seen.js';
import { BgImage } from '../components/bg-image.jsx';
import { rankForYou, profile, knownTitles, scoreBook } from '../lib/taste.js';
import { canonForYou, homePicks } from '../lib/toplists.js';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Row, BookCard, withMeta } from '../components/common.jsx';
import { heroWindow, HERO_POOL } from '../lib/heroset.js';
import { useTileRating, HOME_MIN_STARS } from '../lib/ratings.js';
import { openExternal } from '../sources/summaries.js';
import { useMeta } from '../lib/meta.js';
import { useLocalCover } from '../sources/local.js';
import { picksForYou } from '../lib/bookseller.js';
import { recOld, noteRecShown } from '../lib/recseen.js';
import { mainTitle } from '../lib/match.js';
import { Icon } from '../components/icons.jsx';
import { ia, gb, ol, absSrc, addonSrc, cloud, localSrc, hc, gr, enabled, sourceOrder, sourceRank } from '../sources/index.js';
import { Fragment } from 'preact';
import { sameWork } from '../lib/works.js';
import { FollowRow } from '../components/follow-row.jsx';
import { downloads } from '../lib/downloads.js';
import { progress, settings, addons, abs, debrid, hardcover, goodreads, useStore, persisted, library, toggleLibrary, hideFromContinue } from '../lib/store.js';
import { greeting, firstName, fmtDuration, hiResCover } from '../lib/format.js';
import { MORE, moreConnected, moreLibrary } from '../sources/moredebrid.js';

/** AllDebrid, Premiumize, Debrid-Link — the ones connected and switched on: [[provider, info]]. */
const moreServices = () => Object.entries(MORE).filter(([p, m]) => moreConnected(p) && enabled(m.source));
import { useSquareCover } from '../lib/meta.js';
import { UpNextRow, PlanRow } from '../components/up-next.jsx';
import { account } from '../lib/sync.js';
import { nav, useBackClose } from '../lib/nav.js';
import { GENRES } from './genres.js';
import { tasteShelves, moreLike } from '../lib/shelves.js';
import { HINDI_ALL } from './hindi.js';
import { audible, realBook, worthy } from '../sources/catalogs.js';
import { waitlist, cancel, playNow } from '../lib/waitlist.js';
import { toast, Cover } from '../components/common.jsx';
import { getDetails } from '../sources/index.js';
import * as player from '../lib/player.js';
import { comeBackTo, comeBackDismissed, wantRecap, awayText } from '../lib/resurrect.js';
import { bookmarks } from '../lib/store.js';
import { STORE, neutral } from '../lib/edition.js';
import { StoreWelcome } from '../components/store-welcome.jsx';

// Store edition: no service named — a cloud row is "Your cloud".
const cloudName = (n) => (STORE ? 'cloud' : n);
// Store edition Home: your server and the phone first, free audiobooks, then addons / anything you brought.
const storeOrder = () => ['abs', 'loc', 'free', ...sourceOrder().filter((k) => k !== 'abs' && k !== 'loc')];
import { playHistory } from '../lib/history.js';
import { pickForNow, slotWords, slotNow, dayKey } from '../lib/timeofday.js';
import { aiOn, aiReady } from '../lib/ai.js';
import { rollTheme, previousLook } from '../lib/theme.js';
import { FilmContinueLine } from '../components/film-lazy.jsx';
import { BooksBehindFilms } from '../components/film-lazy.jsx';

// Picks for the banner: the user's own services first; free classics only as a fallback.
// Shows the last banner instantly, then merges each service as it answers
// (a slow service never holds the others back).
const heroCache = persisted('heroCache', { items: [] });
// Forget the last banner (e.g. after "Show music too" is turned off, so a song picked earlier doesn't stay on it).
export const forgetHero = () => heroCache.set({ items: [] });
// Books the banner has actually shown, and when (a few days kept): it brings new ones first,
// and a book seen recently goes to the back.
const heroSeen = persisted('heroSeen', {}, { delay: 2000 }); // uid -> when last on screen
const HERO_FORGET = 4 * 864e5;
function markHeroSeen(uid) {
  if (!uid) return;
  heroSeen.set((m) => {
    const now = Date.now();
    const next = {};
    for (const [k, t] of Object.entries(m)) if (now - t < HERO_FORGET) next[k] = t;
    next[uid] = now;
    return next;
  });
}

// Recommendations lead the banner: picks from your taste (AI with a free key,
// otherwise Audible's "listeners also enjoyed")
// and highly rated bestsellers you don't own; your own services follow.
const ownedTitles = () => {
  const t = new Set();
  for (const b of Object.values(library.get())) if (b?.title) t.add(mainTitle(b.title).toLowerCase());
  for (const p of Object.values(progress.get())) if (p?.book?.title) t.add(mainTitle(p.book.title).toLowerCase());
  return t;
};
export const notOwned = (list) => {
  const owned = ownedTitles();
  return (list || []).filter((b) => b?.title && realBook(b) && !owned.has(mainTitle(b.title).toLowerCase()));
};
// The best non-fiction overall — not your topics (owner, 28 Dec: "it just needs to be top ranked in
// non-fiction"). Best sellers of every non-fiction category, only well-rated non-fiction, ranked by
// stars steadied by how many rated (a few 5★ ratings don't beat thousands of 4.7★). Once a session.
let topNF = null;
export function topNonFiction() {
  topNF ||= Promise.all(GENRES.filter((g) => g.au).map((g) => audible.genre(g.au).catch(() => [])))
    .then((lists) => {
      const seen = new Set();
      const all = lists.flat().filter((b) => realBook(b) && !isFiction(b) && worthy(b) && !seen.has(mainTitle(b.title).toLowerCase()) && seen.add(mainTitle(b.title).toLowerCase()));
      const score = (b) => ((b.rating * b.ratings + 4.2 * 300) / (b.ratings + 300)) * Math.log10(b.ratings + 10);
      const out = all.sort((a, b) => score(b) - score(a)).map(({ rank, ...b }) => b);
      if (!out.length) topNF = null; // try again next time
      return out;
    })
    .catch(() => ((topNF = null), []));
  return topNF;
}
async function topRated() {
  return notOwned(await topNonFiction()).filter((b) => b.rating >= 4.5 && b.ratings >= 200).slice(0, 30);
}

// Store-style rows, non-fiction in your taste: your top categories (from what you listen to,
// save and rate), Psychology / Science / History until the app knows you better.
const FICTION = /fiction|romance|fantasy|thriller|mystery|suspense|horror|teen|young adult|children|erotica|sci-fi|science fiction|litrpg|graphic novel|comics/i;
const isFiction = (b) => (b.genres || []).some((g) => FICTION.test(g) && !/non-?fiction/i.test(g));
// Settings → Your taste → Fiction too: novels stay in.
const nonFiction = (list) => (settings.get().tasteFiction ? list || [] : (list || []).filter((b) => !isFiction(b)));
const DEFAULT_TOPICS = ['Psychology & Human Behavior', 'Science & Biology', 'History & Civilization'];
/** The topics the app learned from what you listen to, save and rate (up to `n`). */
export function learnedTopics(n = 3) {
  const p = profile();
  return GENRES.filter((g) => g.au)
    .map((g) => {
      let w = 0;
      for (const [name, v] of p.genres) if (g.match.test(name)) w += v.w;
      return [g, w];
    })
    .filter(([, w]) => w > 0)
    .sort((x, y) => y[1] - x[1])
    .slice(0, n)
    .map(([g]) => g);
}
export function tasteTopics() {
  // Picked in Settings → Your taste: those first (or only them).
  const st = settings.get();
  const picked = GENRES.filter((g) => g.au && (st.tastePicks || []).includes(g.name));
  if (picked.length && st.tastePicksOnly) return picked;
  if (picked.length) {
    const more = learnedTopics(5).filter((g) => !picked.includes(g));
    return [...picked, ...more].slice(0, Math.max(3, picked.length));
  }
  const p = profile();
  const scored = GENRES.filter((g) => g.au) // the non-fiction categories
    .map((g) => {
      let w = 0;
      for (const [name, v] of p.genres) if (g.match.test(name)) w += v.w;
      return [g, w];
    })
    .filter(([, w]) => w > 0)
    .sort((x, y) => y[1] - x[1])
    .slice(0, 3)
    .map(([g]) => g);
  return scored.length ? scored : GENRES.filter((g) => DEFAULT_TOPICS.includes(g.name));
}
const topicNames = () =>
  tasteTopics()
    .map((g) => g.name.split(/ & |, /)[0])
    .join(', ');
// Best sellers in your topics, merged in rank order (1st of each, then 2nd of each…).
export async function topicPool() {
  const pools = await Promise.all(tasteTopics().map((g) => audible.pool(g.au || g.name).catch(() => [])));
  const out = [];
  const seen = new Set();
  for (let i = 0; i < 150; i++)
    for (const p of pools) {
      const b = p[i];
      if (b && !seen.has(b.uid)) seen.add(b.uid) && out.push(b);
    }
  return nonFiction(out.filter(realBook));
}
export async function recommendedForYou() {
  const r = await picksForYou().catch(() => []);
  const noRank = ({ rank, ...b }) => b;
  const picks = nonFiction(r.length ? rankForYou(notOwned(r)) : []);
  // Well-rated best sellers in your topics fill it out. Books recommended on an earlier day go to
  // the back, so the front of the row is new each day (owner, 28 Dec: "never changes").
  const extra = rankForYou(notOwned(await topicPool().catch(() => [])).filter((b) => worthy(b))).filter((b) => !picks.some((x) => x.uid === b.uid));
  const all = [...picks, ...extra];
  const list = [...all.filter((b) => !recOld(b)), ...all.filter(recOld)].slice(0, 24).map(noRank);
  noteRecShown(list.slice(0, 10));
  return list;
}
async function newReleases() {
  const now = Date.now();
  const all = notOwned(await topicPool()).filter((b) => b.released && b.released <= now && worthy(b, { strict: false }));
  let fresh = all.filter((b) => b.released >= now - 120 * 864e5);
  if (fresh.length < 8) fresh = all.filter((b) => b.released >= now - 365 * 864e5);
  return fresh
    .sort((a, b) => b.released - a.released)
    .slice(0, 24)
    .map(({ rank, ...b }) => b);
}
async function topThisMonth() {
  const r = notOwned(await topNonFiction());
  return r.slice(0, 20).map((b, i) => ({ ...b, rank: i + 1 }));
}

/**
 * Shelves that say why: "Because you enjoyed …", "More from authors you love", "Narrators like
 * the ones you love", "A little outside your comfort zone", and one per "More like this".
 * Only the ones there's something to build from (a new listener sees none yet).
 */
function TasteShelves() {
  const ml = useStore(moreLike);
  const shelves = useMemo(() => tasteShelves(), [ml]);
  return shelves.map((sh) => <Row minStars={HOME_MIN_STARS} key={sh.key} title={sh.title} subtitle={sh.subtitle} icon="sparkle" cacheKey={'shelf:' + sh.key} rec load={sh.load} deps={[sh.key]} />);
}

function heroSources() {
  const list = [];
  list.push([() => picksForYou().then((r) => rankForYou(notOwned(r))), 'Picked for you', 'ai']);
  list.push([topRated, 'Top rated now', 'top']);
  if (absSrc.connected() && enabled('abs')) list.push([() => absSrc.inProgress(), 'Continue on your server', 'abs'], [() => absSrc.recent(), 'New on your server', 'abs']);
  if (cloud.tbConnected() && enabled('tb')) list.push([() => cloud.torboxLibrary(), neutral('In your TorBox'), 'tb']);
  if (cloud.rdConnected() && enabled('rd')) list.push([() => cloud.realdebridLibrary(), neutral('In your Real-Debrid'), 'rd']);
  for (const [p, m] of moreServices()) list.push([() => moreLibrary(p), `In your ${m.name}`, m.source]);
  if (hc.connected() && enabled('hc')) list.push([() => hc.shelf(hc.STATUS.reading), 'Reading on Hardcover', 'hc'], [() => hc.shelf(hc.STATUS.want), 'On your Want to Read', 'hc']);
  const rank = (k) => (k === 'ai' ? -2 : k === 'top' ? -1 : sourceRank(k));
  return list.sort((a, b) => rank(a[2]) - rank(b[2]));
}

/**
 * Shuffle, books not seen lately first; ones the banner showed in the last few days go to the
 * back (the longer ago, the sooner they come back). Each group gives at most `max` books, so a
 * short list (what you're in the middle of) doesn't fill the banner.
 */
function freshFirst(list, max = 6) {
  const seen = heroSeen.get();
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  const fresh = a.filter((b) => !seen[b.uid]);
  // Shown in the last 12 hours: left out while there are other books (user, 28 Nov: "it keeps
  // repeating a few books"); older ones come back, the longest-unseen first.
  const recent = (b) => Date.now() - seen[b.uid] < 12 * 36e5;
  const old = a.filter((b) => seen[b.uid] && !recent(b)).sort((x, y) => seen[x.uid] - seen[y.uid]);
  const lately = a.filter((b) => seen[b.uid] && recent(b)).sort((x, y) => seen[x.uid] - seen[y.uid]);
  return [...fresh, ...old, ...(fresh.length + old.length >= max ? [] : lately)].slice(0, max);
}

function roundRobin(groups) {
  const picks = [];
  const seen = new Set();
  for (let i = 0; picks.length < HERO_POOL && groups.some((g) => g && g[i]); i++) {
    for (const g of groups) {
      const b = g && g[i];
      if (b && !seen.has(b.uid) && picks.length < HERO_POOL) {
        seen.add(b.uid);
        picks.push(b);
      }
    }
  }
  return picks;
}

/** A short label for what kind of thing a banner title is. */
function kindLabel(b) {
  if (b.source === 'pod') return 'Podcast';
  if (b.kind === 'text') return 'Ebook';
  if (b.kind === 'audio' || b.source === 'au') return 'Audiobook';
  return 'Book';
}

/** One banner slide: full-bleed artwork, badge, big title, details and actions. */
function FeatureSlide({ book: raw, active }) {
  const meta = useMeta(raw);
  const b = withMeta(raw, meta);
  const saved = !!useStore(library)[b.uid];
  const rt = useTileRating(active ? b : null);
  const playable = b.kind === 'audio';
  // Audiobooks: the square audiobook cover (Apple Books / Audible), not a cropped print cover.
  const square = useSquareCover(b.kind === 'text' || /^data:/.test(b.cover || '') || meta?.fixed ? null : b, true);
  const heroCover = square || hiResCover(b.cover);
  // Audible's sharp picture, swapped in once loaded (the normal one shows at once).
  const heroSharp = b.kind !== 'text' && !/^data:/.test(b.cover || '') && !meta?.fixed ? b.coverHi : '';
  const bits = [
    (meta?.genres || [])[0],
    b.year || meta?.year,
    b.duration ? fmtDuration(b.duration) : '',
  ].filter(Boolean);
  return (
    <div class={'feature-slide' + (active ? ' on' : '') + (b.cover ? '' : ' no-art')} aria-hidden={!active}>
      <div class="feature-art">{b.cover ? <BgImage url={heroCover} sharp={heroSharp} /> : <div class="feature-art-empty" />}</div>
      <div class="feature-content">
        <div class="feature-poster">
          {b.cover ? (
            <BgImage url={heroCover} sharp={heroSharp} />
          ) : (
            <div class="feature-poster-empty">
              <span>{b.title}</span>
            </div>
          )}
        </div>
      {active && (
        <div class="feature-body">
          <div class="feature-badges">
            <span class="feature-badge">{kindLabel(b)}</span>
            {raw.heroTag && <span class="feature-from">{raw.heroTag}</span>}
          </div>
          <h2 class="feature-title">{b.title}</h2>
          {b.author && <p class="feature-author">{b.author}</p>}
          {raw.why && <p class="feature-why">{raw.why}</p>}
          {(bits.length > 0 || rt) && (
            <p class="feature-meta">
              {bits.map((x, k) => (
                <span key={k}>{x}</span>
              ))}
              {rt && (
                <span
                  class="feature-rating"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (rt.url) openExternal(rt.url);
                  }}
                >
                  <Icon name="star" size={13} fill /> {rt.rating.toFixed(1)} ({rt.count.toLocaleString()})
                </span>
              )}
            </p>
          )}
          <div class="feature-actions">
            <button
              class="feature-btn primary"
              onClick={(e) => {
                e.stopPropagation();
                if (!playable) return nav.push('book', { book: b });
                nav.openOverlay('player');
                player.openAndPlay(b, getDetails);
              }}
            >
              <Icon name={playable ? 'play' : 'info'} size={18} /> {playable ? 'Listen' : 'Details'}
            </button>
            <button
              class={'feature-btn ghost' + (saved ? ' saved' : '')}
              onClick={(e) => {
                e.stopPropagation();
                toggleLibrary(b);
                toast(saved ? 'Removed from library' : 'Saved to library');
              }}
            >
              <Icon name={saved ? 'check' : 'plus'} size={18} /> {saved ? 'Saved' : 'Save'}
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}

function Feature({ items, index, onDot }) {
  const touch = useRef(null);
  const swiped = useRef(false);
  const count = items.length;
  const cur = items[index];
  return (
    <section
      class="feature"
      onTouchStart={(e) => {
        touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        swiped.current = false;
      }}
      onTouchEnd={(e) => {
        const t = touch.current;
        if (!t) return;
        const dx = e.changedTouches[0].clientX - t.x;
        const dy = e.changedTouches[0].clientY - t.y;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
          swiped.current = true;
          onDot((index + (dx < 0 ? 1 : count - 1)) % count);
        }
      }}
      onClick={() => !swiped.current && nav.push('book', { book: cur })}
    >
      {items.map((b, k) => (
        <FeatureSlide key={b.uid} book={b} active={k === index} />
      ))}
      <div class="feature-dots">
        {items.map((_, k) => (
          <button
            key={k}
            class={k === index ? 'on' : ''}
            aria-label={`Show ${k + 1} of ${count}`}
            onClick={(e) => {
              e.stopPropagation();
              onDot(k);
            }}
          />
        ))}
      </div>
    </section>
  );
}

function Hero() {
  const [items, setItems] = useState(() => (heroCache.get().items.length ? heroCache.get().items : null));
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(0);
  // "Show music too" switched: pick again, so songs leave (or join) the banner at once.
  const music = !!useStore(debrid).showMusic;
  // Five at a time from the mix; after each full turn the next five (see lib/heroset.js).
  const [turn, setTurn] = useState(0);
  const shown = heroWindow(items || [], turn);
  // A new set when you come back to the app after 30 minutes or more.
  const [round, setRound] = useState(0);
  useEffect(() => {
    let away = 0;
    const vis = () => {
      if (document.visibilityState === 'hidden') away = Date.now();
      else if (away && Date.now() - away > 30 * 60e3) setRound((r) => r + 1);
    };
    document.addEventListener('visibilitychange', vis);
    // And a fresh mix every 30 minutes while the app stays open.
    const fresh = setInterval(() => seenNow() && setRound((r) => r + 1), 30 * 60e3);
    return () => (document.removeEventListener('visibilitychange', vis), clearInterval(fresh));
  }, []);
  // What's actually on screen counts as seen.
  useEffect(() => {
    if (shown.length) markHeroSeen(shown[i % shown.length]?.uid);
  }, [i, turn, items]);
  useEffect(() => {
    const sources = heroSources();
    const groups = new Array(sources.length).fill(null);
    let alive = true;
    let pending = sources.length;
    let lastIds = '';
    const publish = () => {
      const picks = roundRobin(groups);
      if (!alive) return;
      if (picks.length) {
        // Same books as already shown: leave the banner (and its timer) alone.
        const ids = picks.map((b) => b.uid).join('|');
        if (ids === lastIds) return;
        lastIds = ids;
        setItems(picks);
        heroCache.set({ items: picks });
      } else if (!pending) {
        // Nothing connected (or everything failed): free classics as a fallback.
        (STORE || enabled('ia')) ? ia.popular().then((r) => alive && setItems(r.slice(0, 6).map((x) => ({ ...x, heroTag: 'Most loved free audiobook' })))).catch(() => alive && setItems([])) : setItems([]);
      }
    };
    if (!sources.length) return publish(), () => (alive = false);
    sources.forEach(([load, tag, kind], k) => {
      // A slow service stops blocking the free fallback after 8s, but its books still join the banner when they arrive.
      let settled = false;
      const settle = () => {
        if (settled) return publish();
        settled = true;
        pending--;
        publish();
      };
      setTimeout(settle, 8000);
      Promise.resolve()
        .then(load)
        .then((r) => (groups[k] = freshFirst(r || [], kind === 'ai' || kind === 'top' ? 10 : 4).map((x) => ({ ...x, heroTag: tag }))))
        .catch(() => {})
        .finally(settle);
    });
    return () => (alive = false);
  }, [round, music]);
  // One steady timer: books arriving from slower services don't restart it.
  const count = useRef(0);
  count.current = shown.length;
  const more = useRef(false);
  more.current = (items?.length || 0) > shown.length;
  useEffect(() => {
    // Only while Home is on screen (it stays alive in the background on other tabs).
    const onScreen = () => seenNow() && nav.state().tab === 'home' && !nav.state().top && !nav.state().overlay;
    const t = setInterval(() => {
      if (!count.current || !onScreen()) return;
      setI((x) => {
        if (x + 1 < count.current) return x + 1;
        if (more.current) setTurn((n) => n + 1); // a full turn: the next five books
        return 0;
      });
    }, 7000);
    return () => clearInterval(t);
  }, [paused]);
  if (!items) return <section class="feature shimmer" />;
  // Nothing to feature: keep room for the floating header.
  if (!items.length) return <div class="feature-spacer" />;
  return (
    <Feature
      items={shown}
      index={i % shown.length}
      onDot={(k) => {
        setI(k);
        setPaused((p) => p + 1); // restart the auto-advance timer after a manual swipe
      }}
    />
  );
}

/** Date line under the greeting, e.g. "Friday, 26 September". */

// "Audiobooks in your folders / cloud" rows: audiobooks only (ebooks are in Library → Ebooks).
const audioOnly = (load) => () => load().then((list) => (list || []).filter((b) => b.kind !== 'text'));

// A Continue card's cover: the book's own current cover (the phone copy's, or one you picked),
// not only the picture saved with your place — that one can be out of date or another book's.
const topUidKey = (p) => p.book.uid;
function ContinueCover({ book, big }) {
  const local = useLocalCover(book);
  const meta = useMeta(book);
  const b = withMeta(local ? { ...book, cover: local } : book, meta?.fixed ? meta : null);
  return (
    <>
      {big && b.cover && <div class="continue-big-bg" style={{ backgroundImage: `url("${b.cover}")` }} />}
      <Cover book={b} eager={big} />
    </>
  );
}

function ContinueRow() {
  const prog = useStore(progress);
  const items = useMemo(
    () =>
      Object.entries(prog)
        .filter(([uid, p]) => !p.finished && !p.hidden && p.book && !/^(lbl?|sum):/.test(uid))
        .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
        // One card per book: the copy (or format) you used last.
        .filter(([, p], i, all) => !all.slice(0, i).some(([, q]) => sameWork(q.book, p.book)))
        .slice(0, 12),
    [prog]
  );
  // Get the book you're most likely to resume ready to play (its parts and audio link).
  const topUid = items[0]?.[0];
  useEffect(() => {
    if (!topUid) return;
    const p = items[0][1];
    if (p.kind === 'text') return;
    const t = setTimeout(() => player.prefetch(p.book, getDetails), 1500);
    return () => clearTimeout(t);
  }, [topUid]);
  // Which of your books the card shows: swipe it sideways, or tap a dot (user, 1 Dec: dots like the
  // tab bar's instead of the little covers). Back to the first when the order changes.
  const [at, setAt] = useState(0);
  const [dir, setDir] = useState(0);
  const swipe = useRef(null);
  useEffect(() => setAt(0), [topUid]);
  // Nothing in progress: "Come back to …" on its own (otherwise it's a line inside the card).
  if (!items.length) return <ComeBackCard />;
  const open = (p) => {
    if (p.kind === 'text') return nav.push('reader', { book: p.book });
    nav.openOverlay('player');
    player.openAndPlay(p.book, getDetails);
  };
  const left = (p) => (p.kind === 'text' ? 'Reading' : p.total ? `${fmtDuration(p.total - p.global)} left` : 'Listening');
  // ✕: off the Continue row (every copy of that book), its place kept for later.
  const hide = (e, p) => {
    e.stopPropagation();
    hideFromContinue(Object.entries(prog).filter(([, q]) => q.book && sameWork(q.book, p.book)).map(([u]) => u));
    toast('Removed from Continue — your place is kept');
  };
  const Hide = ({ p }) => (
    <span class="continue-hide" role="button" aria-label={`Remove ${p.book.title} from Continue`} onClick={(e) => hide(e, p)}>
      <Icon name="close" size={14} />
    </span>
  );
  const [, first] = items[0];
  const i = Math.min(at, items.length - 1);
  const top = items[i][1];
  const go = (n) => {
    const k = (n + items.length) % items.length;
    if (k === i) return;
    setDir(k > i ? 1 : -1);
    setAt(k);
  };
  const showAll = () =>
    import('./Library.jsx').then((m) => {
      m.libView.set((v) => ({ ...v, tab: 'progress', where: 'all', open: true }));
      nav.tab('library');
    });
  // A sideways swipe on the card moves to the next / previous book (not a tap, not a scroll).
  const down = (e) => (swipe.current = { x: e.clientX, y: e.clientY, moved: false });
  const up = (e) => {
    const s0 = swipe.current;
    if (!s0) return;
    const dx = e.clientX - s0.x;
    const dy = e.clientY - s0.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      s0.moved = true;
      go(i + (dx < 0 ? 1 : -1));
    }
  };
  return (
    <section class="continue-section">
      <div class="d-head home-head">
        <span class="d-ico">
          <Icon name="headphones" size={20} />
        </span>
        {/* Tap the heading: every book you're in the middle of (Library → Continue). */}
        <h3 class="cont-title" role="button" tabIndex={0} onClick={showAll} onKeyDown={(e) => e.key === 'Enter' && showAll()}>
          {first.kind === 'text' ? 'Continue reading' : 'Continue listening'}
        </h3>
        {/* One glowing dot per book (like the tab bar's): swipe the card, or tap a dot. */}
        {items.length > 1 && (
          <div class="cont-dots" role="tablist" aria-label="Your books in progress">
            {items.map(([u, p], k) => (
              <button key={u} role="tab" class={k === i ? 'on' : ''} aria-selected={k === i} aria-label={p.book.title} onClick={() => go(k)} />
            ))}
          </div>
        )}
      </div>
      {/* One card (user picked A, 28 Nov): the book you were last on, and "Come back to …" as a
          slim line inside it — one style, no capital labels. */}
      <div class="cont-card" data-own-swipe="1">
        <button
          class={'continue-big' + (dir ? (dir > 0 ? ' cont-from-right' : ' cont-from-left') : '')}
          key={items[i][0]}
          onPointerDown={down}
          onPointerUp={up}
          onPointerCancel={() => (swipe.current = null)}
          onClick={() => (swipe.current?.moved ? (swipe.current = null) : open(top))}
        >
          <ContinueCover key={topUidKey(top)} book={top.book} big />
          <div class="continue-big-text">
            <b>{top.book.title}</b>
            {top.book.author && <small>{top.book.author}</small>}
            <div class="progress-bar">
              <div style={{ width: Math.round((top.percent || 0) * 100) + '%' }} />
            </div>
            <small>{left(top)}</small>
          </div>
          <span class="continue-big-play">
            <Icon name={top.kind === 'text' ? 'book' : 'play'} size={20} />
          </span>
          <Hide p={top} />
        </button>
        <ComeBackCard slim />
        <FilmContinueLine />
        <NowPick skip={items.slice(0, 1).map(([u]) => u)} />
      </div>

    </section>
  );
}

// "Not now" on the time-of-day pick: hidden for the rest of that day. uid -> dayKey
const nowPickHidden = persisted('nowPickHidden', {});

/**
 * The unfinished book you usually play at this time of day (learned from your play history), as a
 * slim line in the Continue card. At night it offers the sleep timer you last used (else 30 min).
 */
function NowPick({ skip }) {
  const prog = useStore(progress);
  const hist = useStore(playHistory);
  const hidden = useStore(nowPickHidden);
  const hour = new Date().getHours();
  const pick = useMemo(() => pickForNow(hist, prog, { skip, hidden }), [prog, hist, hidden, skip.join(), hour]);
  if (!pick) return null;
  const night = pick.slot === 'night' && pick.book.kind !== 'text';
  const go = () => {
    if (pick.book.kind === 'text') return nav.push('reader', { book: pick.book });
    nav.openOverlay('player');
    const started = Promise.resolve(player.openAndPlay(pick.book, getDetails));
    // After it has started (opening a book could reset the timer).
    if (night)
      started.then(() => {
        const min = settings.get().lastSleepMin || 30;
        player.setSleep(min);
        toast(`Sleep timer: ${min} min`);
      }).catch(() => {});
  };
  const p = prog[pick.uid];
  const left = p?.total ? ` · ${fmtDuration(p.total - p.global)} left` : '';
  return (
    <div class="cb-line now-pick">
      <Cover book={pick.book} class="cb-cover" />
      <div class="cb-text">
        <span>
          <b>{pick.book.title}</b> {slotNow[pick.slot]}?
        </span>
        <small>
          You often play it {slotWords[pick.slot]}
          {left}
        </small>
      </div>
      <button class="pill small active cb-play" aria-label={night ? 'Play with the sleep timer' : `Play ${pick.book.title}`} onClick={go}>
        <Icon name={night ? 'moon' : pick.book.kind === 'text' ? 'book' : 'play'} size={14} />
      </button>
      <button class="icon-btn cb-x" aria-label="Not now" onClick={() => nowPickHidden.set((h) => ({ ...Object.fromEntries(Object.entries(h).slice(-50)), [pick.uid]: dayKey(Date.now()) }))}>
        <Icon name="close" size={15} />
      </button>
    </div>
  );
}

/**
 * "Come back to …": a book you were into but left three weeks or more ago, offered again —
 * with the story so far (spoiler-safe, own AI key) and how many bookmarks are waiting.
 */
function ComeBackCard({ slim = false }) {
  const prog = useStore(progress);
  const dismissed = useStore(comeBackDismissed);
  const marks = useStore(bookmarks);
  const c = useMemo(() => comeBackTo(prog, { dismissed }), [prog, dismissed]);
  if (!c) return null;
  const n = (marks[c.uid] || []).length;
  const go = (recap) => {
    if (c.book.kind === 'text') return nav.push('reader', { book: c.book });
    if (recap) wantRecap.set(c.uid);
    nav.openOverlay('player');
    player.openAndPlay(c.book, getDetails);
  };
  const notNow = () => comeBackDismissed.set((d) => ({ ...d, [c.uid]: Date.now() }));
  // Inside the Continue card: one slim line — cover, "Come back to The Secret?", Story so far, ▶, ×.
  if (slim)
    return (
      <div class="cb-line">
        <Cover book={c.book} class="cb-cover" />
        <div class="cb-text">
          <span>
            Come back to <b>{c.book.title}</b>?
          </span>
          <small>
            {Math.round(c.percent * 100)}% · {awayText(c.days)} ago{n ? ` · ${n} bookmark${n === 1 ? '' : 's'}` : ''}
          </small>
        </div>
        {aiOn() && aiReady() && c.book.kind !== 'text' && (
          <button class="pill small" onClick={() => go(true)}>
            Story so far
          </button>
        )}
        <button class="pill small active cb-play" aria-label={c.book.kind === 'text' ? 'Carry on reading' : 'Carry on'} onClick={() => go(false)}>
          <Icon name={c.book.kind === 'text' ? 'book' : 'play'} size={14} />
        </button>
        <button class="icon-btn cb-x" aria-label="Not now" onClick={notNow}>
          <Icon name="close" size={15} />
        </button>
      </div>
    );
  return (
    <section class="comeback">
      <Cover book={c.book} class="comeback-cover" />
      <div class="comeback-text">
        <em>Come back to</em>
        <b>{c.book.title}</b>
        <small>
          {Math.round(c.percent * 100)}% through · {awayText(c.days)} ago{n ? ` · ${n} bookmark${n === 1 ? '' : 's'} waiting` : ''}
        </small>
        <div class="comeback-actions">
          {aiOn() && aiReady() && c.book.kind !== 'text' && (
            <button class="pill small active" onClick={() => go(true)}>
              <Icon name="sparkle" size={14} /> Story so far
            </button>
          )}
          <button class="pill small" onClick={() => go(false)}>
            <Icon name={c.book.kind === 'text' ? 'book' : 'play'} size={14} /> Carry on
          </button>
        </div>
      </div>
      <button class="icon-btn comeback-x" aria-label="Not now" onClick={() => comeBackDismissed.set((d) => ({ ...d, [c.uid]: Date.now() }))}>
        <Icon name="close" size={16} />
      </button>
    </section>
  );
}

function WaitingRow() {
  const list = useStore(waitlist);
  if (!list.length) return null;
  return (
    <section class="row">
      <header class="row-head">
        <div>
          <h2>
            <Icon name="download" size={18} /> Downloading for you
          </h2>
          <p>{neutral('Plays automatically when your debrid service finishes')}</p>
        </div>
      </header>
      <div class="wait-list">
        {list.map((w) => (
          // The whole card is tappable (only the small button was): ready → plays; still downloading →
          // says how far it is (it plays by itself when done).
          <div
            class={'wait-item' + (w.ready ? ' ready' : '')}
            role="button"
            tabindex="0"
            onClick={() => (w.ready ? playNow(w).catch((e) => toast(e.message)) : toast(`Still downloading on ${cloud.providerName(w.provider)} (${Math.round((w.progress || 0) * 100)}%) — it plays by itself when it's ready`))}
          >
            <Cover book={{ title: w.bookTitle || w.title, author: w.author, cover: w.cover }} class="wait-cover" />
            <div class="wait-meta">
              <b>{w.bookTitle || w.title}</b>
              <span>
                {w.ready ? 'Ready to play' : `${Math.round((w.progress || 0) * 100)}%${w.state ? ` · ${w.state}` : ''}`} · {cloud.providerName(w.provider)}
              </span>
              <div class="progress-bar">
                <div style={{ width: (w.ready ? 100 : Math.round((w.progress || 0) * 100)) + '%' }} />
              </div>
            </div>
            {w.ready ? (
              <button class="continue-play" aria-label="Play" onClick={(e) => (e.stopPropagation(), playNow(w).catch((er) => toast(er.message)))}>
                <Icon name="play" size={16} />
              </button>
            ) : (
              <button class="icon-btn" aria-label="Stop waiting" onClick={(e) => (e.stopPropagation(), cancel(w.hash))}>
                <Icon name="close" size={18} />
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export function GenreChips() {
  return (
    <div class="genre-scroll">
      {enabled('hi') && (
        <button class="genre-chip hindi-chip" lang="hi" style={{ '--h': HINDI_ALL.hue }} onClick={() => nav.push('browse', { genre: HINDI_ALL })}>
          हिंदी
        </button>
      )}
      {GENRES.map((g) => (
        <button class="genre-chip" style={{ '--h': g.hue }} onClick={() => nav.push('browse', { genre: g })}>
          {g.name}
        </button>
      ))}
    </div>
  );
}

/** One tap: a random theme (light or dark, palette and accent). Long-press: back to the previous one. */
function ThemeDice() {
  const timer = useRef(0);
  const held = useRef(false);
  const roll = () => {
    const { name, ...look } = rollTheme(settings.get());
    settings.patch(look);
    toast(`${name} — long-press to go back`);
  };
  return (
    <button
      class="icon-btn glass"
      aria-label="Surprise me with a theme"
      onPointerDown={() => {
        held.current = false;
        timer.current = setTimeout(() => {
          held.current = true;
          const prev = previousLook();
          if (prev) {
            settings.patch(prev);
            toast('Back to your previous theme');
          }
        }, 600);
      }}
      onPointerUp={() => clearTimeout(timer.current)}
      onPointerLeave={() => clearTimeout(timer.current)}
      onClick={() => !held.current && roll()}
    >
      <Icon name="palette" />
    </button>
  );
}

export function Home() {
  const st = useStore(settings);
  const acct = useStore(account);
  const addonList = useStore(addons);
  const absCfg = useStore(abs);
  const deb = useStore(debrid);
  const localCfg = useStore(localSrc.localCfg);
  const hcCfg = useStore(hardcover);
  const grData = useStore(goodreads);
  const [addonRows, setAddonRows] = useState([]);
  const [editing, setEditing] = useState(false);
  const offline = !useOnline();
  useEffect(() => {
    if (!enabled('addon')) return setAddonRows([]);
    addonSrc.catalogRows().then(setAddonRows).catch(() => setAddonRows([]));
  }, [addonList, st.sources]);

  const blocks = {
    // Hindi section: only when switched on in Settings → Sources, in the user's chosen place.
    hi: enabled('hi') && (
      <Row
        title="हिंदी ऑडियोबुक"
        subtitle="Top Hindi audiobooks · Audible India"
        icon="headphones"
        load={() => audible.hindi('')}
        deps={[]}
        onMore={() => nav.push('browse', { genre: HINDI_ALL })}
      />
    ),
    abs: absSrc.connected() && enabled('abs') && (
        <>
          <Row title="On your server" subtitle="Audiobookshelf · in progress" icon="server" load={absSrc.inProgress} deps={[absCfg.token]} showErrors />
          <Row title="Recently added" subtitle="Audiobookshelf" icon="server" cacheKey="absRecent" load={absSrc.recent} deps={[absCfg.token, absCfg.libraryId]} onMore={() => nav.push('shelf', { title: 'Audiobookshelf', subtitle: 'Your whole library', load: absSrc.all })} showErrors emptyText={absSrc.emptyHint} />
        </>
      ),
    // Shown under Your files when that section is on (not twice).
    loc: localSrc.connected() && enabled('loc') && homeHidden(st).includes('mine') && <Row title="On this phone" subtitle="Audiobooks in your folders" icon="headphones" cacheKey="loc" load={audioOnly(localSrc.library)} deps={[localCfg.scannedAt]} onMore={() => nav.push('shelf', { title: 'On this phone', subtitle: 'Audiobooks in your folders', load: audioOnly(localSrc.library) })} emptyText="No audiobooks found in your folder." />,
    tb: cloud.tbConnected() && enabled('tb') && <Row title={`Your ${cloudName('TorBox')}`} subtitle="Audiobooks in your cloud" icon="download" cacheKey="tb" load={audioOnly(cloud.torboxLibrary)} deps={[deb.torbox, deb.showMusic]} onMore={() => nav.push('shelf', { title: `Your ${cloudName('TorBox')}`, subtitle: 'Audiobooks in your cloud', load: audioOnly(cloud.torboxLibrary) })} showErrors emptyText={`No audiobooks in your ${cloudName('TorBox')} yet.`} />,
    rd: cloud.rdConnected() && enabled('rd') && <Row title={`Your ${cloudName('Real-Debrid')}`} subtitle="Audiobooks in your cloud" icon="download" cacheKey="rd" load={audioOnly(cloud.realdebridLibrary)} deps={[deb.realdebrid, deb.showMusic]} onMore={() => nav.push('shelf', { title: `Your ${cloudName('Real-Debrid')}`, subtitle: 'Audiobooks in your cloud', load: audioOnly(cloud.realdebridLibrary) })} showErrors emptyText={`No audiobooks in your ${cloudName('Real-Debrid')} yet.`} />,
    // AllDebrid, Premiumize, Debrid-Link: a row each, like TorBox and Real-Debrid.
    ...Object.fromEntries(
      moreServices().map(([p, m]) => [
        m.source,
        <Row title={`Your ${cloudName(m.name)}`} subtitle="Audiobooks in your cloud" icon="download" cacheKey={m.source} load={audioOnly(() => moreLibrary(p))} deps={[deb[p]]} onMore={() => nav.push('shelf', { title: `Your ${cloudName(m.name)}`, subtitle: 'Audiobooks in your cloud', load: audioOnly(() => moreLibrary(p)) })} showErrors emptyText={`No audiobooks in your ${cloudName(m.name)} yet.`} />,
      ])
    ),
    hc: hc.connected() && enabled('hc') && (
        <>
          <Row title="Currently reading" subtitle="Hardcover" icon="book" load={() => hc.shelf(hc.STATUS.reading)} deps={[hcCfg.token]} onMore={() => nav.push('shelf', { title: 'Currently reading', subtitle: 'Hardcover', load: () => hc.shelf(hc.STATUS.reading) })} showErrors emptyText="Nothing on your Hardcover Currently Reading shelf." />
          <Row title="Want to read" subtitle="Hardcover" icon="heart" load={() => hc.shelf(hc.STATUS.want)} deps={[hcCfg.token]} onMore={() => nav.push('shelf', { title: 'Want to read', subtitle: 'Hardcover', load: () => hc.shelf(hc.STATUS.want) })} showErrors emptyText="Nothing on your Hardcover Want to Read shelf." />
          <Row title="Read" subtitle="Hardcover" icon="check" load={() => hc.shelf(hc.STATUS.read)} deps={[hcCfg.token]} onMore={() => nav.push('shelf', { title: 'Read', subtitle: 'Hardcover', load: () => hc.shelf(hc.STATUS.read) })} />
        </>
      ),
    gr: enabled('gr') && grData.books.length > 0 && (
        <>
          <Row title="Currently reading" subtitle="Goodreads" icon="book" items={gr.shelf('currently-reading')} onMore={() => nav.push('shelf', { title: 'Currently reading', subtitle: 'Goodreads', load: async () => gr.shelf('currently-reading') })} />
          <Row title="Read" subtitle="Goodreads" icon="check" items={gr.shelf('read').slice(0, 40)} />
          <Row title="Want to read" subtitle="Goodreads" icon="heart" items={gr.shelf('to-read').slice(0, 40)} onMore={() => nav.push('shelf', { title: 'Want to read', subtitle: 'Goodreads', load: async () => gr.shelf('to-read') })} />
        </>
      ),
    gb: enabled('gb') && <Row minStars={HOME_MIN_STARS} title="Classics to read" subtitle="Project Gutenberg · most downloaded" icon="book" load={() => gb.popular(st.language)} deps={[st.language]} />,
    ol: enabled('ol') && <Row minStars={HOME_MIN_STARS} title="Trending this week" subtitle="Open Library readers" icon="flame" load={() => ol.trending('weekly')} deps={[]} />,
    addon: addonRows.map((r) => (
        <Row minStars={HOME_MIN_STARS} key={r.key} title={r.title} subtitle={r.subtitle} icon="puzzle" load={r.load} deps={[r.key]} />
      )),
    // Store edition: free audiobooks always on Home (public domain, read by volunteers).
    free: STORE && (
        <>
          <Row minStars={HOME_MIN_STARS} title="Free audiobooks" subtitle="Public-domain classics, read by volunteers" icon="headphones" cacheKey="freePopular" load={ia.popular} deps={[]} onMore={() => nav.push('shelf', { title: 'Free audiobooks', subtitle: 'LibriVox via Internet Archive', load: ia.popular })} />
          <Row minStars={HOME_MIN_STARS} title="Fresh free recordings" subtitle="Newest LibriVox releases" icon="sparkle" cacheKey="freeNew" load={ia.newest} deps={[]} />
        </>
      ),
    ia: enabled('ia') && (
        <>
          <Row minStars={HOME_MIN_STARS} title="Most listened" subtitle="LibriVox via Internet Archive" icon="headphones" load={ia.popular} deps={[]} />
          <Row minStars={HOME_MIN_STARS} title="Fresh recordings" subtitle="Newest LibriVox releases" icon="sparkle" load={ia.newest} deps={[]} />
          <Row minStars={HOME_MIN_STARS} title="Old‑time radio" subtitle="Golden-age drama & mystery" icon="headphones" load={() => ia.query('collection:oldtimeradio', { rows: 24 })} deps={[]} />
        </>
      ),
  };
  const me = firstName(st.myName, acct);
  return (
    <div class="screen home">
      <header class="home-top home-bar">
        <div class="home-logo">
          <svg viewBox="0 0 512 512" aria-hidden="true" class="ay-mark">
            {/* One solid colour from your theme (the purple-pink gradient read as an AI app). */}
            <rect width="512" height="512" rx="120" style={{ fill: 'var(--accent)' }} />
            <g transform="translate(0 10)" fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
              <path d="M128 178 a128 128 0 0 1 256 0" strokeWidth="20" />
              <path d="M224 164 a46 46 0 0 1 64 0" strokeWidth="18" />
              <path d="M200 132 a80 80 0 0 1 112 0" strokeWidth="18" />
              <path d="M150 208 L256 318 L362 208" strokeWidth="42" />
              <path d="M256 318 V420" strokeWidth="42" />
            </g>
            <g transform="translate(0 10)" fill="#fff">
              <rect x="96" y="172" width="62" height="94" rx="28" />
              <rect x="354" y="172" width="62" height="94" rx="28" />
            </g>
          </svg>
          <div class="home-hello">
            <b>
              Audio<span class="ay-y">Y</span>am
            </b>
            <small class="home-tagline">
              <span class="ay-y">Y</span>our books, <span class="ay-y">Y</span>our way
            </small>
          </div>
        </div>
        <div class="home-top-actions">
          {/* Only the theme dice up here (user, 28 Nov). Ask and the camera are in Discover's search
              box, voice in the player's ✦ AI, driving mode in the player's More, Search is the
              Discover tab. */}
          <ThemeDice />
        </div>
      </header>
      <Greeting me={me} />

      {offline && <p class="home-offline">You’re offline — showing your own books</p>}
      {STORE && !offline && <StoreWelcome />}
      {homeOrder(st, offline).map((id) => {
        if (homeHidden(st).includes(id) && !(offline && id === 'mine')) return null;
        switch (id) {
          case 'hero':
            return <Hero key={id} />;
          case 'continue':
            return (
              <Fragment key={id}>
                <ContinueRow />
                <FollowRow />
                <WaitingRow />
              </Fragment>
            );
          case 'upnext':
            return <UpNextRow key={id} />;
          case 'mine':
            return <YourFiles key={id} />;
          case 'plan':
            return <PlanRow key={id} />;
          case 'rec':
            return (
              <Fragment key={id}>
                <Row minStars={HOME_MIN_STARS} title="Recommended for you" subtitle={settings.get().tasteFiction ? "From your listening and ratings" : "Non-fiction from your listening and ratings"} icon="sparkle" cacheKey="homeRec" shuffle rec load={recommendedForYou} deps={[]} />
                <TasteShelves />
              </Fragment>
            );
          case 'new':
            return <Row minStars={HOME_MIN_STARS} key={id} title="New releases" subtitle={`New in ${topicNames()}`} icon="flame" cacheKey="homeNew" shuffle rec load={newReleases} deps={[]} />;
          case 'top':
            return <Row minStars={HOME_MIN_STARS} key={id} title="Top titles this month" subtitle="The best-rated non-fiction right now" icon="star" cacheKey="homeTopNF" shuffle load={topThisMonth} deps={[]} />;
          case 'films':
            // Owner, 2 Jan: "keep the books behind the films row on Home somewhere" (low down; also in Discover).
            return <BooksBehindFilms key={id} />;
          case 'canon':
            return <Row minStars={HOME_MIN_STARS} key={id} title="Classics to read next" subtitle="From TIME, Modern Library, BBC and prize lists · new each week" icon="star" cacheKey="homeCanon" rec load={canonRow} deps={[]} onMore={() => nav.push('toplist', { from: 'From the canon', title: 'Not read yet', note: 'Books from the famous lists and prize winners you haven’t read, authors you like first', load: () => canonRow(100) })} />;
          case 'awards':
            return <Row minStars={HOME_MIN_STARS} key={id} title="Award winners" subtitle="The latest Booker, Pulitzer, Hugo, Nebula and Goodreads Choice winners" icon="star" cacheKey="homeAwards" rec load={awardsRow} deps={[]} onMore={() => nav.push('toplist', { from: 'Prize winners', title: 'Latest award winners', note: 'This year’s and last year’s winners you haven’t read', load: () => awardsRow(100) })} />;
          case 'thisyear':
            return <Row minStars={HOME_MIN_STARS} key={id} title="Everyone’s reading" subtitle="Goodreads’ most popular new books and TIME’s must-reads" icon="star" cacheKey="homeThisYear" rec load={yearRow} deps={[]} onMore={() => nav.push('toplist', { from: 'New this year', title: 'The year’s big books', note: 'Goodreads’ most popular and TIME’s must-reads, this year first', load: () => yearRow(100) })} />;
          case 'sources':
            return (
              <Fragment key={id}>
                {/* Every service its own rows (TorBox, Real-Debrid, the phone… as Audiobookshelf). */}
                {(STORE ? storeOrder() : sourceOrder()).map((k) => (
                    <Fragment key={k}>{blocks[k]}</Fragment>
                  ))}
              </Fragment>
            );
          default:
            return null;
        }
      })}
      <button class="btn ghost-wide home-customise" onClick={() => setEditing(true)}>
        <Icon name="grid" size={16} /> Customise Home
      </button>
      {editing && <HomeEditor onClose={() => setEditing(false)} />}
      <div class="footer-space" />
    </div>
  );
}

// ---- Greeting and Your books --------------------------------------------------------

/** "Good evening, Sam" — small and quiet (how long is left is on the Continue card already). */
function Greeting({ me }) {
  return (
    <div class="home-greet">
      <h1>
        {greeting()}
        {me ? (
          <>
            , <span class="greet-name">{me}</span>
          </>
        ) : null}
      </h1>
    </div>
  );
}

// Your services' books: one tile each (how many, tap for all), and one "Recently added" row
// across them all, instead of a long row per service.
// Your server keeps its own rows (in progress, recently added); the tile just opens it.
// ---- Customise Home: order and hide its sections (saved with your settings) ----
// Rows from the top lists (owner, 29 Dec): unread books, authors you like first, new each week.
const listRow = (which) => (count = 12) => {
  const p = profile();
  return homePicks(which, { known: knownTitles(), count, likedAuthor: (b) => Math.max(0, scoreBook(b, p).match - 44) / 50 });
};
const awardsRow = listRow('awards');
const yearRow = listRow('thisyear');
const canonRow = (count = 12) => {
  const p = profile();
  return canonForYou({ known: knownTitles(), count, likedAuthor: (b) => Math.max(0, scoreBook(b, p).match - 44) / 50 });
};
const HOME_SECTIONS = [
  ['hero', 'Banner', 'Picked for you, top rated, your server & cloud'],
  ['continue', 'Continue', 'What you’re listening to and reading'],
  ['mine', 'Your files', 'Audiobooks in your phone folders and downloads — first when you’re offline'],
  ['upnext', 'Up next', 'Books lined up to play next'],
  ['plan', 'Listen for…', '10 / 30 / 60-minute plans from your books'],
  ['rec', 'Recommended for you', 'From your listening and ratings'],
  ['new', 'New releases', 'In your topics'],
  ['top', 'Top titles this month', 'Best sellers in your topics'],
  ['canon', 'From the canon', 'Unread books from famous top-100 lists and prize winners, new each week'],
  ['awards', 'Award winners', 'The latest Booker, Pulitzer, Hugo, Nebula and Goodreads Choice winners'],
  ['thisyear', 'New this year', 'The year’s most popular new books and TIME’s must-reads'],
  ...(STORE ? [] : [['films', 'Books behind the films', 'Films and series, each with the book it came from']]),
  ['sources', 'Your services', neutral('Audiobookshelf, phone, TorBox, Real-Debrid, Hardcover… (their order: Settings → Sources)')],
];
// Offline (r/Audiohubapp, 1 Dec: "I'd rather see my local files on the home page"): your own
// books only — Continue, your files, Up next — instead of suggestions that can't load.
const OFFLINE_HOME = ['continue', 'mine', 'upnext', 'plan'];
const STORE_HOME = ['continue', 'mine', 'sources', 'upnext', 'plan', 'hero', 'rec', 'new', 'top', 'canon', 'awards', 'thisyear'];
const homeOrder = (st, offline = false) => {
  const saved = (st.homeOrder || []).filter((id) => HOME_SECTIONS.some(([k]) => k === id));
  // Store edition: an Audiobookshelf + phone app first — your books lead, suggestions follow.
  const def = STORE ? STORE_HOME : HOME_SECTIONS.map(([k]) => k);
  const all = [...saved, ...def.filter((k) => !saved.includes(k))];
  return offline ? OFFLINE_HOME.filter((id) => all.includes(id)) : all;
};

/** The phone's own connection state (false: offline), kept up to date. */
function useOnline() {
  const [on, setOn] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  useEffect(() => {
    const up = () => setOn(true);
    const down = () => setOn(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => (window.removeEventListener('online', up), window.removeEventListener('offline', down));
  }, []);
  return on;
}

/** Your own files: audiobooks in your phone folders, and books downloaded to the phone. */
function YourFiles() {
  const localCfg = useStore(localSrc.localCfg);
  const dls = useStore(downloads);
  const saved = Object.values(dls || {}).filter((d) => d?.status === 'done' && d.book && d.book.kind !== 'text').map((d) => d.book);
  const phone = localSrc.connected() && enabled('loc');
  if (!phone && !saved.length) return null;
  return (
    <>
      {phone && <Row title="On this phone" subtitle="Audiobooks in your folders" icon="headphones" cacheKey="loc" load={audioOnly(localSrc.library)} deps={[localCfg.scannedAt]} onMore={() => nav.push('shelf', { title: 'On this phone', subtitle: 'Audiobooks in your folders', load: audioOnly(localSrc.library) })} emptyText="No audiobooks found in your folder." />}
      {saved.length > 0 && <Row title="Downloaded" subtitle="Saved on this phone · plays offline" icon="download" items={saved} />}
    </>
  );
}
const homeHidden = (st) => st.homeHidden || [];

function HomeEditor({ onClose }) {
  useBackClose(true, onClose);
  const st = useStore(settings);
  const order = homeOrder(st);
  const hidden = homeHidden(st);
  const move = (i, d) => {
    const next = [...order];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    settings.patch({ homeOrder: next });
  };
  const toggle = (id) => settings.patch({ homeHidden: hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id] });
  return (
    <div class="sheet-backdrop" onClick={onClose}>
      <div class="sheet home-edit" onClick={(e) => e.stopPropagation()}>
        <div class="home-edit-head">
          <h3>Customise Home</h3>
          <button class="link-btn" onClick={onClose}>
            Done
          </button>
        </div>
        {order.map((id, i) => {
          const [, label, sub] = HOME_SECTIONS.find(([k]) => k === id);
          const on = !hidden.includes(id);
          return (
            <div class={'home-edit-row' + (on ? '' : ' off')}>
              <div class="home-edit-move">
                <button class="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${label} up`}>
                  <Icon name="up" size={16} />
                </button>
                <button class="icon-btn" disabled={i === order.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${label} down`}>
                  <Icon name="down" size={16} />
                </button>
              </div>
              <div class="home-edit-text">
                <b>{label}</b>
                <small>{sub}</small>
              </div>
              <input type="checkbox" class="switch" checked={on} onChange={() => toggle(id)} aria-label={`Show ${label}`} />
            </div>
          );
        })}
        <button class="link-btn" onClick={() => settings.patch({ homeOrder: [], homeHidden: [] })}>
          Reset to the usual layout
        </button>
      </div>
    </div>
  );
}

export { BookCard };
