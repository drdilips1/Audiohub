// Discover, browsing (nothing typed): five tabs — For you, Moods, Genres, Lists, Free classics — each section
// with the same head (icon, title, See all), covers on the card edge, equal-width chips.
import { BooksBehindFilms } from './film-lazy.jsx';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Row, Cover, Skeleton, cachedRow } from './common.jsx';
import { Icon } from '../../components/icons.jsx';
import { JournalGallery } from './journal-gallery.jsx';
import { persisted, useStore, progress, settings } from '../../lib/store.js';
import { nav } from '../lib/nav.js';
import { mainTitle, matches } from '../../lib/match.js';
import { rankForYou, fitsHours, scoreBook } from '../lib/taste.js';
import { anchorBooks, tasteShelves } from '../lib/shelves.js';
import { seriesOf, seriesBooks, statusIn, nextIn } from '../lib/series.js';
import { fixFor } from '../lib/meta.js';
import { audible, MARKETS, booksIn, worthy } from '../../sources/catalogs.js';
import { absSrc } from '../sources/index.js';
import { localCfg } from '../sources/local.js';
import * as itunes from '../../sources/itunes.js';
import { recommendedForYou, topicPool, tasteTopics, notOwned } from '../screens/Home.jsx';
import { GENRES } from '../../screens/genres.js';
import { TopLists } from './toplists-ui.jsx';

export const discTab = persisted('discoverTab', 'you');
// Discover opens on For you each time the app starts (owner, 31 Dec); the pick holds while it's open.
discTab.set('you');
const TABS = [
  ['you', 'For you'],
  ['moods', 'Moods'],
  ['genres', 'Genres'],
  ['lists', 'Lists'],
  ['free', 'Free'],
];

/** The section head used everywhere on Discover: icon, title, See all →, and a note under it. */
function Head({ icon, title, note, onMore, more = 'See all' }) {
  return (
    <>
      <div class="d-head">
        <span class="d-ico">
          <Icon name={icon} size={20} />
        </span>
        <h3>{title}</h3>
        {onMore && (
          <button class="d-more" onClick={onMore}>
            {more} <Icon name="arrow" size={15} />
          </button>
        )}
      </div>
      {note && <p class="d-note">{note}</p>}
    </>
  );
}

// ---- shared lists ---------------------------------------------------------------
const FICTION = /fiction|romance|fantasy|thriller|mystery|suspense|horror|teen|young adult|children|erotica|sci-fi|science fiction|litrpg|graphic novel|comics/i;
const isFiction = (b) => (b.genres || []).some((g) => FICTION.test(g));

export async function trending() {
  const now = Date.now();
  const all = notOwned(await topicPool());
  const fresh = all.filter((b) => b.released && b.released >= now - 548 * 864e5);
  return (fresh.length >= 8 ? fresh : all).slice(0, 30).map(({ rank, ...b }) => b);
}

// Each mood is a shelf: Audible best sellers for a few keywords, ranked for your taste, kept 12 hours.
const moodCache = persisted('moodShelves', {}, { delay: 2000 });
const KEEP = ['uid', 'source', 'kind', 'title', 'author', 'narrator', 'cover', 'duration', 'rating', 'ratings', 'genres', 'year', 'released', 'link', 'match', 'why'];
const slimBook = (b) => Object.fromEntries(KEEP.filter((k) => b[k] !== undefined && b[k] !== '').map((k) => [k, k === 'genres' ? b[k].slice(0, 6) : b[k]]));
const byRating = (a, b) => (b.rating || 0) * Math.log10((b.ratings || 0) + 10) - (a.rating || 0) * Math.log10((a.ratings || 0) + 10);
export const moodShelf = (keys, { hours, sort } = {}) => {
  const list = () => (typeof keys === 'function' ? keys() : keys);
  const fetchList = async () => {
    const lists = await Promise.all(list().map((k) => audible.genre(k).catch(() => [])));
    const seen = new Set();
    const all = [];
    for (let i = 0; i < 40; i++)
      for (const p of lists) {
        const b = p[i];
        if (b && !seen.has(b.uid)) seen.add(b.uid) && all.push(b);
      }
    let out = notOwned(all).filter((b) => fitsHours(b, hours) && worthy(b, { strict: false }));
    const ranked = rankForYou(out);
    out = ranked.length >= 8 ? ranked : out;
    if (sort) out = [...out].sort(sort);
    return out.slice(0, 60).map(({ rank, ...b }) => slimBook(b));
  };
  return async () => {
    const id = (booksIn.get() ? `${booksIn.get()}:` : '') + list().join('|') + (hours || '');
    const hit = moodCache.get()[id];
    const save = (items) => items.length && moodCache.set((c) => ({ ...c, [id]: { t: Date.now(), items } }));
    if (hit?.items?.length) {
      if (Date.now() - hit.t > 12 * 3600e3) fetchList().then(save).catch(() => {});
      return hit.items.filter((b) => worthy(b, { strict: false })); // lists saved before the floor
    }
    const items = await fetchList();
    save(items);
    return items;
  };
};
const tagged = (list) => list.map((b) => (b.match ? { ...b, tag: `${b.match}% match` } : b));

