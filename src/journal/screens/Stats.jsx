import { challenges } from '../../lib/challenges.js';
import { useMemo, useState } from 'preact/hooks';
import { TopBar, Cover } from '../components/common.jsx';
import { Icon } from '../../components/icons.jsx';
import { useStore, progress } from '../../lib/store.js';
import { listenLog, readLog, summary, flush, activity, removeActivity, clearActivity } from '../../lib/stats.js';
import { nav } from '../lib/nav.js';

const hm = (s) => {
  const m = Math.round((s || 0) / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m` : ''}`.trim();
};
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const hourLabel = (h) => (h === 0 ? '12a' : h < 12 ? `${h}a` : h === 12 ? '12p' : `${h - 12}p`);
const PARTS = [
  [5, 12, 'mornings'],
  [12, 17, 'afternoons'],
  [17, 21, 'evenings'],
  [21, 29, 'late at night'],
];

/** Listening stats: how much, when, what, and your streak. */
/** This month's Listener Challenges (lib/challenges.js): small goals from your own listening. */
function Challenges({ log, prog }) {
  const list = useMemo(() => challenges(log, prog), [log, prog]);
  const done = list.filter((c) => c.done >= 1).length;
  return (
    <section class="st-card st-challenges">
      <h3>This month's challenges</h3>
      <p class="st-note">{done ? `${done} of ${list.length} done — ` : ''}a fresh set every month</p>
      {list.map((c) => (
        <div class={'st-chal' + (c.done >= 1 ? ' won' : '')}>
          <span class="st-chal-ico">
            <Icon name={c.done >= 1 ? 'check' : c.icon} size={16} />
          </span>
          <div>
            <b>{c.title}</b>
            <small>{c.text}</small>
            <div class="progress-bar">
              <div style={{ width: Math.round(c.done * 100) + '%' }} />
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}

export function Stats() {
  flush(); // include what's been heard in the last few seconds
  const log = useStore(listenLog);
  const rlog = useStore(readLog);
  const prog = useStore(progress);
  // Listening (audiobooks, podcasts) or reading (ebooks).
  const [kind, setKind] = useState('listen');
  const reading = kind === 'read';
  const s = useMemo(() => summary(kind), [log, rlog, prog, kind]);
  const since = s.since ? new Date(s.since).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const peak = s.hours.indexOf(Math.max(...s.hours));
  const part = PARTS.find(([a, b]) => (peak >= a && peak < b) || (peak + 24 >= a && peak + 24 < b))?.[2];
  const avg30 = s.last30.reduce((a, d) => a + d.s, 0) / 30;
  return (
    <div class="screen stats-screen">
      <TopBar title={reading ? 'Reading stats' : 'Listening stats'} ask={false} />
      <div class="segmented st-kind">
        <button class={!reading ? 'on' : ''} onClick={() => setKind('listen')}>
          <Icon name="headphones" size={15} /> Listening
        </button>
        <button class={reading ? 'on' : ''} onClick={() => setKind('read')}>
          <Icon name="book" size={15} /> Reading
        </button>
      </div>


      <div class="st-tiles">
        <Tile label="Today" value={hm(s.today)} />
        <Tile label="This week" value={hm(s.week)} />
        <Tile label="Last 30 days" value={hm(s.month)} />
        <Tile label="All time" value={hm(s.allTime)} />
      </div>

      <div class="st-card st-streak">
        <div>
          <b>{s.streak}</b>
          <span>day streak</span>
        </div>
        <div>
          <b>{s.best}</b>
          <span>best streak</span>
        </div>
        <div>
          <b>{s.activeDays}</b>
          <span>{reading ? 'days read' : 'days listened'}</span>
        </div>
      </div>

      {!reading && <Challenges log={log} prog={prog} />}

      <section class="st-card">
        <h3>Last 30 days</h3>
        <p class="st-note">{avg30 > 0 ? `About ${hm(avg30)} a day on average` : (reading ? 'Your daily reading shows here' : 'Your daily listening shows here')}</p>
        <Bars
          values={s.last30.map((d) => d.s)}
          labels={s.last30.map((d, i) => (i % 7 === 2 || i === 29 ? new Date(d.day + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : ''))}
          tips={s.last30.map((d) => `${new Date(d.day + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${hm(d.s)}`)}
          highlight={29}
        />
      </section>

      <section class="st-card">
        <h3>Time of day</h3>
        <p class="st-note">{s.total > 0 && part ? `You ${reading ? 'read' : 'listen'} most ${part}` : `When you ${reading ? 'read' : 'listen'}, by hour`}</p>
        <Bars values={s.hours} labels={s.hours.map((_, h) => (h % 6 === 0 ? hourLabel(h) : ''))} tips={s.hours.map((v, h) => `${hourLabel(h)}–${hourLabel((h + 1) % 24)} · ${hm(v)}`)} highlight={s.total ? peak : -1} />
      </section>

      <section class="st-card">
        <h3>Days of the week</h3>
        <Bars values={s.weekdays} labels={WEEKDAYS} tips={s.weekdays.map((v, i) => `${WEEKDAYS[i]} · ${hm(v)}`)} highlight={s.total ? s.weekdays.indexOf(Math.max(...s.weekdays)) : -1} />
      </section>

      <div class="st-tiles">
        {!reading && <Tile label="Average speed" value={`${s.avgSpeed.toFixed(2).replace(/0$/, '')}×`} />}
        {!reading && <Tile label="Time saved by speed" value={hm(s.saved)} />}
        <Tile label="Finished this year" value={String(s.finishedThisYear)} />
        <Tile label="Books started" value={String(s.started)} />
      </div>

      {s.topBooks.length > 0 && (
        <section class="st-card">
          <h3>{reading ? 'Most read' : 'Most listened'}</h3>
          {s.topBooks.map(({ book, s: secs }) => (
            <button class="st-row" onClick={() => nav.push('book', { book })}>
              <Cover book={book} />
              <div>
                <b>{book.title}</b>
                <small>{book.author}</small>
                <div class="st-meter">
                  <div style={{ width: `${Math.max(4, (secs / s.topBooks[0].s) * 100)}%` }} />
                </div>
              </div>
              <em>{hm(secs)}</em>
            </button>
          ))}
        </section>
      )}

      {s.topAuthors.length > 1 && (
        <section class="st-card">
          <h3>Top authors</h3>
          {s.topAuthors.map(([name, secs]) => (
            <div class="st-author">
              <span>{name}</span>
              <div class="st-meter">
                <div style={{ width: `${Math.max(4, (secs / s.topAuthors[0][1]) * 100)}%` }} />
              </div>
              <em>{hm(secs)}</em>
            </div>
          ))}
        </section>
      )}

      {s.finished.length > 0 && (
        <section class="st-card">
          <h3>Finished · {s.finishedAll}</h3>
          {s.finished.map(({ book, at }) => (
            <button class="st-row" onClick={() => nav.push('book', { book })}>
              <Cover book={book} />
              <div>
                <b>{book.title}</b>
                <small>{book.author}</small>
              </div>
              <em>{at ? new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : ''}</em>
            </button>
          ))}
        </section>
      )}

      <History kind={kind} log={reading ? rlog : log} />

      <p class="st-foot">
        <Icon name="info" size={14} /> {reading ? 'Reading time (the reader open and in use, or reading aloud)' : 'Listening time'} is counted on this phone{since ? ` since ${since}` : ' from now on'}. All time and Most listened also include books from before, or from another device — as far as you've got into each; books started and finished come from all your books.
      </p>
      <div class="footer-space" />
    </div>
  );
}

function Tile({ label, value }) {
  return (
    <div class="st-tile">
      <b>{value}</b>
      <span>{label}</span>
    </div>
  );
}

/** Single-series bar chart; tap a bar to read its value. */
function Bars({ values, labels, tips, highlight = -1 }) {
  const [sel, setSel] = useState(-1);
  const max = Math.max(...values, 1);
  const n = values.length;
  const W = 100 / n;
  return (
    <div class="st-bars">
      <div class="st-tip">{sel >= 0 ? tips[sel] : ' '}</div>
      <svg viewBox="0 0 100 50" preserveAspectRatio="none" role="img" aria-label={tips.join('; ')}>
        <line x1="0" x2="100" y1="49.75" y2="49.75" class="st-base" />
        {values.map((v, i) => {
          const h = v > 0 ? Math.max(1.5, (v / max) * 46) : 0;
          return (
            <g onClick={() => setSel(sel === i ? -1 : i)}>
              <rect x={i * W} y="0" width={W} height="50" fill="transparent" />
              {h > 0 && <rect x={i * W + W * 0.18} y={49.5 - h} width={W * 0.64} height={h} rx={Math.min(1.2, W * 0.3)} class={'st-bar' + (i === sel ? ' sel' : i === highlight ? ' hi' : '')} />}
            </g>
          );
        })}
      </svg>
      <div class="st-labels" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
        {labels.map((l) => (
          <span>{l}</span>
        ))}
      </div>
    </div>
  );
}

/** Activity history (Ink & Echo): the time behind these stats, one line per book per day; remove one or clear all. */
function History({ kind, log }) {
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const list = useMemo(() => (open ? activity(kind) : []), [open, kind, log]);
  const verb = kind === 'read' ? 'reading' : 'listening';
  return (
    <section class="st-card st-history">
      <button class="st-history-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <h3>Activity history</h3>
        <Icon name={open ? 'up' : 'down'} size={16} />
      </button>
      {open && !list.length && <p class="muted small">No {verb} time recorded yet.</p>}
      {open &&
        (more ? list : list.slice(0, 30)).map((a) => (
          <div class="st-row st-hist-row" key={a.day + a.uid}>
            <Cover book={a.book} />
            <div>
              <b>{a.book.title || 'A book'}</b>
              <small>
                {new Date(a.day + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · {hm(a.secs)}
              </small>
            </div>
            <button class="icon-btn" aria-label={`Remove this ${verb} time`} onClick={() => removeActivity(kind, a.day, a.uid)}>
              <Icon name="close" size={16} />
            </button>
          </div>
        ))}
      {open && list.length > 30 && !more && (
        <button class="link-btn" onClick={() => setMore(true)}>
          Show all {list.length}
        </button>
      )}
      {open && list.length > 0 && (
        <button
          class="link-btn st-hist-clear"
          onClick={() => {
            if (confirm(`Clear all ${verb} history? Your progress and finished books stay.`)) clearActivity(kind);
          }}
        >
          Clear all {verb} history
        </button>
      )}
    </section>
  );
}
