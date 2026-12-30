// One book, every copy: the same title from different places (phone, download,
// Audiobookshelf, TorBox / Real-Debrid…) counts as one book — listed once, with one
// place to continue from.
import { progress } from '../../lib/store.js';
import { words, mainTitle } from '../../lib/match.js';
import { downloads } from './downloads.js';

// The surname, without degrees and suffixes ("Devon Price PhD" is Price).
const surname = (a) => words(String(a || '').split(/,|&|\band\b/)[0]).filter((w) => !/^(phd|md|dr|jr|sr|ii|iii|iv|mba|msc|dphil|edd|psyd|lcsw)$/.test(w)).slice(-1)[0] || '';
// "Unlearning Shame by Devon Price" (a file's name) is "Unlearning Shame": a trailing "by <author>"
// naming this book's author is dropped (Follow the audio found no audiobook for it, 29 Nov).
const withoutBy = (t, author) => {
  const m = /^(.+?)\s+by\s+(.+)$/i.exec(String(t || ''));
  const sn = surname(author);
  return m && sn && words(m[2]).includes(sn) ? m[1] : t;
};
const titleKey = (b) => words(mainTitle(withoutBy(b?.title || '', b?.author))).join(' ');
// A title with its subtitle after a dash: "Misbehaving - The Making of Behavorial Economics"
// (an Audiobookshelf copy) is the TorBox "Misbehaving". The part before the dash, only when
// something title-like follows it.
const dashHead = (t) => {
  const m = /^(.{3,}?)\s+[-–—]\s+(.{6,})$/.exec(String(t || ''));
  return m ? words(mainTitle(m[1])).join(' ') : '';
};
/**
 * Same book? Same title, and the same author when both are known. Also when one title is the
 * other plus a subtitle after a dash — then both authors must be known and the same (so
 * "Kiyosaki - Rich Dad Poor Dad" or two "Harry Potter - …" books never count). The server copy
 * of Misbehaving didn't count, so it didn't take the TorBox place and started near the
 * beginning (29 Nov).
 */
export const sameWork = (a, b) => {
  if (!a || !b) return false;
  // Podcast episodes are each their own: "MURDERED: Toni Tedder" and "MURDERED: Toby Tate" of one
  // show shared the main title, so a new episode started at the last one's place (#23).
  if (a.source === 'pod' || b.source === 'pod') return false;
  const t = titleKey(a);
  const u = titleKey(b);
  if (!t || !u) return false;
  const x = surname(a.author);
  const y = surname(b.author);
  if (t === u) return !x || !y || x === y;
  if (!x || !y || x !== y) return false;
  return dashHead(a.title) === u || dashHead(b.title) === t;
};

// Which copy to open when there are several: the one you last used, else the most
// reliable (on the phone, downloaded, your server, your cloud, then the rest).
const RANK = { loc: 0, abs: 1, tb: 2, rd: 2 };
const rankOf = (b) => (downloads.get()[b.uid]?.status === 'done' ? 0.5 : RANK[b.source] ?? 3);
export function preferred(copies) {
  const prog = progress.get();
  return [...copies].sort((a, b) => (prog[b.uid]?.updatedAt || 0) - (prog[a.uid]?.updatedAt || 0) || rankOf(a) - rankOf(b))[0];
}

/** A list with each book once (its preferred copy, marked with how many copies you have). */
export function oneEach(list) {
  const groups = new Map();
  for (const b of list) {
    const t = titleKey(b);
    if (!t) {
      groups.set(b.uid, [b]);
      continue;
    }
    // Same title: join the group whose author fits (or start one).
    let key = null;
    for (const [k, g] of groups) if (k.startsWith(t + '|') && sameWork(g[0], b)) key = k;
    if (!key) key = `${t}|${surname(b.author)}|${groups.size}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(b);
  }
  return [...groups.values()].map((g) => (g.length > 1 ? { ...preferred(g), copies: g.length } : g[0]));
}

/** Where you stopped in another copy of this book (audio), to continue from there. */
export function otherCopyProgress(book) {
  if (!book || book.kind === 'text') return null;
  let best = null;
  for (const [uid, p] of Object.entries(progress.get())) {
    if (uid === book.uid || !p?.book || p.kind === 'text' || p.finished || !(p.global > 30)) continue;
    if (sameWork(p.book, book) && (!best || p.updatedAt > best.updatedAt)) best = p;
  }
  return best;
}
