// "Just play it", wherever it is: your copies (phone, Audiobookshelf, TorBox / Real-Debrid),
// else the best torrent from your sources through your debrid service (plays in a minute).
// Used by Find books ("Get it" on a book you don't have) and press and hold → Play on a
// catalogue book (Audible, Home's lists), which has nothing to play by itself.
import * as player from './player.js';
import { nav } from './nav.js';
import { mainTitle } from '../../lib/match.js';

const note = (msg) => import('./report.js').then((r) => r.logError('Get and play', msg)).catch(() => {});

/**
 * Plays the book or says what happens next: { playing: true } | { none: true, message } |
 * { none: false, message } (it's downloading in your cloud). `step(text)` shows progress.
 */
export async function getAndPlay(want, step = () => {}) {
  const title = mainTitle(want.title || '');
  const author = want.author || '';
  // A page you took: played from that page (its words found in the book's ebook text).
  const preset = want.quote ? { ...want, action: 'play_scene', title, author, anySource: true } : { action: 'play_book', moment: false, title, author };
  // 1. Your copies, then your sources through TorBox / Real-Debrid (the voice "play …" path).
  try {
    const { playScene } = await import('./voicecmd.js');
    const r = await playScene('', step, preset);
    nav.openOverlay('player');
    note(`“${title}”: playing (your copy or debrid)${want.quote ? ` · ${r?.notFound ? 'page not found in the text' : r?.where || ''}` : ''}`);
    return { playing: true, result: r };
  } catch (e) {
    if (/downloading in your/i.test(e.message || '')) return { none: false, message: e.message };
    note(`“${title}”: not in your copies or debrid sources (${e.message})`);
  }
  // 2. On your Audiobookshelf after all (a title the matching above didn't take): that copy plays.
  try {
    const q = await import('../sources/qbit.js');
    const { serverUp } = await import('../sources/audiobookshelf.js');
    const hit = (await serverUp().catch(() => false)) ? await Promise.race([q.onServer({ title, author }).catch(() => null), new Promise((r) => setTimeout(() => r(null), 8000))]) : null;
    if (hit) {
      note(`“${title}”: on your Audiobookshelf as “${hit.title}” — playing that`);
      const { getDetails } = await import('../sources/index.js');
      nav.openOverlay('player');
      await player.playBook(await getDetails(hit, { fast: true }), { autoplay: true });
      return { playing: true, result: { book: hit, where: 'from your Audiobookshelf (couldn’t place the page)', notFound: !!want.quote, scene: want.quote ? 'Playing your copy — the page couldn’t be placed in it' : '' } };
    }
  } catch {}
  return { none: true, message: `No audiobook of ${title} found in your copies or sources — showing its page (ebooks are there)` };
}
