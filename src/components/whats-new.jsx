// "What's new": a short walk-through of this update, shown once after it arrives
// (and any time from Settings → About → What's new). Swipe or tap Next.
import { useEffect, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { Icon } from './icons.jsx';
import { persisted, useStore } from '../lib/store.js';
import { useBackClose } from '../lib/nav.js';
import { STORE } from '../lib/edition.js';

// Change the id for the next update's notes: everyone sees them once.
const EDITION = 'dec-2026-b';
const seen = persisted('whatsNewSeen', '');

const ALL_STEPS = [
  {
    icon: 'headphones',
    title: 'Steadier on Bluetooth and in the car',
    bold: 'In the player.',
    text: 'Bluetooth earbuds and car stereos no longer drop out again and again while a book plays: the lock-screen cover is sent small, and the player no longer pings them every few seconds. Tapping a chapter starts right where you tapped — the old part stops at once, with no replay of what you just heard. Many quick skip taps count as one.',
  },
  {
    icon: 'palette',
    title: 'A bigger cover, in your colours',
    bold: 'Settings → Appearance → Dynamic colour.',
    text: 'A tall cover is shown whole and big, in its own shape. Dynamic colour now tints the play button, the ring and the chapter line too, and light themes colour the Book / Chapter / File switch. Stats → All time counts what you listened to, not what you skipped past.',
  },
  {
    icon: 'compass',
    title: 'Books in your language',
    bold: 'Discover → Books in.',
    text: 'Discover can show books in Deutsch, Français, Español, Italiano or 日本語 from that country’s Audible store. Sources shows language chips (English · Deutsch…) when results come in more than one language. Free classics come in 27 languages, starting with your phone’s. Titles in Hindi, Russian, Chinese or with accents now match their sources properly.',
  },
  {
    icon: 'cloud',
    title: 'Your cloud, tidier',
    bold: 'Settings → Your books.',
    text: 'Premiumize shows everything in My files, books in subfolders too, even after finished transfers are cleared. Easynews chapters come together as one book, so one Play runs through it. Usenet finds go to your own SABnzbd or NZBGet with any provider (Eweka, Newshosting…). Your copies on a book page is one tidy line per place, and a podcast whose feed has gone finds the show again by name.',
    storeText: 'Your cloud services get the names you give them (Rename in Bring your books). Folders in your cloud show every book, subfolders too. Your copies on a book page is one tidy line per place, a book you don’t have yet shows where to get it, and a podcast whose feed has gone finds the show again by name.',
  },
  {
    icon: 'link',
    title: 'Find books from any link, better reports',
    bold: 'Discover → Find books.',
    text: 'A shared link now finds the books on the page even without an AI key, using the page’s own book details, and works with the words shared alongside the link when the page won’t open. Report a problem now lists what was busy (playing, Live Text, effects, downloads), to help with battery questions.',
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
