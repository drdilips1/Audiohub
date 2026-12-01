// Copies that can't play here, so the app never picks or offers them: a phone folder of WMA
// files (neither Android's nor the iPhone's player reads WMA), Audible's locked .aax / .aa —
// and any copy that already failed with "this file format can't be played" (user, 29 Nov:
// Unlearning Shame's phone copy kept being chosen and failing).
import { persisted } from './store.js';

const LOCKED = /\.(wma|aax|aa)$/i;
export const badCopies = persisted('badCopies', {}); // uid -> why

/** Why this copy can't play ('' when it can). */
export function cantPlay(book) {
  if (!book?.uid) return '';
  const bad = badCopies.get()[book.uid];
  if (bad) return bad;
  const files = book.files || [];
  if (!files.length) return '';
  const locked = files.filter((f) => LOCKED.test(f.name || ''));
  if (locked.length * 2 < files.length) return ''; // a stray file among playable ones is fine
  const ext = (/\.([a-z]+)$/i.exec(locked[0].name)?.[1] || '').toUpperCase();
  return ext === 'WMA' ? 'WMA files' : 'Audible file';
}
export const canPlay = (book) => !cantPlay(book);

/** A copy that just failed with a format error: not chosen again. */
export function markCantPlay(uid, why) {
  if (uid) badCopies.set((all) => ({ ...Object.fromEntries(Object.entries(all).slice(-300)), [uid]: why || "format can't be played" }));
}
