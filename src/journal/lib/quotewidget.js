// The home-screen quote widget (Android; iPhone when its widget is in the build): your highlights
// handed to the phone, which shows one (a new one each day, or every few hours) on paper with a
// ribbon in the highlight's colour; tapping it opens the book at that passage
// (app.inkwell.books://quote/uid/id, or audiohub://quote/… on iPhone; ?share=1 opens the share sheet).
// Settings → Appearance → Quote widget: see-through, text size, quotes from, how often, buttons.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { highlights, settings } from '../../lib/store.js';
import { colorOf } from '../../lib/highlights.js';
import { quoteLink, quoteMessage } from './quoteshare.js';

const ON = ['android', 'ios'].includes(Capacitor.getPlatform()) && Capacitor.isPluginAvailable('InkwellPlayer');
const Native = registerPlugin('InkwellPlayer');

/** The ribbon's colour for each highlight colour. */
export const RIBBON = { yellow: '#E8C35A', green: '#8DB38B', blue: '#7FA7D1', pink: '#E39AB0' };

const shorten = (t) => (t.length > 260 ? t.slice(0, 257).replace(/\s+\S*$/, '') + '…' : t);

/** Up to 200 quotes, oldest first (a new highlight joins the end), short enough for a widget. `from`: 'all' or one colour. */
export function widgetQuotes(all = highlights.get(), from = settings.get().qwFrom || 'all') {
  return Object.entries(all || {})
    .flatMap(([uid, list]) => (list || []).map((h) => ({ uid, h })))
    .filter(({ h }) => h?.text && h.text.length >= 12 && (from === 'all' || colorOf(h) === from))
    .sort((a, b) => (a.h.at || 0) - (b.h.at || 0))
    .slice(-200)
    .map(({ uid, h }) => {
      const title = h.book?.title || '';
      const author = h.book?.author || '';
      const cover = /^https?:\/\//.test(h.book?.cover || '') ? h.book.cover : '';
      const q = { kind: 'text', title, author, quote: h.text, cover };
      return { t: shorten(h.text), title, author, uid, id: h.id, c: RIBBON[colorOf(h)], cover, s: quoteMessage(q, quoteLink(q), true) };
    });
}

/** The widget's settings, as the phone reads them. */
export function widgetOpts(st = settings.get()) {
  return { alpha: st.qwAlpha ?? 5, size: st.qwSize || 'm', every: st.qwEvery || 'day', buttons: st.qwButtons !== false };
}

let last = '';
let timer = null;
function send() {
  const data = { quotes: widgetQuotes(), opts: widgetOpts() };
  const key = JSON.stringify(data);
  if (key === last) return;
  last = key;
  Native.setQuotes(data).catch(() => {});
}
const later = () => (clearTimeout(timer), (timer = setTimeout(send, 1500)));
if (ON) {
  setTimeout(send, 8000);
  highlights.subscribe(later);
  settings.subscribe(later); // unchanged quotes and settings aren't sent again
}

/** The highlight a widget tap points at: { book, at } (plus `share` for the Share button) or null. */
export function quoteTarget(url) {
  const m = /^(?:app\.inkwell\.books|audiohub):\/\/quote\/([^/]+)\/([^/?#]+)/.exec(url || '');
  if (!m) return null;
  const h = (highlights.get()[decodeURIComponent(m[1])] || []).find((x) => x.id === decodeURIComponent(m[2]));
  if (!h?.book) return null;
  const share = /[?&]share=1/.test(url) ? { kind: 'text', title: h.book.title || '', author: h.book.author || '', quote: h.text, note: h.note || '', cover: h.book.cover || '' } : null;
  return { book: h.book, at: h.parts?.[0]?.a ?? null, ...(share ? { share } : {}) };
}
