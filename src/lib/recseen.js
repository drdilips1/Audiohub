import { persisted } from './store.js';
import { mainTitle } from './match.js';

// Recommended for you (owner, 28 Dec: "never changes"): each book's title and the day it was first
// recommended. Books from earlier days go to the back of the row, and the AI is asked for others.
export const recSeen = persisted('recSeen', {}); // title key -> first shown (ms)
const recKey = (b) => mainTitle(b?.title || '').toLowerCase();
export const today0 = () => new Date().setHours(0, 0, 0, 0);
/** Recommended before today (shown on an earlier day). */
export const recOld = (b) => (recSeen.get()[recKey(b)] || Infinity) < today0();
/** Note the books the row shows now (only the first time each is shown). */
export function noteRecShown(books) {
  const now = Date.now();
  recSeen.set((all) => {
    const next = { ...all };
    let changed = false;
    for (const b of books) {
      const k = recKey(b);
      if (k && !next[k]) (next[k] = now), (changed = true);
    }
    if (!changed) return all;
    const keys = Object.keys(next).sort((a, b) => next[b] - next[a]);
    for (const k of keys.slice(300)) delete next[k];
    return next;
  });
}
