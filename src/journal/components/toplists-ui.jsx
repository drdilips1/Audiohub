// Discover → Lists: the famous lists as cards, prize winners, and "best rated by genre & years".
import { useEffect, useMemo, useState } from 'preact/hooks';
import { nav } from '../lib/nav.js';
import { useMeta } from '../lib/meta.js';
import { withMeta } from './common.jsx';
import { cardCover } from '../../lib/format.js';
import { persisted, useStore, progress, library } from '../../lib/store.js';
import { alreadyRead, myRatings } from '../lib/taste.js';
import { nytLists, nytList } from '../../lib/nyt.js';
import { loadLists, booksOf, tagsOf, TAGS, GENRES, YEARS, MIN_STARS, statusMap, titleKey, bestRated } from '../lib/toplists.js';

const openList = (list) => nav.push('toplist', { list, books: booksOf(list) });
const tagPick = persisted('topListTag', '');
const builder = persisted('topBuilder', { genre: 'fantasy', years: '', min: 4 });

function useLists() {
  const [lists, setLists] = useState(null);
  useEffect(() => {
    let alive = true;
    loadLists().then((l) => alive && setLists(l));
    return () => (alive = false);
  }, []);
  return lists;
}
function useStatus() {
  const prog = useStore(progress);
  const lib = useStore(library);
  const read = useStore(alreadyRead);
  const rated = useStore(myRatings);
  return useMemo(() => statusMap({ progress: prog, library: lib, alreadyRead: read, myRatings: rated }), [prog, lib, read, rated]);
}

// Real covers on the cards (owner, 29 Dec, sample 1a): the list's first three, fanned. A cover comes from
// the book itself (NYT) or the usual looked-up details; until then, a soft block in the card's colour.
function FanCover({ book, k }) {
  const b = withMeta(book, useMeta(book.cover ? null : book));
  const [bad, setBad] = useState(false);
  return b.cover && !bad ? <img src={cardCover(b.cover)} alt="" loading="lazy" decoding="async" onError={() => setBad(true)} style={{ '--k': k }} /> : <i style={{ '--k': k }} />;
}
function ListCard({ list, status }) {
  const books = useMemo(() => booksOf(list), [list]);
  const read = books.filter((b) => status.get(titleKey(b)) === 'read').length;
  const fan = books.slice(0, 3);
  return (
    <button class="tl-card" style={{ '--h': list.hue }} onClick={() => openList(list)}>
      <span class="tl-card-from">{list.from}</span>
      <span class="tl-card-title">{list.title}</span>
      <span class="tl-fan">
        {fan.map((b, i) => (
          <FanCover key={b.uid} book={b} k={i} />
        ))}
      </span>
      <span class="tl-card-count">
        {books.length} books{read ? ` · read ${read}` : ''}
      </span>
    </button>
  );
}

function useNyt() {
  const [lists, setLists] = useState(null);
  useEffect(() => {
    let alive = true;
    nytLists().then((l) => alive && setLists(l), () => alive && setLists([]));
    return () => (alive = false);
  }, []);
  return lists;
}
const weekOf = (d) => {
  const t = Date.parse(d || '');
  return t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
};
function NytCard({ list }) {
  const open = () =>
    nav.push('toplist', {
      from: 'The New York Times',
      title: list.title,
      note: `Best sellers${list.date ? `, week of ${weekOf(list.date)}` : ''} · updated ${list.monthly ? 'monthly' : 'every week'}`,
      ranked: true,
      load: () => nytList(list.id).catch(() => list.books),
    });
  return (
    <button class="tl-card nyt" onClick={open}>
      <span class="tl-card-from">NYT Best Sellers</span>
      <span class="tl-card-title">{list.title}</span>
      <span class="tl-fan">
        {list.books.slice(0, 3).map((b, i) => (
          <FanCover key={i} book={b} k={i} />
        ))}
      </span>
      <span class="tl-card-count">{list.monthly ? 'This month' : weekOf(list.date) ? `Week of ${weekOf(list.date)}` : 'This week'}</span>
    </button>
  );
}

