import { useEffect, useRef, useState } from 'preact/hooks';
import { memo, lazy, Suspense } from 'preact/compat';
import { Grid, Empty, Skeleton, AskButton } from '../components/common.jsx';
import { Icon } from '../components/icons.jsx';
import { searchAll, SOURCES, sourceRank } from '../sources/index.js';
import { persisted, useStore, settings } from '../lib/store.js';
import { STORE } from '../lib/edition.js';
import { nav } from '../lib/nav.js';
import { BooksellerAnswer, askNow, looksLikeRequest } from '../components/bookseller.jsx';
import { SourceResults } from '../components/source-results.jsx';
import { sourceAddons } from '../sources/sourceaddons.js';
import { RelatedRows } from '../components/related.jsx';
import { PasteLink, isLink } from '../components/paste-link.jsx';
import { aiOn } from '../lib/ai.js';
import { DiscoverBrowse } from '../components/discover-tabs.jsx';
import { foreground } from '../lib/foreground.js';

const recent = persisted('recentSearches', []);
let pendingQuery = '';

/** Jump to the Discover tab with a query already typed in. */
// Discover stays alive between tab switches: an open screen gets the query directly.
const searchSubs = new Set();
export function openSearch(q) {
  pendingQuery = q;
  if (searchSubs.size) {
    searchSubs.forEach((f) => f(q));
    pendingQuery = '';
  }
  nav.tab('discover');
}
const FILTERS = [
  ['all', 'All'],
  ['audio', 'Listen'],
  ['text', 'Read'],
  ['discover', 'Discover'],
];

export function Discover() {
  const [q, setQ] = useState(() => {
    const p = pendingQuery;
    pendingQuery = '';
    return p;
  });
  const [term, setTerm] = useState('');
  const [results, setResults] = useState({});
  const [pending, setPending] = useState(0);
  const [filter, setFilter] = useState('all');
  const history = useStore(recent);
  // Recent searches show only while you're in the search box (as suggestions), not on the page after.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const f = (x) => setQ(x);
    searchSubs.add(f);
    return () => searchSubs.delete(f);
  }, []);
  const inputRef = useRef();

  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (term.length < 2 || isLink(term)) return setResults({});
    let alive = true;
    setResults({});
    setPending(1);
    foreground(searchAll(term, (src, items, err) => {
      if (!alive) return;
      setResults((r) => ({ ...r, [src]: { items, err } }));
    })).then(() => alive && setPending(0));
    return () => (alive = false);
  }, [term]);

  const commit = (enter) => {
    if (enter && aiOn() && looksLikeRequest(q)) askNow(q);
    if (term.length < 2) return;
    recent.set((h) => [term, ...h.filter((x) => x.toLowerCase() !== term.toLowerCase())].slice(0, 8));
  };

  return (
    <div class="screen discover">
      <div class="screen-head">
        <h1 class="screen-title">Discover</h1>
      </div>
      {/* One search box, always there: type, describe what you want, or paste a link — the camera
          (a photo, a screenshot) and Ask sit inside it. (Before: a line of text, a "Try…" line and
          three icons took the space above the books.) */}
      <div class="search-box d-search">
        <Icon name="search" size={20} />
        <input
          ref={inputRef}
          value={q}
          placeholder={aiOn() ? 'Search or ask for a book' : 'Search, or paste a link'}
          onInput={(e) => setQ(e.currentTarget.value)}
          onKeyDown={(e) => e.key === 'Enter' && (commit(true), e.currentTarget.blur())}
          onFocus={() => setTyping(true)}
          onBlur={() => (commit(), setTimeout(() => setTyping(false), 200))}
          enterkeyhint="search"
        />
        {q ? (
          <button class="icon-btn" onClick={() => setQ('')} aria-label="Clear">
            <Icon name="close" size={18} />
          </button>
        ) : (
          <>
            <button class="icon-btn" aria-label="Find books from a photo, a screenshot or a link" onClick={() => nav.push('find', {})}>
              <Icon name="camera" size={19} />
            </button>
            <AskButton />
          </>
        )}
      </div>

      {isLink(q) ? (
        <PasteLink q={q} />
      ) : term.length < 2 ? (
        <>
          {typing && history.some((h) => !q.trim() || h.toLowerCase().includes(q.trim().toLowerCase())) && (
            <section class="recent">
              <h3>Recent</h3>
              <div class="chips">
                {history.filter((h) => !q.trim() || h.toLowerCase().includes(q.trim().toLowerCase())).map((h) => (
                  <button class="pill" onMouseDown={(e) => e.preventDefault()} onClick={() => setQ(h)}>
                    {h}
                  </button>
                ))}
                <button class="pill ghost" onMouseDown={(e) => e.preventDefault()} onClick={() => recent.set([])}>
                  Clear
                </button>
              </div>
            </section>
          )}
          <DiscoverBrowse />
        </>
      ) : (
        <Results results={results} filter={filter} setFilter={setFilter} term={term} pending={pending} />
      )}
      <div class="footer-space" />
    </div>
  );
}