/** Books on your server or this phone you've never started, best match first. */
async function hiddenGems() {
  const prog = progress.get();
  const started = Object.values(prog).filter((p) => p?.book?.title);
  const have = [...(absSrc.connected() ? await absSrc.all().catch(() => []) : []), ...(localCfg.get().books || []).filter((b) => b.kind !== 'text')];
  const seen = new Set();
  const out = [];
  for (const b0 of have) {
    if (!b0?.title || prog[b0.uid]) continue;
    const fix = fixFor(b0.uid);
    const b = fix?.title ? { ...b0, title: fix.title, author: fix.author || b0.author } : b0;
    const t = mainTitle(b.title);
    const k = t.toLowerCase();
    if (!k || seen.has(k) || started.some((p) => matches(t, p.book.title))) continue;
    seen.add(k);
    out.push({ ...b, match: scoreBook(b).match });
  }
  return tagged(out.sort((a, b) => b.match - a.match).slice(0, 30));
}

const SHORT = [
  ['0-3', 'Under 3h'],
  ['3-5', '3–5h'],
  ['5-8', '5–8h'],
  ['8-', '8h+'],
];
const shortPick = persisted('discShort', '0-3');
function ShortListens() {
  const pick = useStore(shortPick);
  const label = SHORT.find((x) => x[0] === pick)?.[1] || '';
  const load = moodShelf(() => tasteTopics().map((g) => g.au || g.name), { hours: pick, sort: byRating });
  return (
    <section class="d-short">
      {/* The heading with its length chips under it; the covers right after (no note, no big buttons). */}
      <div class="d-shorthead">
        <h3>Short listens</h3>
        <button class="d-more" onClick={() => nav.push('shelf', { title: `Short listens · ${label}`, subtitle: 'Your topics, best rated first', load })}>
          More <Icon name="arrow" size={15} />
        </button>
      </div>
      <div class="d-minichips">
        {SHORT.map(([k, l]) => (
          <button class={pick === k ? 'on' : ''} onClick={() => shortPick.set(k)}>
            {l}
          </button>
        ))}
      </div>
      <Row key={pick} title="" load={async () => tagged(await load())} cacheKey={'discShort' + pick} deps={[pick]} />
    </section>
  );
}

/** Series you're in: the next book, with how far through the series you are. */
function ContinueSeries() {
  const [cards, setCards] = useState(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const mine = Object.values(progress.get())
        .filter((p) => p?.book?.title && p.book.kind !== 'text' && p.book.source !== 'pod')
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      const done = new Set();
      const out = [];
      for (const p of mine.slice(0, 25)) {
        const s = seriesOf(p.book);
        if (!s?.name || done.has(s.name.toLowerCase())) continue;
        done.add(s.name.toLowerCase());
        const books = await seriesBooks(s.name, p.book.author).catch(() => []);
        if (books.length < 2) continue;
        const list = statusIn(books);
        const next = nextIn(list);
        if (!next || next.state === 'reading') continue; // a book in progress is on Home already
        out.push({ name: s.name, next: next.book, n: list.indexOf(next) + 1, total: list.length, finished: list.filter((x) => x.state === 'finished').length });
        if (out.length >= 2) break;
      }
      if (alive) setCards(out);
    })();
    return () => (alive = false);
  }, []);
  if (!cards?.length) return null;
  return (
    <section class="d-sec">
      <Head icon="layers" title="Continue a series" />
      {cards.map((c) => (
        <button class="d-card d-series" onClick={() => nav.push('book', { book: c.next })}>
          <Cover book={c.next} />
          <div class="d-series-m">
            <b>{c.name}</b>
            <small>
              Next: {mainTitle(c.next.title)} · {c.n} of {c.total}
            </small>
            <div class="d-prog">
              <i style={{ width: `${Math.round((c.finished / c.total) * 100)}%` }} />
            </div>
          </div>
          <span class="d-play">
            <Icon name="play" size={18} solid />
          </span>
        </button>
      ))}
    </section>
  );
}

