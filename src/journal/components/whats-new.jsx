// "What's new": a short walk-through of this update, shown once after it arrives
// (and any time from Settings → About → What's new). Swipe or tap Next.
import { useEffect, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { Icon } from '../../components/icons.jsx';
import { persisted, useStore } from '../../lib/store.js';
import { useBackClose } from '../lib/nav.js';
import { STORE } from '../../lib/edition.js';

// Change the id for the next update's notes: everyone sees them once.
const EDITION = 'jan-2027-a';
const seen = persisted('whatsNewSeen', '');

const ALL_STEPS = [
  {
    icon: 'star',
    title: 'The famous book lists',
    bold: 'Discover → Lists.',
    text: 'TIME’s 100 best novels, nonfiction, mysteries, fantasy, young adult and children’s books, the year’s must-reads, Booker, Pulitzer, Hugo and Nebula winners, and Goodreads Choice. Open a list to see what you’ve read, then sort it by stars or shortest listen, or show only books with an audiobook. The lists update by themselves each week.',
  },
  {
    icon: 'sparkle',
    title: 'Better picks on Home',
    bold: 'New rows: Award winners, Classics to read next, Everyone’s reading.',
    text: 'Books from the lists you haven’t read yet, authors you like first. Suggestions now skip anything rated under 3.5 stars, and Recommended for you changes every day. Tap the length or a genre on a book page to find more like it.',
  },
  {
    icon: 'bolt',
    title: 'Faster and steadier',
    bold: 'Play starts in seconds again.',
    text: 'The book you open is looked up first, never behind a page of covers. Copies show up as each service answers, a server that’s switched off no longer holds the book page, and coming back from another app no longer leaves a blank screen. Settings → Network → Secure DNS helps where sites are blocked.',
  },
  {
    icon: 'library',
    title: 'Your library, your way',
    bold: 'Library → Folders.',
    text: 'Make your own folders, plus smart folders that fill themselves. Tap a book to play it straight away, or press and hold for Details. In progress shows each book once, and there’s a new home-screen widget with your shelf.',
  },
  {
    icon: 'book',
    title: 'Reading, improved',
    bold: 'In the reader.',
    text: 'Define a word for free (no AI key needed), tap a footnote to read it in place, and let pages turn by themselves for hands-free reading. Your place syncs with KOReader, and your progress syncs to Hardcover as you read.',
  },
  {
    icon: 'share',
    title: 'Share a book',
    bold: 'The share button on a book page, or press and hold a cover.',
    text: 'Sends the title, author, narrator, length and stars, ready to paste into any chat.',
  },
  {
    icon: 'headphones',
    title: 'Free to stream',
    full: true,
    bold: 'On a book page, under Audio.',
    text: 'When a free recording of the book exists, such as a LibriVox reading of a classic, it shows up there and plays in the app.',
  },
  {
    icon: 'palette',
    title: 'Try the new look',
    bold: 'Settings → Appearance → Look → Journal (beta).',
    text: 'Big covers, serif headings and a Ready card on book pages that plays your best copy in one tap. Switch back to Classic any time; the app restarts in the look you pick.',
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
