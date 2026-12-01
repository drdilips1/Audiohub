// Audiobook ↔ ebook pairs, in their own small module so sync can carry them to your other devices
// (a pair that worked on the phone opens Read along straight away on the iPad — user, 1 Dec).
import { persisted } from './store.js';

/** Ebooks linked to an audiobook (Change, Get both, found by itself): audiobook uid -> ebook (book summary). */
export const ebookLinks = persisted('ebookLinks', {});
/** Ebooks found NOT to be an audiobook's (other author, failed check): audiobook uid -> [ebook uid]. */
export const ebookNotFor = persisted('ebookNotFor', {});
