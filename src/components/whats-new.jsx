// "What's new": a short walk-through of this update, shown once after it arrives
// (and any time from Settings → About → What's new). Swipe or tap Next.
import { useEffect, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { Icon } from './icons.jsx';
import { persisted, useStore } from '../lib/store.js';
import { useBackClose } from '../lib/nav.js';
import { STORE } from '../lib/edition.js';

// Change the id for the next update's notes: everyone sees them once.
const EDITION = 'dec-2026-player';
const seen = persisted('whatsNewSeen', '');

const ALL_STEPS = [
  {
    icon: 'headphones',
    title: 'A player that fits how you listen',
    bold: 'Settings → Listening, and the ⋯ in the player.',
    text: 'Pick your own auto-rewind amounts, 0.5x speed and a one-minute skip back. Resuming starts at the narrator’s last pause, not mid-word. Shake the phone to restart the sleep timer. Choose up to three extra lock-screen buttons (speed, sleep, Ask, bookmark, chapters), a 10-band equalizer per book, a volume boost and even loudness. A chapter line shows where you are; Up next can be dragged into any order; at night the Continue card offers your usual book with your last sleep timer.',
  },
  {
    icon: 'book',
    title: 'Read along, sentence by sentence',
    bold: 'In the player: Read. In an ebook: tap a paragraph.',
    text: 'Follow the audio lights the sentence being heard, and read aloud lights each word. Tap a paragraph for Audiobook or Read aloud from there. Audiobook + ebook checks that the ebook really is the same book (title, author, ISBN) before offering it, and the pair follows you to your other devices. The reader gains highlight colours, time left in the chapter and book, presets, a night light, a page slider and search inside the book.',
  },
  {
    icon: 'cloud',
    title: 'Your books in more places',
    bold: 'Settings → Your books → Cloud storage.',
    text: 'WebDAV (Nextcloud, Synology, pCloud, TorBox…), Dropbox and SMB home shares: pick folders, stream audiobooks, read ebooks. Send Usenet finds to your own SABnzbd or NZBGet. OPDS catalogs sort by title or author, as a list or covers. Add a book from an RSS feed, combine or split phone books, and Library shows every place in one grid with categories.',
    storeText: 'WebDAV (Nextcloud, Synology, pCloud…), Dropbox and SMB home shares: pick folders, stream audiobooks, read ebooks. OPDS catalogs sort by title or author, as a list or covers. Add a book from an RSS feed, combine or split phone books, and Library shows every place in one grid with categories.',
  },
  {
    icon: 'headphones',
    title: 'Your own files, first',
    bold: 'Home → Your files. Settings → Appearance for animations and effects.',
    text: 'Home has a Your files section: audiobooks in your phone folders and your downloads. Offline, Home shows only your own books instead of suggestions that can’t load. Phone audiobooks keep their own cover, made square (the whole cover on a soft blur of itself) instead of cropped or swapped. Audiobooks packed as .zip / .rar in TorBox or Real-Debrid are unpacked on the phone and play. The app is now light by default — smoother on any phone: animations, glass blur and shadows are off, each with its own switch in Settings → Appearance if you’d like them back.',
  },
  {
    icon: 'check',
    title: 'Lighter on the battery, and better',
    bold: 'All over the app.',
    text: 'Much less battery with the screen off: nothing is drawn while you can’t see it. The Microsoft voices no longer read a paragraph’s first line and jump on. On iPhone, Home no longer slides sideways while you swipe a row, and your place is kept when you listened with the screen locked. The player says why a file can’t play (WMA, Audible files) or which place didn’t answer,, copies that can’t play are never picked, and a copy that’s gone plays another copy of the book instead of an error. A quote-of-the-day widget for the home screen.',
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
