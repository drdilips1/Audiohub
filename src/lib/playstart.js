// Play start timer (Settings → Playback): how long each of the last starts took, from the tap on
// Play to the first sound, step by step, with the slowest step named and what would make it faster.
// The player records the steps (lib/player.js); this keeps the last 10 and puts them into words.
import { persisted } from './store.js';

export const playStarts = persisted('playStarts', [], { delay: 500 });
const KEEP = 10;

// The player's progress lines → short step names. Anything else keeps its own words.
const NAMES = [
  [/^Tap$/, 'Tap'],
  [/^Opening the book/, 'Book details'],
  [/^Looking on this phone/, 'Phone copy check'],
  [/^Starting a session on your server/, 'Server session'],
  [/^Your server is slow/, 'Server session'],
  [/^Getting the audio link/, 'Audio link'],
  [/^Lock-screen cover/, 'Lock-screen cover'],
  [/^(Connecting|Buffering)/, 'Player starting'],
  [/^Downloading and unpacking/, 'Unpacking archive'],
  [/^Reconnecting/, 'Reconnecting'],
];
export function stepName(phase) {
  const p = String(phase || '').trim();
  for (const [re, name] of NAMES) if (re.test(p)) return name;
  return p.replace(/…$/, '').replace(/ — .*$/, '').slice(0, 40) || 'Other';
}

/** Steps (ms) merged by name, in the order they happened; tiny ones (under 50 ms) left out. */
export function mergeSteps(steps) {
  const out = [];
  for (const [phase, ms] of steps || []) {
    const name = stepName(phase);
    const had = out.find((s) => s.name === name);
    if (had) had.ms += ms;
    else out.push({ name, ms });
  }
  return out.filter((s) => s.ms >= 50);
}

/** What would make a slow step faster, in plain words. */
const TIPS = {
  'Book details': 'Finding the book\'s parts at its source. Opening the book page first lets the app get them ready before you press Play.',
  'Phone copy check': 'Checking whether this book is also in your On this phone folders. Fewer or smaller folders make this quicker.',
  'Server session': 'Your Audiobookshelf server was slow to start a session. Check the server (or its internet), or keep a copy in TorBox / Real-Debrid.',
  'Audio link': 'Getting a playable link from TorBox / Real-Debrid or the addon. Opening the book page first fetches it ahead of time.',
  'Lock-screen cover': 'Getting the cover for the lock screen. A cover already shown in the app is quicker.',
  'Player starting': 'The phone\'s player connecting and buffering the file. Big single files, slow Wi-Fi or a far-away server make this longer; downloading the book makes it instant.',
  'Unpacking archive': 'The book came as an archive (zip/rar) that had to be unpacked. Once done it is kept in Downloaded.',
  'Reconnecting': 'The connection dropped while starting. Usually the network.',
};
export const tipFor = (name) => TIPS[name] || '';

/** One finished start → the record that's kept. */
export function record({ title, src, total, steps, busy, prefetched }) {
  return { at: Date.now(), title: String(title || '').slice(0, 60), src: src || '', total: Math.round(total), busy: Math.round(busy || 0), prefetched: !!prefetched, steps: mergeSteps(steps).map((s) => [s.name, Math.round(s.ms)]) };
}
export function keep(rec) {
  playStarts.set((list) => [rec, ...(Array.isArray(list) ? list : [])].slice(0, KEEP));
}

/** The longest step of a start, when the start was slow enough to matter (over 3 s). */
export function slowest(rec) {
  if (!rec || rec.total < 3000) return null;
  const top = [...(rec.steps || [])].filter(([n]) => n !== 'Tap').sort((a, b) => b[1] - a[1])[0];
  return top && top[1] > 0 ? { name: top[0], ms: top[1] } : null;
}

/** Over the kept starts: the average total and the step that takes longest on average. */
export function summary(list) {
  const l = (list || []).filter((r) => r && r.total > 0);
  if (!l.length) return null;
  const avg = l.reduce((n, r) => n + r.total, 0) / l.length;
  const by = {};
  for (const r of l) for (const [n, ms] of r.steps || []) if (n !== 'Tap') by[n] = (by[n] || 0) + ms;
  const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
  return { count: l.length, avg, fastest: Math.min(...l.map((r) => r.total)), slowestTotal: Math.max(...l.map((r) => r.total)), mostTime: top ? { name: top[0], ms: top[1] / l.length } : null };
}

export const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