// ---- For you ----------------------------------------------------------------------
/** One strong pick from your taste, opened ready to play (the 🎲 by the tabs). */
// Picks already shown this session: the dice doesn't land on them again until all have been seen.
const shown = new Set();
/** `again`: from the book page's own 🎲 — that page is swapped for the next pick (Back still goes to Discover). */
export async function surprise(again = false) {
  const list = (cachedRow('homeRec') || []).length ? cachedRow('homeRec') : await recommendedForYou();
  const top = (list || []).filter((b) => b?.title).slice(0, 15);
  if (!top.length) return;
  let fresh = top.filter((b) => !shown.has(b.uid || b.title));
  if (!fresh.length) (shown.clear(), (fresh = top));
  const pick = fresh[Math.floor(Math.random() * fresh.length)];
  shown.add(pick.uid || pick.title);
  nav[again ? 'replace' : 'push']('book', { book: pick, surprise: true });
}

/**
 * For you: covers on the first screen. Each row shows last time's books at once (then fresh ones)
 * and only appears when it has books — no empty grey boxes, nothing important left at the bottom.
 */
function ForYou() {
  const enjoyed = useMemo(() => tasteShelves().find((sh) => sh.key.startsWith('enjoyed:')), []);
  const anchor = useMemo(() => anchorBooks(1)[0], []);
  return (
    <div class="d-rows">
      <Row title="Picked for you" eyebrow="Your taste" look="shelf" icon="sparkle" load={recommendedForYou} cacheKey="discPicked" onMore={() => nav.push('shelf', { title: 'Picked for your taste', subtitle: 'Best matches for you', load: recommendedForYou })} />
      {enjoyed && anchor && (
        <Row title="Because you enjoyed" eyebrow="More like it" subtitle={mainTitle(anchor.title)} icon="star" load={enjoyed.load} cacheKey={'discEnjoyed:' + anchor.uid} onMore={() => nav.push('shelf', { title: enjoyed.title, subtitle: enjoyed.subtitle, load: enjoyed.load })} />
      )}
      <ShortListens />
      <ContinueSeries />
      <Row title="Hidden gems you own" eyebrow="Your shelves" subtitle="On your server or this phone, never started" icon="gem" load={hiddenGems} cacheKey="discGems" onMore={() => nav.push('shelf', { title: 'Hidden gems you own', subtitle: 'Never started, best match first', load: hiddenGems })} />
    </div>
  );
}

// ---- Moods --------------------------------------------------------------------------
const MOODS = [
  ['mind', 'brain', 'Mind-bending', 'Big ideas', 265, ['popular science', 'big ideas']],
  ['calm', 'moon', 'Wind down', 'Calm, gentle', 205, ['cozy', 'nature writing', 'meditation']],
  ['rush', 'bolt', 'Can’t stop', 'Feel the rush', 8, ['thriller', 'science fiction']],
  ['grow', 'sprout', 'Inspiring', 'Be your best', 45, ['self development', 'personal success']],
  ['fun', 'smile', 'Funny', 'Laugh out loud', 330, ['humor', 'comedy memoir']],
  ['epic', 'map', 'Escape', 'Epic worlds', 150, ['epic fantasy', 'space opera']],
];
const LENGTHS = [
  ['', 'Any'],
  ['0-5', 'Under 5h'],
  ['5-12', '5–12h'],
  ['12-', '12h+'],
];
const KINDS = [
  ['', 'Both'],
  ['fic', 'Fiction'],
  ['non', 'Non-fiction'],
];
export const moodPick = persisted('discMood', { mood: 'mind', hours: '', kind: '' });
function Moods() {
  const pick = useStore(moodPick);
  const m = MOODS.find((x) => x[0] === pick.mood) || MOODS[0];
  const [items, setItems] = useState(null);
  useEffect(() => {
    let alive = true;
    setItems(null);
    moodShelf(m[5], { hours: pick.hours })()
      .then((r) => alive && setItems(r))
      .catch(() => alive && setItems([]));
    return () => (alive = false);
  }, [pick.mood, pick.hours]);
  const shown = items && tagged(items.filter((b) => (pick.kind === 'fic' ? isFiction(b) : pick.kind === 'non' ? !isFiction(b) : true)));
  return (
    <section class="d-sec d-compact">
      <JdHead title={`${MOOD_EMOJI[m[0]]} ${m[2]}`} note={`${m[3]} · best match first, not in your library`} />
      {!shown ? (
        <div class="grid">{Array.from({ length: 6 }, () => <Skeleton />)}</div>
      ) : shown.length ? (
        <JournalGallery items={shown} />
      ) : (
        <p class="muted">Nothing for this mix — try another length or All.</p>
      )}
    </section>
  );
}
const MOOD_EMOJI = { mind: '🧠', calm: '🌙', rush: '⚡', grow: '🌱', fun: '😄', epic: '🗺️' };