export function TopLists() {
  const lists = useLists();
  const status = useStatus();
  const nyt = useNyt();
  const tag = useStore(tagPick);
  const b = useStore(builder);
  if (!lists) return null;
  const famous = lists.filter((l) => l.kind !== 'prize' && l.kind !== 'year' && l.kind !== 'reader' && (!tag || tagsOf(l).has(tag)));
  const readers = lists.filter((l) => l.kind === 'reader' && (!tag || tagsOf(l).has(tag)));
  const fresh = lists.filter((l) => l.kind === 'year' && (!tag || tagsOf(l).has(tag)));
  const gr = (l) => (/^Goodreads/.test(l.from) ? 1 : 0); // juried prizes first, then readers' votes
  const prizes = lists.filter((l) => l.kind === 'prize' && (!tag || tagsOf(l).has(tag))).sort((a, b) => gr(a) - gr(b));
  const genreName = GENRES.find((g) => g[0] === b.genre)?.[1] || b.genre;
  const yearsName = YEARS.find((y) => y[0] === b.years)?.[1] || 'All time';
  const show = () =>
    nav.push('toplist', {
      from: 'Best rated',
      title: `${genreName} · ${yearsName}`,
      note: `Open Library readers’ ratings${b.min ? `, ★ ${b.min} and up` : ''}, books with plenty of ratings only`,
      load: () => bestRated(b.genre, b.years, b.min),
    });
  return (
    <section class="tl-sec">
      <div class="tl-chiprow">
        {TAGS.map(([k, l]) => (
          <button class={'chip' + (tag === k ? ' on' : '')} onClick={() => tagPick.set(k)}>
            {l}
          </button>
        ))}
      </div>
      {nyt?.length > 0 && (!tag || tag === 'fiction' || tag === 'nonfiction' || tag === 'new') && (
        <>
          <div class="jr-eye">This week</div>
          <h2 class="tl-h">NYT Best Sellers</h2>
          <p class="tl-sub">The New York Times lists, as they change</p>
          <div class="tl-cards">
            {nyt
              .filter((l) => !tag || tag === 'new' || l.kind === tag)
              .map((l) => (
                <NytCard key={l.id} list={l} />
              ))}
          </div>
        </>
      )}
      {fresh.length > 0 && (
        <>
          <div class="jr-eye">New books</div>
          <h2 class="tl-h">Must-reads of the year</h2>
          <p class="tl-sub">Critics’ picks of the best new books</p>
          <div class="tl-cards">
            {fresh.map((l) => (
              <ListCard key={l.id} list={l} status={status} />
            ))}
          </div>
        </>
      )}
      {famous.length > 0 && (
        <>
          <div class="jr-eye">The canon</div>
          <h2 class="tl-h">Best of all time</h2>
          <p class="tl-sub">Famous top-100 lists · see what you’ve read</p>
          <div class="tl-cards">
            {famous.map((l) => (
              <ListCard key={l.id} list={l} status={status} />
            ))}
          </div>
        </>
      )}
      {readers.length > 0 && (
        <>
          <div class="jr-eye">Readers’ favourites</div>
          <h2 class="tl-h">Voted by millions</h2>
          <p class="tl-sub">Goodreads readers’ best-loved books</p>
          <div class="tl-cards">
            {readers.map((l) => (
              <ListCard key={l.id} list={l} status={status} />
            ))}
          </div>
        </>
      )}
      {prizes.length > 0 && (
        <>
          <div class="jr-eye">Prize winners</div>
          <h2 class="tl-h">Every year’s winner</h2>
          <div class="tl-cards">
            {prizes.map((l) => (
              <ListCard key={l.id} list={l} status={status} />
            ))}
          </div>
        </>
      )}
      <div class="jr-eye">Make your own top 100</div>
      <h2 class="tl-h">Best rated by genre &amp; years</h2>
      <div class="tl-pick">
        <label>
          <span>Genre</span>
          <select value={b.genre} onChange={(e) => builder.set((x) => ({ ...x, genre: e.currentTarget.value }))}>
            {GENRES.map(([k, l]) => (
              <option value={k}>{l}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Years</span>
          <select value={b.years} onChange={(e) => builder.set((x) => ({ ...x, years: e.currentTarget.value }))}>
            {YEARS.map(([k, l]) => (
              <option value={k}>{l}</option>
            ))}
          </select>
        </label>
        <label>
          <span>At least</span>
          <select value={b.min} onChange={(e) => builder.set((x) => ({ ...x, min: Number(e.currentTarget.value) }))}>
            {MIN_STARS.map((m) => (
              <option value={m}>{m ? `★ ${m}` : 'Any'}</option>
            ))}
          </select>
        </label>
      </div>
      <button class="tl-go" onClick={show}>
        Show the top 100
      </button>
    </section>
  );
}
