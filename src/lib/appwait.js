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

const playLocal = (b) => {
  nav.openOverlay('player');
  return player.openAndPlay(b, () => getDetails(b));
};

/**
 * Play through your torrent app: if it already finished this book, play it now; otherwise
 * hand it the magnet link and play it the moment it's in your folder.
 */
export async function playViaApp(r, book) {
  const entry = {
    hash: String(r.hash || /btih:([a-z0-9]+)/i.exec(r.magnet || '')?.[1] || r.title).toLowerCase(),
    title: r.title,
    rawName: r.title,
    bookTitle: book?.title || '',
    author: book?.author || r.author || '',
    cover: book?.cover || '',
  };
  const have = findDownloaded(entry, localSrc.localCfg.get().books, samePhoneBook);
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
  toast(`Sent to ${app.name || 'your torrent app'} — it plays here as soon as it's in your folder`);
  schedule(EVERY);
}

export const cancelAppWait = (hash) => appWaits.set((list) => list.filter((w) => w.hash !== hash));

async function check() {
  const now = Date.now();
  const list = appWaits.get().filter((w) => now - w.addedAt < GIVE_UP);
  if (list.length !== appWaits.get().length) appWaits.set(list);
  if (!list.length || !localSrc.available) return;
  let books;
  try {
    books = await localSrc.rescan();
  } catch {
    return;
  }
  for (const w of list) {
    const b = findDownloaded(w, books, samePhoneBook);
    if (!b) continue;
    cancelAppWait(w.hash);
    if (!player.getState().playing) {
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
