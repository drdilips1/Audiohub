// "What's new": a short walk-through of this update, shown once after it arrives
// (and any time from Settings → About → What's new). Swipe or tap Next.
import { useEffect, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { Icon } from './icons.jsx';
import { persisted, useStore } from '../lib/store.js';
import { useBackClose } from '../lib/nav.js';
import { STORE } from '../lib/edition.js';

// Change the id for the next update's notes: everyone sees them once.
const EDITION = 'dec-2026-release';
const seen = persisted('whatsNewSeen', '');

const ALL_STEPS = [
  {
    icon: 'check',
    title: 'Light, smooth and easy on the battery',
    bold: 'Settings → Appearance: Animations, Glass blur, Shadows.',
    text: 'Much less battery with the screen off: nothing is drawn or fetched while you can’t see the app — five hours of listening used about 6% in our test. The app is light by default for a smoother feel on any phone: animations, glass blur and shadows are off, each with its own switch if you’d like them back. The Microsoft voices no longer read a paragraph’s first line and jump on.',
  },
  {
    icon: 'headphones',
    title: 'A player that fits how you listen',
    bold: 'Settings → Listening, and the ⋯ in the player.',
    text: 'Your own auto-rewind amounts, 0.5x speed and a one-minute skip back. Resuming starts at the narrator’s last pause. Shake to restart the sleep timer. Up to three extra lock-screen buttons, a 10-band equalizer per book, a volume boost and even loudness. A calmer player: the chapter’s own name (tap it for the list), a bar for the book, chapter or file, a chapter line, and one AI button. Up next can be dragged into any order. A copy that’s gone plays your other copy instead of an error, and the player says why a file can’t play.',
  },
  {
    icon: 'book',
    title: 'Ebooks: read along, pages, your own server',
    bold: 'In the player: Read. In an ebook: the T button → Layout: Pages.',
    text: 'Follow the audio lights the sentence being heard, read aloud lights each word, and tapping a paragraph starts the audiobook or read aloud from there. Turn pages like a book, with “Previously, in …” recaps of what you’ve read (your own AI key). Browse and read from your own OPDS catalog (Calibre-Web, Kavita, Komga). Highlight colours, time left, presets, a night light, a page slider and search inside the book. Big EPUB textbooks open without crashing, and the audiobook’s ebook is checked to really be the same book.',
  },
  {
    icon: 'cloud',
    title: 'Your books in more places',
    bold: 'Settings → Your books.',
    text: 'WebDAV (Nextcloud, Synology, pCloud, TorBox…), Dropbox and SMB home shares: pick folders, stream audiobooks, read ebooks. Audiobooks packed as .zip / .rar in TorBox or Real-Debrid are unpacked on the phone and play. Usenet finds go to Premiumize too, or to your own SABnzbd / NZBGet. Add a book from an RSS feed, combine or split phone books, and Library shows every place in one grid with categories.',
    storeText: 'WebDAV (Nextcloud, Synology, pCloud…), Dropbox and SMB home shares: pick folders, stream audiobooks, read ebooks. Your own OPDS catalog sorts by title or author. Add a book from an RSS feed, combine or split phone books, and Library shows every place in one grid with categories.',
  },
  {
    icon: 'library',
    title: 'Your own files first',
    bold: 'Home → Your files.',
    text: 'Home has a Your files section: audiobooks in your phone folders and your downloads. Offline, Home shows only your own books instead of suggestions that can’t load. Phone audiobooks keep their own cover, made square instead of cropped or swapped for one found online. Continue and Come back to share one tidy card, your book counts sit at the top of Library, and a quote-of-the-day widget is there for the home screen.',
  },
  {
    icon: 'sliders',
    title: 'Tidier Settings, book pages and Discover',
    bold: 'Swipe left or right to move between tabs.',
    text: 'Settings opens on about ten groups, each showing what’s set up — search still finds everything. Book pages are calmer: your place under Resume, one About card, Goodreads on one line, the series showing what’s next, the copy you last played marked. Discover opens straight on books, with Surprise. Podcasts have the app’s own look, resume from Continue again and reconnect by themselves after a long pause.',
  },
  {
    icon: 'sparkle',
    title: 'iPhone & iPad',
    bold: 'Update from AltStore / SideStore.',
    text: 'Home no longer slides sideways while you swipe a row, your place is kept when you listened with the screen locked, the cover photo search no longer closes the app, and there’s a quote widget for the home screen and Lock Screen. Unpacking archives and SMB home shares work on iPhone too.',
  },
];
// The store edition: no torrent card, and no book sites named.
const STEPS = ALL_STEPS.filter((x) => !(STORE && x.full)).map((x) => (STORE ? { ...x, text: x.storeText || x.text, bold: x.storeBold || x.bold } : x));

// For the "What's new" row at the top of Settings.
export const CHANGES = [{ id: EDITION, items: STEPS.map((x) => [x.icon, x.title]) }];
export const changesSeen = seen;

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
