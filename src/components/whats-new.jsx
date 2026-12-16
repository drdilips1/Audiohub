// "What's new": a short walk-through of this update, shown once after it arrives
// (and any time from Settings → About → What's new). Swipe or tap Next.
import { useEffect, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { Icon } from './icons.jsx';
import { persisted, useStore } from '../lib/store.js';
import { useBackClose } from '../lib/nav.js';
import { STORE } from '../lib/edition.js';

// Change the id for the next update's notes: everyone sees them once.
const EDITION = 'dec-2026-c';
const seen = persisted('whatsNewSeen', '');

const ALL_STEPS = [
  {
    icon: 'sparkle',
    title: 'Real books in your picks',
    bold: 'Home and Discover.',
    text: 'Picked for you, your topic shelves and Discover now show real books only — no 10-minute book summaries, no podcast episodes posing as books, nothing under an hour. Podcasts stay in the Podcasts tab, as before.',
  },
  {
    icon: 'search',
    title: 'Releases in your language, on tap',
    bold: 'A book page → Sources.',
    text: 'With Discover → Books in set to Deutsch, Français, Español or Italiano, a book’s sources show “Search Deutsch releases”. One tap finds the book’s title in that language (Der Astronaut for Project Hail Mary) and searches it once — nothing runs until you tap, so browsing stays quick.',
    full: true,
  },
  {
    icon: 'moon',
    title: 'Fell asleep? Go back further',
    bold: 'Settings → Playback.',
    text: 'Choose how far “Go back” on “You drifted off?” takes you after the sleep timer: 5 to 60 minutes (10 as before).',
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
