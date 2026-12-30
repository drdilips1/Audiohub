// Your torrent app (LibreTorrent, Flud…) instead of TorBox / Real-Debrid: Play hands it the
// magnet link, and the book plays here as soon as it lands in the folder you chose
// (Settings → Torrent app). No battery cost: the folder is only looked at while AudioYam is
// on screen and a book is waiting — never in the background.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { persisted, settings } from '../../lib/store.js';
import { appMagnet, findDownloaded, downloadProgress } from '../../lib/magnet.js';
import { samePhoneBook } from '../../lib/match.js';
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
const EVERY = 15000;
let timer = null;

/**
 * How far this book has downloaded: { pct (0–1), complete }. The folder may be where your
 * torrent app downloads to: a file being downloaded is already there at its full size, with gaps.
 * So: its full size (when the result said how big it is), and how many of ~120 small blocks
 * spread through its files have arrived (read on the phone, under 2 MB).
 */
async function progressOf(b, w) {
  const uris = (b.files?.length ? b.files.map((f) => f.uri) : [b.ebookUri]).filter(Boolean);
  if (!uris.length) return { pct: 1, complete: true };
  let r;
  try {
    r = await localSrc.Native.filled({ uris, samples: 120 });
  } catch {
    // An older app without the check: never play a book that may still be downloading.
    return { pct: 0, complete: false };
  }
  return downloadProgress(r, b.size, w.size);
}

/** The waited-for book in your folders now, and how far it has got (read again — files come and go). */
async function lookFor(w, rescan = true) {
  let books = localSrc.localCfg.get().books;
  if (rescan) {
    try {
      books = await localSrc.rescan();
    } catch {
      return null;
    }
  }
  const b = findDownloaded(w, books, samePhoneBook);
  return b ? { b, ...(await progressOf(b, w)) } : null;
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
  const have = await lookFor(entry);
  if (have?.complete) return playLocal(have.b);
  const link = appMagnet({ magnet: r.magnet, hash: r.hash, name: r.title });
  if (!link) throw new Error('This result has no magnet link');
  const app = torrentApp();
  try {
    await Web.openExternal({ url: link, package: app.package });
  } catch {
    throw new Error(`Couldn't open ${app.name || 'your torrent app'} — is it still installed? (Settings → Torrent app)`);
  }
  appWaits.set((list) => [{ ...entry, app: app.name || 'your torrent app', addedAt: Date.now(), pct: 0, found: false }, ...list.filter((w) => w.hash !== entry.hash)]);
  toast(`Sent to ${app.name || 'your torrent app'} — it ${kind === 'text' ? 'opens' : 'plays'} here as soon as it's downloaded`);
  schedule(EVERY);
}

export const cancelAppWait = (hash) => appWaits.set((list) => list.filter((w) => w.hash !== hash));

const update = (hash, patch) => appWaits.set((list) => list.map((w) => (w.hash === hash ? { ...w, ...patch } : w)));

async function check() {
  const now = Date.now();
  const list = appWaits.get().filter((w) => now - w.addedAt < GIVE_UP);
  if (list.length !== appWaits.get().length) appWaits.set(list);
  if (!list.length || !localSrc.available) return;
  try {
    await localSrc.rescan(); // once for all the books waiting
  } catch {
    return;
  }
  for (const w of list) {
    const got = await lookFor(w, false);
    if (!got) {
      if (w.found) update(w.hash, { found: false, pct: 0 }); // deleted in the torrent app
      continue;
    }
    // Complete twice in a row (15 s apart) before it plays: the blocks are a sample.
    if (!got.complete || !w.doneOnce) {
      update(w.hash, { found: true, pct: got.pct, doneOnce: got.complete });
      continue;
    }
    cancelAppWait(w.hash);
    const b = got.b;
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
