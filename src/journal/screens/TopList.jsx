// One top list (owner, 29 Dec): its own order, or re-sorted — highest rated, shortest listen — and
// filtered: 🎧 has an audiobook · 📖 free ebook · not read yet. Covers, stars and marks load for the
// lines on screen; sorting or filtering by them looks the whole list up, a few at a time.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { TopBar, Cover, withMeta, Skeleton } from '../components/common.jsx';
import { Stars, Marks, useFormats } from '../components/stars.jsx';
import { useMeta } from '../lib/meta.js';
import { nav } from '../lib/nav.js';
import { longPress } from '../components/book-actions.jsx';
import { useStore, progress, library } from '../../lib/store.js';
import { alreadyRead, myRatings } from '../lib/taste.js';
import { statusMap, titleKey, formatsNow, checkAll } from '../lib/toplists.js';
import { tileRatingNow } from '../lib/ratings.js';
import { fmtDuration } from '../../lib/format.js';

const SORTS = [
  ['list', 'List order'],
  ['rated', 'Highest rated'],
  ['short', 'Shortest listen'],
];
const BADGE = { read: 'Read', started: 'Started', have: 'Yours' };

function TopLine({ book: raw, n, status }) {
  const meta = useMeta(raw);
  const b = withMeta(raw, meta);
  const f = useFormats(raw);
  const mins = f?.min || 0;
  return (
    <div class="jr-line tl-line" role="button" onClick={() => nav.push('book', { book: b })} {...longPress(() => b)}>
      <em class={'jr-n' + (String(n).length > 2 ? ' tl-year' : '')}>{n}</em>
      <Cover book={b} />
      <div class="jr-line-text">
        <b>{b.title}</b>
        <span class="jr-caps">
          {[String(b.author || '').split(',')[0], b.year, raw.weeks > 1 ? `${raw.weeks} weeks on list` : raw.weeks === 1 ? 'New this week' : '', mins ? fmtDuration(mins * 60) : ''].filter(Boolean).join(' · ')}
          {' '}
          <Stars book={raw} />
          <Marks f={f} />
          {status && <span class={'tl-badge ' + status}>{BADGE[status]}</span>}
        </span>
      </div>
    </div>
  );
}

export function TopList({ list, books: given, load, title, from, note }) {
  const [books, setBooks] = useState(given || null);
  const [err, setErr] = useState('');
  const [sort, setSort] = useState('list');
  const [want, setWant] = useState({ audio: false, ebook: false, unread: false });
  const [step, setStep] = useState(null); // [done, total] while looking the list up
  const [tick, setTick] = useState(0);
  const [shown, setShown] = useState(20);
  const more = useRef(null);
  const prog = useStore(progress);
  const lib = useStore(library);
  const read = useStore(alreadyRead);
  const rated = useStore(myRatings);
  const status = useMemo(() => statusMap({ progress: prog, library: lib, alreadyRead: read, myRatings: rated }), [prog, lib, read, rated]);

  useEffect(() => {
    if (given || !load) return;
    let alive = true;
    load().then((r) => alive && setBooks(r), (e) => alive && setErr(e?.message || 'Couldn’t load'));
    return () => (alive = false);
  }, []);

  // Sorting / filtering by stars, length or format needs the whole list looked up.
  const needStars = sort === 'rated';
  const needAll = needStars || sort === 'short' || want.audio || want.ebook;
  useEffect(() => {
    if (!needAll || !books?.length) return;
    let alive = true;
    setStep([0, books.length]);
    checkAll(books, { stars: needStars, alive: () => alive, onStep: (d, t) => alive && (setStep([d, t]), d % 5 === 0 && setTick((x) => x + 1)) }).then(() => alive && (setStep(null), setTick((x) => x + 1)));
    return () => (alive = false);
  }, [needAll, needStars, books]);

  const rows = useMemo(() => {
    if (!books) return null;
    let l = books.map((b, i) => ({ b, i }));
    if (want.unread) l = l.filter((x) => status.get(titleKey(x.b)) !== 'read');
    if (want.audio) l = l.filter((x) => formatsNow(x.b)?.a === 1);
    if (want.ebook) l = l.filter((x) => formatsNow(x.b)?.e === 1);
    if (sort === 'rated') l.sort((x, y) => (tileRatingNow(y.b)?.rating || 0) - (tileRatingNow(x.b)?.rating || 0) || x.i - y.i);
    if (sort === 'short') l.sort((x, y) => (formatsNow(x.b)?.min || 1e9) - (formatsNow(y.b)?.min || 1e9) || x.i - y.i);
    return l;
  }, [books, sort, want, status, tick]);

  // More lines as you scroll (covers and stars load only for what's shown).
  useEffect(() => {
    const el = more.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && setShown((s) => s + 20), { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [rows?.length > shown]);

  const head = rows || [];
  const readCount = books ? books.filter((b) => status.get(titleKey(b)) === 'read').length : 0;
  const nameOf = list?.title || title;
  const label = (x) => (x.b.prizeYear ? x.b.prizeYear : sort === 'list' && x.b.rank ? String(x.b.rank).padStart(2, '0') : String(head.indexOf(x) + 1).padStart(2, '0'));
  return (
    <div class="screen toplist">
      <TopBar title="" />
      <div class="pad tl-head">
        <div class="jr-eye">{list?.from || from}</div>
        <h1 class="tl-title">{nameOf}</h1>
        <p class="tl-note">{list?.note || note}</p>
        {books?.length > 0 && (
          <>
            <p class="tl-count">
              {books.length} books{readCount ? ` · you’ve read ${readCount}` : ''}
            </p>
            {readCount > 0 && (
              <div class="tl-prog">
                <i style={{ width: Math.round((readCount / books.length) * 100) + '%' }} />
              </div>
            )}
          </>
        )}
        <div class="tl-chips">
          {SORTS.map(([k, l]) => (
            <button class={'chip' + (sort === k ? ' on' : '')} onClick={() => setSort(k)}>
              {l}
            </button>
          ))}
        </div>
        <div class="tl-chips">
          <button class={'chip' + (want.audio ? ' on' : '')} onClick={() => setWant((w) => ({ ...w, audio: !w.audio }))}>
            🎧 Has audiobook
          </button>
          <button class={'chip' + (want.ebook ? ' on' : '')} onClick={() => setWant((w) => ({ ...w, ebook: !w.ebook }))}>
            📖 Free ebook
          </button>
          <button class={'chip' + (want.unread ? ' on' : '')} onClick={() => setWant((w) => ({ ...w, unread: !w.unread }))}>
            Not read yet
          </button>
        </div>
        {step && (
          <p class="tl-step">
            Checking {step[0]} of {step[1]}…
          </p>
        )}
      </div>
      <div class="pad jr-list look-numbered">
        {err ? (
          <p class="row-note bad">Couldn’t load: {err}</p>
        ) : !rows ? (
          Array.from({ length: 6 }, (_, i) => <Skeleton key={i} />)
        ) : rows.length ? (
          rows.slice(0, shown).map((x) => <TopLine key={x.b.uid} book={x.b} n={label(x)} status={status.get(titleKey(x.b))} />)
        ) : (
          <p class="row-note">{step ? 'Still checking…' : 'Nothing matches these filters.'}</p>
        )}
        {rows && rows.length > shown && <div ref={more} class="tl-more" />}
      </div>
      <div class="footer-space" />
    </div>
  );
}
