// The home-screen library widget (Android, ShelfWidget.java): the books you're in the middle of,
// newest first, with their covers; a tap opens the book (app.inkwell.books://shelf/uid).
import { Capacitor, registerPlugin } from '@capacitor/core';
import { progress } from './store.js';

const Native = registerPlugin('InkwellPlayer');
const ON = Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('InkwellPlayer');

/** Up to 4 books started and not finished (no podcast episodes or hidden ones), newest first. */
export function shelfBooks(all = progress.get()) {
  return Object.entries(all || {})
    .filter(([uid, p]) => p?.book?.title && !p.finished && !p.hidden && !uid.startsWith('pe:') && p.book.source !== 'pod' && (p.percent > 0.005 || p.global > 30 || p.pdfPage > 1))
    .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
    .slice(0, 4)
    .map(([uid, p]) => ({ uid, title: p.book.title, cover: /^https?:/.test(p.book.cover || '') ? p.book.cover : '' }));
}

let last = '';
let timer = null;
function send() {
  const books = shelfBooks();
  const key = JSON.stringify(books);
  if (key === last) return;
  last = key;
  Native.setShelf({ books }).catch(() => {});
}
if (ON) {
  setTimeout(send, 6000);
  progress.subscribe(() => (clearTimeout(timer), (timer = setTimeout(send, 3000)))); // the same list isn't sent again
}

/** The book a widget tap points at (null: open the Library). */
export function shelfTarget(url) {
  const m = /^app\.inkwell\.books:\/\/shelf\/([^/?#]+)/.exec(url || '');
  if (!m) return null;
  const uid = decodeURIComponent(m[1]);
  return progress.get()[uid]?.book || null;
}
