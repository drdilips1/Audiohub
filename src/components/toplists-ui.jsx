// Discover → Lists: the famous lists as cards, prize winners, and "best rated by genre & years".
import { useEffect, useMemo, useState } from 'preact/hooks';
import { nav } from '../lib/nav.js';
import { persisted, useStore, progress, library } from '../lib/store.js';
import { alreadyRead, myRatings } from '../lib/taste.js';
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

function ListCard({ list, status }) {
  const books = useMemo(() => booksOf(list), [list]);
  const read = books.filter((b) => status.get(titleKey(b)) === 'read').length;
  const fan = books.slice(0, 4);
  return (
    <button class="tl-card" style={{ '--h': list.hue }} onClick={() => openList(list)}>
      <span class="tl-card-from">{list.from}</span>
      <span class="tl-card-title">{list.title}</span>
      <span class="tl-fan">
        {fan.map((b, i) => (b.cover ? <img key={i} src={b.cover} alt="" loading="lazy" /> : <i key={i} style={{ '--k': i }} />))}
      </span>
      <span class="tl-card-count">
        {books.length} books{read ? ` · read ${read}` : ''}
      </span>
    </button>
  );
}

export function TopLists() {
  const lists = useLists();
  const status = useStatus();
  const tag = useStore(tagPick);
  const b = useStore(builder);
  if (!lists) return null;
  const famous = lists.filter((l) => l.kind !== 'prize' && (!tag || tagsOf(l).has(tag)));
  const prizes = lists.filter((l) => l.kind === 'prize' && (!tag || tagsOf(l).has(tag)));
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
