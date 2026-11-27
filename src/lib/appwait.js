// Your torrent app (LibreTorrent, Flud…) instead of TorBox / Real-Debrid: Play hands it the
// magnet link, and the book plays here as soon as it lands in the folder you chose
// (Settings → Torrent app). No battery cost: the folder is only looked at while AudioYam is
// on screen and a book is waiting — never in the background.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { persisted, settings } from './store.js';
import { appMagnet, findDownloaded } from './magnet.js';
import { samePhoneBook } from './match.js';
import * as localSrc from '../sources/local.js';
import { getDetails } from '../sources/index.js';
import * as player from './player.js';
import { nav } from './nav.js';
import { toast } from '../components/common.jsx';

const Web = registerPlugin('InkwellWeb');
const android = Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('InkwellWeb');

/** [{ hash, title, bookTitle, author, cover, rawName, app, addedAt }] */
export const appWaits = persisted('torrentAppWaits', []);

/** Your torrent app and the folder it puts finished downloads in: { package, name, folder }. */
export const torrentApp = () => settings.get().torrentApp || {};
/** Ready to use: Android, an app chosen and its folder chosen. */
export const torrentAppReady = () => android && !!torrentApp().package && !!torrentApp().folder;

/** The torrent apps on this phone: [{ package, name }]. */
export const magnetApps = async () => (android ? (await Web.magnetApps()).apps || [] : []);

const GIVE_UP = 3 * 864e5; // a book not there after 3 days isn't coming
const EVERY = 20000;
let timer = null;

/**
 * Is this book completely downloaded? The folder may be where your torrent app downloads to
 * (not only where finished books go): a file being downloaded is already there at its full
 * size, with gaps. So: all of its size (when the result said how big it is), and no gaps in a
 * few places through every file (read on the phone, a few KB each).
 */
async function complete(b, w) {
  if (w.size > 0 && b.size > 0 && b.size < w.size * 0.95) return false;
  const uris = (b.files?.length ? b.files.map((f) => f.uri) : [b.ebookUri]).filter(Boolean);
  if (!uris.length) return true;
  try {
    const r = await localSrc.Native.filled({ uris });
    return !!r.complete;
  } catch {
    // An older app without the check: never play a book that may still be downloading.
    return false;
  }
}

/** The finished copy of a waited-for book in your folders now (read again — files come and go). */
async function finished(w) {
  let books;
  try {
    books = await localSrc.rescan();
  } catch {
    return null;
  }
  const b = findDownloaded(w, books, samePhoneBook);
  return b && (await complete(b, w)) ? b : null;
}

const playLocal = (b) => {
  // An ebook opens in the reader, an audiobook in the player.
  if (b.kind === 'text') return Promise.resolve(nav.push('reader', { book: b }));
  nav.openOverlay('player');
  return player.openAndPlay(b, () => getDetails(b));
};

/**
 * Play through your torrent app: if it already finished this book, play it now; otherwise
 * hand it the magnet link and play it the moment it's in your folder.
 */
export async function playViaApp(r, book, kind = 'audio') {
  const entry = {
    kind,
    hash: String(r.hash || /btih:([a-z0-9]+)/i.exec(r.magnet || '')?.[1] || r.title).toLowerCase(),
    title: r.title,
    rawName: r.title,
    bookTitle: book?.title || '',
    author: book?.author || r.author || '',
    cover: book?.cover || '',
    size: Number(r.size) || 0,
  };
  // Already finished in your folder (looked at again now: a deleted download isn't "there").
  const have = await finished(entry);
  if (have) return playLocal(have);
  const link = appMagnet({ magnet: r.magnet, hash: r.hash, name: r.title });
  if (!link) throw new Error('This result has no magnet link');
  const app = torrentApp();
  try {
    await Web.openExternal({ url: link, package: app.package });
  } catch {
    throw new Error(`Couldn't open ${app.name || 'your torrent app'} — is it still installed? (Settings → Torrent app)`);
  }
  appWaits.set((list) => [{ ...entry, app: app.name || 'your torrent app', addedAt: Date.now() }, ...list.filter((w) => w.hash !== entry.hash)]);
  toast(`Sent to ${app.name || 'your torrent app'} — it ${kind === 'text' ? 'opens' : 'plays'} here as soon as it's downloaded`);
  schedule(EVERY);
}

export const cancelAppWait = (hash) => appWaits.set((list) => list.filter((w) => w.hash !== hash));

async function check() {
  const now = Date.now();
  const list = appWaits.get().filter((w) => now - w.addedAt < GIVE_UP);
  if (list.length !== appWaits.get().length) appWaits.set(list);
  if (!list.length || !localSrc.available) return;
  for (const w of list) {
    const b = await finished(w);
    if (!b) continue;
    cancelAppWait(w.hash);
    if (w.kind === 'text') {
      toast(`“${w.bookTitle || w.title}” is downloaded — opening it`);
      playLocal(b);
    } else if (!player.getState().playing) {
      toast(`“${w.bookTitle || w.title}” is downloaded — starting playback`);
      playLocal(b).catch((e) => toast(e.message));
    } else toast(`“${w.bookTitle || w.title}” is downloaded — it's in Library → On this phone`);
    break; // one at a time
  }
}

function schedule(delay = EVERY) {
  clearTimeout(timer);
  if (!appWaits.get().length || document.visibilityState !== 'visible') return;
  timer = setTimeout(async () => {
    await check();
    schedule();
  }, delay);
}

// Only while the app is on screen: coming back to it (e.g. from the torrent app) looks at once.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') schedule(800);
  else clearTimeout(timer);
});
schedule(3000);
