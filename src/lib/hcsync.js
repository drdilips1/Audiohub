// Hardcover progress sync: when you've read or listened a bit more (5 % or the end), your place goes
// to Hardcover — at most once every 10 minutes a book, a minute after you stop, only while connected.
import { progress, settings, hardcover, persisted } from './store.js';

const sent = persisted('hcSent', {}); // uid -> { pct, finished, at }
const STEP = 0.05;
const GAP = 10 * 60e3;

/** Books only (no podcast episodes or comics), with a title to find on Hardcover. */
export const syncable = (uid, p) => !!p?.book?.title && !uid.startsWith('pe:') && p.kind !== 'comic' && !p.book.comic && !p.hidden;

/** Whether this entry should go to Hardcover now. */
export function due(p, last, now = Date.now()) {
  const pct = Math.max(0, Math.min(1, p.finished ? 1 : +p.percent || 0));
  if (p.finished) return !last?.finished;
  if (pct < 0.01 || pct > 0.995) return false;
  if (!last) return true;
  if (last.finished) return false;
  return Math.abs(pct - (last.pct || 0)) >= STEP && now - (last.at || 0) >= GAP;
}

let timer;
let running = false;
const on = () => !!hardcover.get().token && settings.get().hcSync !== false;

/** Books already started before sync was on are left as they are: only reading from now on is sent. */
function seed() {
  if (sent.get().__seeded) return;
  const now = Date.now();
  const s = { __seeded: now };
  for (const [uid, p] of Object.entries(progress.get())) if (syncable(uid, p)) s[uid] = { pct: p.finished ? 1 : +p.percent || 0, finished: !!p.finished, at: now };
  sent.set(s);
}

async function run() {
  if (running || !on()) return;
  running = true;
  try {
    seed();
    const { syncProgress } = await import('../sources/hardcover.js');
    const all = progress.get();
    for (const [uid, p] of Object.entries(all)) {
      if (!syncable(uid, p) || !due(p, sent.get()[uid])) continue;
      const pct = p.finished ? 1 : +p.percent || 0;
      try {
        await syncProgress({ uid, ...p.book }, { pct, finished: !!p.finished, audio: p.kind !== 'text' });
        sent.set((s) => ({ ...s, [uid]: { pct, finished: !!p.finished, at: Date.now() } }));
      } catch (e) {
        // Not on Hardcover / offline: try again in 10 minutes, not on every page turn.
        sent.set((s) => ({ ...s, [uid]: { ...(s[uid] || { pct: 0 }), at: Date.now() } }));
        console.warn('Hardcover sync', p.book.title, e?.message);
      }
    }
  } finally {
    running = false;
  }
}

hardcover.subscribe(() => on() && seed());
settings.subscribe(() => on() && seed());
if (on()) seed();

progress.subscribe(() => {
  if (!on()) return;
  clearTimeout(timer);
  timer = setTimeout(run, 60e3);
});