// Results are drawn separately from the search box so typing doesn't redraw every grid.
// Royal Road (full edition only: the store edition names no site, so it isn't even in that build).
// Off for now (owner, 28 Dec: they don't work on the phone — MangaDex blocked, Royal Road asks for a
// human check). The code stays: set OFF_FOR_NOW to false to bring both back.
const OFF_FOR_NOW = true;
const WebNovels = import.meta.env.VITE_EDITION === 'store' || OFF_FOR_NOW ? null : lazy(() => import('../components/web-novels.jsx').then((m) => ({ default: m.WebNovels })));
const MangaResults = import.meta.env.VITE_EDITION === 'store' || OFF_FOR_NOW ? null : lazy(() => import('../components/manga-results.jsx').then((m) => ({ default: m.MangaResults })));

const Results = memo(function Results({ results, filter, setFilter, term, pending }) {
  const groups = Object.entries(results)
    .map(([src, r]) => [src, r.items.filter((b) => filter === 'all' || b.kind === filter)])
    .filter(([, items]) => items.length)
    .sort((a, b) => sourceRank(a[0]) - sourceRank(b[0]));
  const total = groups.reduce((a, [, i]) => a + i.length, 0);
  // Seed for "related" rows: the top Audible hit, else the first result anywhere.
  const seed = results.au?.items?.[0] || groups.flatMap(([, i]) => i).find((b) => b.kind !== 'text') || null;
  return (
    <>
      {aiOn() && term.split(/\s+/).length >= 3 && <BooksellerAnswer q={term} />}
      <div class="segmented">
        {FILTERS.map(([k, label]) => (
          <button class={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>
      {pending > 0 && !total && <div class="grid">{Array.from({ length: 6 }, () => <Skeleton />)}</div>}
      {groups.map(([src, items]) => (
        <ResultGroup key={src} src={src} items={items} />
      ))}
      {sourceAddons().length > 0 && (filter === 'all' || filter === 'audio' || filter === 'text') && <SourceResults query={term} title={term} />}
      {MangaResults && !STORE && settings.get().mangadex !== false && (filter === 'all' || filter === 'text') && (
        <Suspense fallback={null}>
          <MangaResults term={term} />
        </Suspense>
      )}
      {WebNovels && !STORE && settings.get().webNovels !== false && (filter === 'all' || filter === 'text') && (
        <Suspense fallback={null}>
          <WebNovels term={term} />
        </Suspense>
      )}
      {(results.au || !pending) && seed && <RelatedRows book={seed} label={seed.title} />}
      {!pending && !total && !sourceAddons().length && (
        <Empty icon="search" title="No matches">
          Nothing found for “{term}”. Try an author's surname or a shorter title.
        </Empty>
      )}
    </>
  );
});

const FIRST = 9;
function ResultGroup({ src, items }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, FIRST);
  return (
    <section class="result-group">
      <h3 class="section-label" style={{ '--h': SOURCES[src].hue }}>
        <span class="dot" /> {SOURCES[src].name} <small>{items.length}</small>
      </h3>
      <Grid items={shown} />
      {items.length > FIRST && (
        <button class="btn ghost-wide" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${items.length}`}
        </button>
      )}
    </section>
  );
}