// ---- Genres and Lists ----------------------------------------------------------------
const FAV_GENRES = [
  ['🧠', 'Psychology', 'Psychology & Human Behavior'],
  ['🧬', 'Science', 'Science & Biology'],
  ['🔭', 'Cosmos', 'Cosmos & Physics'],
  ['🏛', 'History', 'History & Civilization'],
  ['💰', 'Money', 'Money, Economics & Capitalism'],
  ['🕉', 'Spirituality', 'Spirituality & Consciousness'],
];
const genrePick = persisted('discGenre', 'Psychology & Human Behavior');
// How a genre's books are ordered: top rated (stars steadied by how many rated) or best match.
const genreOrder = persisted('discGenreOrder', 'rated');
/** Genres: your favourites first, then every genre, as one row of chips — the books right under. */
function Genres() {
  const want = useStore(genrePick);
  const order = useStore(genreOrder);
  const favs = FAV_GENRES.map(([icon, label, name]) => ({ icon, label, g: GENRES.find((x) => x.name === name) })).filter((x) => x.g);
  const rest = GENRES.filter((g) => !favs.some((f) => f.g.name === g.name)).map((g) => ({ icon: '', label: g.name.replace(/\u2011/g, '-'), g }));
  const all = [...favs, ...rest];
  const cur = all.find((x) => x.g.name === want) || all[0];
  const [items, setItems] = useState(null);
  useEffect(() => {
    let alive = true;
    setItems(null);
    moodShelf([cur.g.au || cur.g.ia?.split(' OR ')[0] || cur.g.name])()
      .then((r) => alive && setItems(r))
      .catch(() => alive && setItems([]));
    return () => (alive = false);
  }, [cur.g.name]);
  return (
    <section class="d-sec d-compact">
      <JdHead title={cur.label} note={order === 'rated' ? 'Top rated first' : 'Best match for you first'} more={() => nav.push('browse', { genre: cur.g })} />
      {!items ? <div class="grid">{Array.from({ length: 6 }, () => <Skeleton />)}</div> : items.length ? <JournalGallery items={tagged(order === 'rated' ? [...items].sort(byRating) : items)} /> : <p class="muted">Nothing here right now — try another genre.</p>}
    </section>
  );
}

function Lists() {
  return (
    <section class="d-rows">
      <TopLists />
      <Row title="Trending this week" eyebrow="This week" look="shelf" subtitle="Best sellers in your topics" icon="flame" cacheKey="discTrend" load={trending} deps={[]} onMore={() => nav.push('shelf', { title: 'Trending this week', subtitle: 'Best sellers in your topics', load: trending })} />
      <Row title="Top audiobooks" eyebrow="The chart" look="numbered" subtitle="Apple Books charts" icon="chart" cacheKey="itTop" load={() => itunes.top()} deps={[]} onMore={() => nav.push('shelf', { title: 'Top audiobooks', subtitle: 'Apple Books charts', load: () => itunes.top() })} />
      <Row title="New audiobooks" eyebrow="Just out" look="list" subtitle="Released this year" icon="sparkle" cacheKey="itNew" load={() => itunes.newest()} deps={[]} onMore={() => nav.push('shelf', { title: 'New audiobooks', subtitle: 'Released this year', load: () => itunes.newest() })} />
    </section>
  );
}

