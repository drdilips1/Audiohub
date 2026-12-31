import { useState } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { playStarts, slowest, summary, tipFor, secs } from '../lib/playstart.js';

// Settings → Playback: Play start timer. The last starts, from the tap on Play to the first sound,
// each step as a bar, the slowest step named, and what would make it faster.
const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60e3);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

function Bars({ rec }) {
  const steps = rec.steps.filter(([n]) => n !== 'Tap');
  const total = Math.max(1, steps.reduce((n, [, ms]) => n + ms, 0));
  return (
    <div class="ps-steps">
      {steps.map(([n, ms]) => (
        <div class="ps-step">
          <span class="ps-name">{n}</span>
          <span class="ps-bar"><i style={{ width: `${Math.max(3, (ms / total) * 100)}%` }} /></span>
          <span class="ps-sec">{secs(ms)}</span>
        </div>
      ))}
    </div>
  );
}

export function PlayStartTimer() {
  const list = useStore(playStarts) || [];
  const [open, setOpen] = useState(0);
  const last = list[0];
  const sum = summary(list);
  const slow = slowest(last);
  return (
    <div class="set-row play-start">
      <div>
        <b>Play start timer</b>
        {!last ? (
          <small>Play any book: the time from your tap to the first sound shows here, step by step, so a slow start shows where the seconds went.</small>
        ) : (
          <>
            <small>
              Last start <b>{secs(last.total)}</b> · “{last.title}” · {ago(last.at)}
              {last.prefetched ? ' · got ready ahead' : ''}
            </small>
            <Bars rec={last} />
            {slow && (
              <small class="ps-why">
                Most of the wait: <b>{slow.name}</b> ({secs(slow.ms)}). {tipFor(slow.name)}
              </small>
            )}
            {last.busy > 1500 && <small class="ps-why">The app itself was busy for up to {secs(last.busy)} during this start (a heavy page open behind it).</small>}
            {sum && sum.count > 1 && (
              <small>
                Last {sum.count} starts: average {secs(sum.avg)} · fastest {secs(sum.fastest)} · slowest {secs(sum.slowestTotal)}
                {sum.mostTime ? ` · most time goes to ${sum.mostTime.name} (${secs(sum.mostTime.ms)} each)` : ''}
              </small>
            )}
            {list.length > 1 && (
              <div class="ps-list">
                {list.slice(1).map((r, i) => (
                  <div>
                    <button class="link-btn ps-item" onClick={() => setOpen(open === i + 1 ? 0 : i + 1)}>
                      {secs(r.total)} · {r.title} · {ago(r.at)}
                    </button>
                    {open === i + 1 && <Bars rec={r} />}
                  </div>
                ))}
              </div>
            )}
            <button class="link-btn" onClick={() => playStarts.set([])}>Clear</button>
          </>
        )}
      </div>
    </div>
  );
}
