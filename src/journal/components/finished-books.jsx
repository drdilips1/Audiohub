// Library → Finished: this year's totals, then your finished books by year — when, how many
// days, your rating — with a Recap of the whole book and Listen / Read again.
import { useMemo, useState } from 'preact/hooks';
import { Cover, toast } from './common.jsx';
import { Icon } from '../../components/icons.jsx';
import { longPress } from './book-actions.jsx';
import { progress, useStore } from '../../lib/store.js';
import { nav, useBackClose } from '../lib/nav.js';
import { listenLog, readLog } from '../../lib/stats.js';
import { myRatings, rateKey } from '../lib/taste.js';
import { aiOn, aiReady, aiHint, askAi } from '../lib/ai.js';
import { finishedRows, byYear, yearTotals, timeByBook } from '../../lib/finished.js';

const when = (at) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const openBook = (b) => nav.push(b.kind === 'text' && /#ebook$/.test(b.uid) ? 'reader' : 'book', { book: b });

/** Start a finished book again from the beginning, and open it. */
function again(row) {
  const uid = row.book.uid;
  progress.set((all) => ({ ...all, [uid]: { ...all[uid], finished: false, finishedAt: undefined, percent: 0, track: 0, time: 0, global: 0, anchor: 0, startedAt: Date.now(), updatedAt: Date.now() } }));
  if (row.kind === 'text') nav.push('reader', { book: row.book });
  else nav.push('book', { book: row.book });
}

export function FinishedBooks({ items }) {
  const prog = useStore(progress);
  const listened = useStore(listenLog);
  const read = useStore(readLog);
  const rated = useStore(myRatings);
  const [recap, setRecap] = useState(null); // the row
  const [menu, setMenu] = useState(''); // uid with its ⋯ open
  const rows = useMemo(() => finishedRows(prog, timeByBook(listened, read), (b) => rated[rateKey(b)]), [prog, listened, read, rated]);
  const shown = new Set(rows.map((r) => r.book.uid));
  const elsewhere = items.filter((b) => !shown.has(b.uid) && !prog[b.uid]?.finished);
  const t = yearTotals(rows);
  return (
    <div class="finished pad">
      <div class="fin-stats">
        <div>
          <b>{t.count}</b>
          <small>this year</small>
        </div>
        <div>
          <b>{t.hours} h</b>
          <small>with them</small>
        </div>
        <div>
          <b>{t.avgDays ? `${t.avgDays} d` : '—'}</b>
          <small>average book</small>
        </div>
      </div>
      {byYear(rows).map(([year, list]) => (
        <section>
          <h3 class="fin-year">
            {year || 'Some time ago'} <small>{list.length}</small>
          </h3>
          <div class="fin-list">
            {list.map((r) => (
              <div class="fin-row">
                <button class="fin-open" {...longPress(() => r.book)} onClick={() => openBook(r.book)}>
                  <Cover book={r.book} />
                  <span>
                    <b>{r.book.title}</b>
                    <small>
                      {[r.at && `Finished ${when(r.at)}`, r.days && `in ${r.days} day${r.days > 1 ? 's' : ''}`, r.kind === 'text' ? 'read' : 'listened'].filter(Boolean).join(' · ')}
                    </small>
                    {r.stars > 0 && (
                      <small class="fin-stars" aria-label={`${r.stars} stars`}>
                        {'★'.repeat(r.stars)}
                        {'☆'.repeat(5 - r.stars)}
                      </small>
                    )}
                  </span>
                </button>
                {aiOn() && (
                  <button class="pill small" onClick={() => setRecap(r)}>
                    Recap
                  </button>
                )}
                <button class="icon-btn" aria-label="More" aria-expanded={menu === r.book.uid} onClick={() => setMenu(menu === r.book.uid ? '' : r.book.uid)}>
                  <Icon name="more" size={18} />
                </button>
                {menu === r.book.uid && (
                  <div class="fin-menu">
                    <button class="pill small" onClick={() => (setMenu(''), again(r))}>
                      {r.kind === 'text' ? 'Read again' : 'Listen again'}
                    </button>
                    <button class="pill small" onClick={() => (setMenu(''), nav.push('book', { book: r.book }))}>
                      Book page
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
      {elsewhere.length > 0 && (
        <section>
          <h3 class="fin-year">
            Read elsewhere <small>{elsewhere.length}</small>
          </h3>
          <div class="fin-list">
            {elsewhere.map((b) => (
              <div class="fin-row">
                <button class="fin-open" {...longPress(() => b)} onClick={() => nav.push('book', { book: b })}>
                  <Cover book={b} />
                  <span>
                    <b>{b.title}</b>
                    <small>{b.author}</small>
                  </span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
      {recap && <RecapSheet row={recap} close={() => setRecap(null)} />}
    </div>
  );
}

/** The whole book in a few lines (it's finished: spoilers are fine), from your AI key. */
function RecapSheet({ row, close }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useBackClose(true, close);
  const b = row.book;
  const run = async () => {
    if (!aiReady()) return toast(aiHint());
    setBusy(true);
    try {
      const prompt = `Recap the whole of the book "${b.title}"${b.author ? ` by ${b.author}` : ''} for someone who finished it a while ago: the main story, how it ends, and the main characters, in under 180 words of plain prose. Spoilers are fine. If you don't know this book, say so in one line rather than guessing.`;
      setText(String(await askAi(prompt)).trim());
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="sheet-backdrop" onClick={close}>
      <div class="sheet fin-recap" onClick={(e) => e.stopPropagation()}>
        <div class="sheet-handle" />
        <h3>{b.title}</h3>
        {text ? <p class="recap-text">{text}</p> : <p class="muted">The whole book in a few lines, endings included — to remember it, or before the next in the series.</p>}
        {!text && (
          <button class="btn primary" disabled={busy} onClick={run}>
            {busy ? <span class="spinner small" /> : <Icon name="sparkle" size={15} />} Recap the book
          </button>
        )}
        <button class="btn secondary" onClick={close}>
          Close
        </button>
      </div>
    </div>
  );
}