/** Tabs and the chosen tab's content. */
// ---- Free classics -----------------------------------------------------------------
// First visit: the phone's language (a choice you made is kept). Same list as lib/freeclassics.js.
const FREE_CODES = 'en hi de fr es it pt nl ru pl uk el la sv da fi hu cs he ar ta bn ur zh ja tl eo'.split(' ');
const phoneLang = String((typeof navigator !== 'undefined' && navigator.language) || 'en').slice(0, 2).toLowerCase();
const freeLook = persisted('freeClassics', { lang: FREE_CODES.includes(phoneLang) ? phoneLang : 'en', genre: '', sort: 'popular' });
// The last list for each choice of language / genre / order: shown at once next time while it's
// fetched again (a day at most), so the tab doesn't open on empty boxes.
const freeSeen = persisted('freeClassicsSeen', {}, { delay: 2000 });
const FREE_KEEP = 864e5;
/**
 * Public-domain audiobooks to browse, free to stream: LibriVox's catalogue (on the Internet
 * Archive) and Project Gutenberg's human-read audiobooks — one list, each book once, with
 * where it plays from on each card. (Free catalogues stay out of search; this is their place.)
 */
function FreeClassics() {
  const f = useStore(freeLook);
  const key = `${f.lang}|${f.genre}|${f.sort}`;
  const seen = () => {
    const s = freeSeen.get()[key];
    return s && Date.now() - s.at < FREE_KEEP ? s.items : null;
  };
  const [items, setItems] = useState(seen);
  const [err, setErr] = useState('');
  const [why, setWhy] = useState(false);
  useEffect(() => {
    let live = true;
    setItems(seen());
    setErr('');
    Promise.all([import('../../sources/archive.js'), import('../../sources/gutenbergaudio.js'), import('../lib/freeclassics.js')]).then(async ([ia, gba, fc]) => {
      const code = fc.LANGS.find((x) => x[0] === f.lang)?.[3] || '';
      // Each list shows as soon as it arrives (LibriVox is quick; Gutenberg's catalogue is often slow).
      let lv, gb;
      let left = 2;
      const show = () => {
        if (!live) return;
        const merged = fc.mergeFree([['LibriVox', (lv || []).map((b) => ({ ...b, via: 'lv' }))], ['Gutenberg', gb || []]]);
        left--;
        if (merged.length) {
          setItems(merged);
          // The 8 choices used last are kept (a few KB each), not every combination ever tried.
          if (!left) freeSeen.set((m) => Object.fromEntries([...Object.entries({ ...m, [key]: { at: Date.now(), items: merged.slice(0, 60) } })].sort((x, y) => y[1].at - x[1].at).slice(0, 8)));
        } else if (!left) {
          if (lv === null && gb === null) {
            if (!seen()) setErr("LibriVox and Gutenberg aren't answering right now — try again in a minute");
          } else setItems((cur) => cur || []);
        }
      };
      ia.query(fc.iaQuery(f.lang, f.genre), { sort: f.sort === 'new' ? 'addeddate desc' : 'downloads desc', rows: 48 })
        .catch(() => null)
        .then((r) => ((lv = r), show()));
      gba
        .list({ ...(code ? { languages: code } : {}), ...(f.genre ? { topic: f.genre } : {}), ...(f.sort === 'new' ? { sort: 'descending' } : {}) })
        .catch(() => null)
        .then((r) => ((gb = r), show()));
    });
    return () => (live = false);
  }, [key]);
  return (
    <section class="d-sec d-compact free-classics">
      <JdHead title="Free classics" note={f.sort === 'new' ? 'Newest first' : 'Most listened first'} info={() => setWhy(!why)} />
      {why && <p class="d-hint">Public-domain audiobooks read by volunteers (LibriVox, Project Gutenberg) — free to listen, nothing to sign up for. Public domain in the US; a few may still be in copyright where you live.</p>}
      {err && !items?.length ? <p class="muted pad-s">{err}</p> : !items ? <div class="grid">{Array.from({ length: 6 }, () => <Skeleton />)}</div> : items.length ? <JournalGallery items={items} /> : <p class="muted pad-s">Nothing here with these choices — try another genre or language.</p>}
    </section>
  );
}
// The chip lists live in lib/freeclassics.js (loaded with the tab).
function useFreeLists() {
  const [l, setL] = useState([[['en', 'English']], [['', 'All']]]);
  useEffect(() => {
    import('../lib/freeclassics.js').then((m) => setL([m.LANGS.map(([k, n]) => [k, n]), m.GENRES]));
  }, []);
  return l;
}

