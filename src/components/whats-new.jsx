// "What's new": a short walk-through of this update, shown once after it arrives
// (and any time from Settings → About → What's new). Swipe or tap Next.
import { useEffect, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { Icon } from './icons.jsx';
import { persisted, useStore } from '../lib/store.js';
import { useBackClose } from '../lib/nav.js';
import { STORE } from '../lib/edition.js';

// Change the id for the next update's notes: everyone sees them once.
const EDITION = 'nov-2026-opds';
const seen = persisted('whatsNewSeen', '');

const ALL_STEPS = [
  {
    icon: 'library',
    title: 'Your own ebook server, and podcasts fixed',
    bold: 'Settings → Your books → OPDS catalogs.',
    text: 'Browse and read from your Calibre-Web, Kavita, Komga or other OPDS catalog. In an ebook, Listen from here starts its audiobook at your paragraph. Podcasts resume from Continue again, reconnect by themselves after a long pause, and stream when a download won’t open. Home is calmer (Continue and Come back to in one card, your book counts now at the top of Library), the banner shows five books at a time, and the lock screen shows the cover.',
  },
  {
    icon: 'sliders',
    title: 'Tidier Settings, player and book pages',
    bold: 'Swipe left or right to move between tabs.',
    text: 'Settings opens on about ten groups, each showing what’s set up — search still finds everything. The player shows the chapter’s own name (tap it for the list), a bar for the whole book, the chapter or the file, and one AI button. Book pages are calmer: your place under Resume, one About card, Goodreads on one line, the series showing what’s next, the copy you last played marked, the narrator for phone copies too. Discover opens straight on books, with Surprise.',
  },
  {
    icon: 'book',
    title: 'Ebooks: pages like a book, and the story so far',
    bold: 'In an ebook: the T button → Layout: Pages. Contents → Recap.',
    text: 'Turn pages like a real book — tap the edges or swipe — with page numbers, and two pages side by side on a tablet (Scroll is still there). Coming back to a book after a week or more? It offers “Previously, in …”: a short recap made only from the part you’ve read, with your own AI key (Gemini, Groq, OpenRouter or Claude). Any time from Contents → Recap the story so far.',
  },
  {
    icon: 'comic',
    title: 'Comics & manga, with their own reader',
    bold: 'Add the Audiohub Comics addon in Settings → Addons, then search.',
    storeBold: 'Open a comic from your files, or add a comics add-on of your own in Settings → Addons.',
    storeText: 'The reader does CBZ, CBR, PDF and online chapters: page by page or one long scroll, right to left for manga, two pages side by side on a tablet, themes and volume-key page turns. A series is one book that reads on chapter after chapter, with chapters to download for offline. Long-press a page to translate it, have it explained or ask who’s who (your AI key, no spoilers). Library has a Comics shelf: Reading, Plan to read, On hold, Completed, Favourites.',
    text: 'GetComics, Weeb Central, the Internet Archive and your library’s Comics Plus. Each comic has its own page with cover, publisher, year and size. The reader does CBZ, CBR, PDF and online chapters: page by page or one long scroll, right to left for manga, two pages side by side on a tablet, themes and volume-key page turns. A manga series is one book that reads on chapter after chapter, with chapters to download for offline. Long-press a page to translate it, have it explained or ask who’s who (your AI key, no spoilers). Library has a Comics shelf: Reading, Plan to read, On hold, Completed, Favourites.',
  },
  {
    icon: 'download',
    full: true, // not in the store edition (edition.js)
    title: 'No TorBox? Your own torrent app',
    bold: 'Settings → Torrent app (Android).',
    text: 'Choose your torrent app (Flud, LibreTorrent…) and the folder it downloads to. Then Play — or Read, for ebooks — on AudiobookBay and other torrent results sends the book there in one tap. The result shows the download’s progress and %, and the book plays (or opens in the reader) by itself the moment it’s complete. AudioYam only looks while it’s open, so it uses no battery in the background.',
  },
  {
    icon: 'xray',
    title: 'X-Ray: who’s who, as far as you’ve heard',
    bold: 'In the player: X-Ray.',
    text: 'Characters by house or group, with their status at your point in the book, what changed since you last listened and the open questions — nothing from later. Everyone has a page with a relationship map and a picture (from Wikipedia or the book’s fan wiki) when there is one.',
  },
  {
    icon: 'mic',
    title: 'Talk, Whisper Notes, Time Machine',
    bold: 'In the player, and Library → Time Machine.',
    text: 'Talk: ask the book out loud and hear a spoiler-free answer, then it carries on. Whisper Notes: record your own voice at a moment of a book and hear it again when you get back there. Time Machine: search everything you’ve heard and kept, across all your books. And in Text, highlight exactly the words you want: long-press, drag the handles, Highlight.',
  },
  {
    icon: 'gem',
    title: 'Free classics, challenges, come back to',
    bold: 'Discover → Free, Stats, Home.',
    text: 'Discover has a Free tab: public-domain audiobooks from LibriVox and Project Gutenberg, by language and genre. Stats has monthly Listener Challenges. Home offers “Come back to…” a book you left a few weeks ago, with the story so far. And a book no longer on your phone, in TorBox or in Real-Debrid shows where to get it again.',
  },
  {
    icon: 'folder',
    title: 'Your files, tidy',
    bold: 'Settings → Storage.',
    text: 'Comics and ebooks are kept once, in your phone’s Downloads → Audiohub → Comics / Ebooks (Android) — seen in the Files app, opened by other apps, still there after reinstalling; the ones kept inside the app move there by themselves. Settings → Storage shows what AudioYam keeps on the phone, biggest first, with Remove.',
  },
  {
    icon: 'palette',
    title: 'A more polished look',
    bold: 'Settings → Appearance → Finish.',
    text: 'Serif titles with small labels, covers with a spine like a real book, a soft shine on cards and buttons, a floating tab bar and a fine paper grain. Your colours stay the same. Prefer the flat look? Choose Plain.',
  },
  {
    icon: 'headphones',
    title: 'iPhone & iPad',
    bold: 'In the iPhone app.',
    text: 'Offline downloads (in the Files app), Send to Kindle straight from the app, and every voice on your iPhone or iPad reads your ebooks — Listen keeps going on the lock screen. Save puts ebooks and comics in the Files app, and adding your own audiobooks works with .mp4 and iCloud files.',
  },
  {
    icon: 'check',
    title: 'Better',
    bold: 'All over the app.',
    text: 'Your whole Audiobookshelf library with its real count (it stopped at 500). The right author on author pages. Deleted bookmarks and highlights stay deleted on every device. Music in your cloud stays out of the Home banner. AudiobookBay and LibGen no longer show as “down” when they just have nothing for a book.',
    storeText: 'Your whole Audiobookshelf library with its real count (it stopped at 500). The right author on author pages. Deleted bookmarks and highlights stay deleted on every device. Music in your cloud stays out of the Home banner.',
  },
];
// The store edition: no torrent card, and no book sites named.
const STEPS = ALL_STEPS.filter((x) => !(STORE && x.full)).map((x) => (STORE ? { ...x, text: x.storeText || x.text, bold: x.storeBold || x.bold } : x));

let openNow = null;
/** Show the walk-through again (Settings). */
export const showWhatsNew = () => openNow?.();

export function WhatsNew() {
  const s = useStore(seen);
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  useEffect(() => {
    openNow = () => (setI(0), setOpen(true));
    // A moment after the app opens, once per update.
    const t = s !== EDITION ? setTimeout(() => setOpen(true), 1200) : null;
    return () => clearTimeout(t);
  }, []);
  const close = () => {
    seen.set(EDITION);
    setOpen(false);
  };
  useBackClose(open, close);
  if (!open) return null;
  const st = STEPS[i];
  const last = i === STEPS.length - 1;
  let x0 = null;
  return createPortal(
    <div class="sheet-backdrop" onClick={close}>
      <div
        class="sheet whats-new"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => (x0 = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (x0 == null) return;
          const dx = e.changedTouches[0].clientX - x0;
          if (dx < -50 && !last) setI(i + 1);
          if (dx > 50 && i > 0) setI(i - 1);
          x0 = null;
        }}
      >
        <div class="sheet-handle" />
        <small class="wn-kicker">What’s new in AudioYam · {i + 1} of {STEPS.length}</small>
        <div class="wn-icon">
          <Icon name={st.icon} size={30} />
        </div>
        <h3>{st.title}</h3>
        {st.bold && (
          <p>
            <b>{st.bold}</b>
          </p>
        )}
        <p>{st.text}</p>
        {st.tip && <p class="wn-tip">💡 {st.tip}</p>}
        <div class="wn-dots">
          {STEPS.map((_, k) => (
            <span class={k === i ? 'on' : ''} onClick={() => setI(k)} />
          ))}
        </div>
        <div class="wn-btns">
          <button class="btn secondary" onClick={close}>
            {last ? 'Close' : 'Skip'}
          </button>
          <button class="btn primary" onClick={() => (last ? close() : setI(i + 1))}>
            {last ? 'Start listening' : 'Next'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