/** The journal heading over a tab's books: a serif title, a quiet note, See all → when there's more. */
function JdHead({ title, note, more, info }) {
  return (
    <div class="jd-sec">
      <h2>
        {title}
        {info && (
          <button class="d-info" aria-label="What are these?" onClick={info}>
            ⓘ
          </button>
        )}
      </h2>
      {(note || more) && (
        <p>
          {note}
          {more && (
            <button class="link-btn" onClick={more}>
              See all →
            </button>
          )}
        </p>
      )}
    </div>
  );
}

/** One dropdown pill: a native list (light, works with every phone's own picker). */
function Pick({ value, options, onChange, label }) {
  return (
    <label class={'jd-pill' + (value ? ' set' : '')}>
      <select value={value} aria-label={label} onChange={(e) => onChange(e.currentTarget.value)}>
        {options.map(([k, l]) => (
          <option value={k}>{l}</option>
        ))}
      </select>
    </label>
  );
}

/** Every choice for the tab you're on, collapsed into one row of pills (owner, 28 Dec — like Dipash). */
function Pills({ tab, lang }) {
  const mood = useStore(moodPick);
  const genre = useStore(genrePick);
  const order = useStore(genreOrder);
  const f = useStore(freeLook);
  const [FREE_LANGS, FREE_GENRES] = useFreeLists();
  const setMood = (p) => moodPick.set((x) => ({ ...x, ...p }));
  const setFree = (p) => freeLook.set({ ...f, ...p });
  const genres = [...FAV_GENRES.map(([icon, label, name]) => [name, `${icon} ${label}`]), ...GENRES.filter((g) => !FAV_GENRES.some((x) => x[2] === g.name)).map((g) => [g.name, g.name.replace(/\u2011/g, '-')])];
  return (
    <>
      <Pick label="Show" value={tab} options={TABS} onChange={(v) => discTab.set(v)} />
      {tab === 'moods' && (
        <>
          <Pick label="Mood" value={mood.mood} options={MOODS.map(([k, , t]) => [k, `${MOOD_EMOJI[k]} ${t}`])} onChange={(v) => setMood({ mood: v })} />
          <Pick label="Length" value={mood.hours} options={LENGTHS.map(([k, l]) => [k, k ? l : 'Any length'])} onChange={(v) => setMood({ hours: v })} />
          <Pick label="Fiction or not" value={mood.kind} options={KINDS.map(([k, l]) => [k, k ? l : 'All kinds'])} onChange={(v) => setMood({ kind: v })} />
        </>
      )}
      {tab === 'genres' && (
        <>
          <Pick label="Genre" value={genre} options={genres} onChange={(v) => genrePick.set(v)} />
          <Pick label="Order" value={order} options={[['rated', 'Top rated'], ['match', 'Best match']]} onChange={(v) => genreOrder.set(v)} />
        </>
      )}
      {tab === 'free' && (
        <>
          <Pick label="Language" value={f.lang} options={FREE_LANGS} onChange={(v) => setFree({ lang: v })} />
          <Pick label="Genre" value={f.genre} options={FREE_GENRES.map(([k, l]) => [k, k ? l : 'All genres'])} onChange={(v) => setFree({ genre: v })} />
          <Pick label="Order" value={f.sort === 'new' ? 'new' : 'popular'} options={[['popular', 'Most listened'], ['new', 'Newest']]} onChange={(v) => setFree({ sort: v })} />
        </>
      )}
      {/* Books in another language: that language's Audible store (Free has its own choice). */}
      {tab !== 'free' && <Pick label="Books in" value={lang} options={[['', 'English'], ...Object.entries(MARKETS).map(([k, [, , name]]) => [k, name])]} onChange={(v) => booksIn.set(v)} />}
    </>
  );
}

export function DiscoverBrowse() {
  const tab = useStore(discTab);
  const lang = useStore(booksIn);
  const [busy, setBusy] = useState(false);
  useStore(settings);
  return (
    <div class="disc2">
      <div class="jd-pills">
        <Pills tab={tab} lang={lang} />
        <button class="d-dice" aria-label="Surprise me: one strong pick for you" title="Surprise me" disabled={busy} onClick={() => (setBusy(true), surprise().finally(() => setBusy(false)))}>
          {busy ? <span class="spinner small" /> : '🎲'}
        </button>
      </div>
      <div key={lang}>{tab === 'moods' ? <Moods /> : tab === 'genres' ? <Genres /> : tab === 'lists' ? (
            <>
              <BooksBehindFilms />
              <Lists />
            </>
          ) : tab === 'free' ? <FreeClassics /> : <ForYou />}</div>
    </div>
  );
}
