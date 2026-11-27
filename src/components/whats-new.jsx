// "What's new": a short walk-through of this update, shown once after it arrives
// (and any time from Settings → About → What's new). Swipe or tap Next.
import { useEffect, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { Icon } from './icons.jsx';
import { persisted, useStore } from '../lib/store.js';
import { useBackClose } from '../lib/nav.js';

// Change the id for the next update's notes: everyone sees them once.
const EDITION = 'nov-2026l';
const seen = persisted('whatsNewSeen', '');

const STEPS = [
  {
    icon: 'sparkle',
    title: 'X-Ray: who’s who, as far as you’ve heard',
    bold: 'In the player: X-Ray.',
    text: 'Characters by house or group, with their status at your point in the book, what changed since you last listened and the open questions — nothing from later. Everyone gets a page with a relationship map and a picture (from Wikipedia or the book’s fan wiki) when there is one. Tap a name in Text for the full card.',
  },
  {
    icon: 'headphones',
    title: 'Talk, Whisper Notes and Time Machine',
    bold: 'In the player, and Library → Time Machine.',
    text: 'Talk: ask the book out loud and hear a spoiler-safe answer, then it carries on. Whisper Notes: record your own voice at a moment of a book and hear it again when you get back there. Time Machine: search everything you’ve heard and kept across all your books, and jump back to that moment.',
  },
  {
    icon: 'book',
    title: 'Free classics, challenges and more',
    bold: 'Discover → Free, Stats, Home.',
    text: 'A Free tab of public-domain audiobooks (LibriVox, Project Gutenberg) by language and genre. Monthly Listener Challenges in Stats. "Come back to…" on Home for a book you left a few weeks ago, with the story so far. Quote cards now show the chapter and your note. Text lets you pick the ebook (or chooses one after 15 seconds) and shows how far its download has got. New: comics and ebooks you open or save are kept once, in your phone’s Downloads → Audiohub → Comics / Ebooks (Android) — seen in the Files app, opened by other apps, still there after reinstalling; ones kept inside the app move there by themselves. Settings → Storage shows what AudioYam keeps on your phone (comics kept offline, voices, models…), biggest first, with Remove buttons. Fixes: your whole Audiobookshelf library (not just 500 books), the right author on author pages, another book by the same author no longer counts as "on your Audiobookshelf", tidier source cards, a tappable Downloading-for-you card, and .mp4 audiobooks import on iPhone.',
  },
  {
    icon: 'palette',
    title: 'A more polished look',
    bold: 'Settings → Appearance → Finish.',
    text: 'Titles and headings in a bookish serif, a small label above each section, covers with a spine like a real book, a soft shine on cards and buttons, a floating tab bar that lists fade under, and a fine paper grain. Your colours stay the same. Prefer the flat look? Choose Plain.',
  },
  {
    icon: 'download',
    title: 'No TorBox? Your torrent app plays here',
    bold: 'Settings → Torrent app (Android).',
    text: 'Choose your torrent app (LibreTorrent, Flud…) and the folder it downloads to. Then Play (or Read, for ebooks) on torrent results sends the book to that app, and it plays — or opens in the reader — as soon as it is completely downloaded. AudioYam only looks while it is open, so no battery is used in the background. Also: with "Show music too" off, songs in your cloud now leave the Home banner straight away.',
  },
  {
    icon: 'comic',
    title: 'The comic reader grows up',
    bold: 'In a comic: the gear and the ✦ buttons at the top.',
    text: 'Themes (OLED black, warm paper, sepia, grayscale), page turns that slide, curl or fade, two pages side by side when you turn the phone or use a tablet, the volume buttons to turn pages, and a screen lock. Long-press a page to translate it, have it explained, ask who\'s who (your AI key, nothing from later chapters) or save it as a panel memory. Coming back to a series after a while offers "Previously, in…". The next chapter is ready before you finish this one, and the Comics shelf has Reading, Plan to read, On hold, Completed and ♡ Favourites.',
  },
  {
    icon: 'headphones',
    title: 'Better voices on iPhone and iPad',
    bold: 'Settings → Voices.',
    text: 'Every voice on your iPhone or iPad can read your ebooks, including the Enhanced and Premium ones (Settings → Accessibility → Spoken Content → Voices — they sound far more natural). Listen on a book now makes it an audiobook there too, so it keeps playing with the screen off and on the lock screen.',
  },
  {
    icon: 'book',
    title: 'Comics, with their own reader',
    bold: 'Add a comics source in Settings → Addons, then search.',
    text: 'Each result says where it comes from and whether it’s free. Read opens the comic (CBZ, CBR or PDF) in the new comic reader: page by page or one long scroll, left to right or right to left for manga, zoom, fit width, full screen and brightness. Your page is remembered, the comic stays on your phone to read offline, and comics have their own shelf in Library. When a site only gives its file to a downloader, your phone downloads it and it opens by itself. A manga series is one book: Read or Continue, and it carries on from chapter to chapter — the chapter list is in the reader, and chapters can be downloaded to read offline. Comics files you already have: Library → Add EPUB / PDF / comics. Your library’s Comics Plus opens from the addon’s settings.',
  },
  {
    icon: 'cloud',
    title: 'More cloud services, and Usenet',
    text: 'AllDebrid, Premiumize and Debrid-Link connect in Settings like TorBox and Real-Debrid. Settings → Usenet: sign in to Easynews (books play straight from it) or add your indexers, whose NZBs go to your TorBox. Real-Debrid books now show on all your phones, and every service has its own row on Home, newest first.',
  },
  {
    icon: 'book',
    title: 'Send to Kindle from any e-mail',
    text: 'Not just Gmail: Outlook, iCloud, Yahoo, Fastmail and others are filled in by themselves, or enter your own mail server. When finding an ebook for Live text, every source shows its best three, with covers.',
  },
  {
    icon: 'folder',
    title: 'Your own audiobooks on iPhone',
    bold: 'Files app → On My iPhone → AudioYam.',
    text: 'Put your audiobooks there (a folder per book) or tap Library → the folder button → Add audiobooks (files or folders), and Add ebooks (EPUB / PDF). They play straight from the phone, no internet needed, and are found again after every update. Settings → Your files on this phone has the same buttons.',
  },
  {
    icon: 'camera',
    title: 'Find books in a photo, a page or a link',
    bold: 'Discover → the camera.',
    text: 'Take a photo of a cover, a barcode or a shelf, a screenshot, or paste a link or a list: the books in it, and where you already have each. One book found plays by itself in a moment; a photo of a page in a paper book plays the audiobook from that page. Or share a page or picture from Chrome or any app → AudioYam. Lists you save are in Library → Found. Photos need a Gemini or Claude key (Settings → AI); lists, links and (on Android) barcodes work without one.',
  },
  {
    icon: 'trash',
    title: 'Delete a book',
    text: 'Press and hold a book → Delete…: your place, library entry and download go (TorBox / Real-Debrid copies too, if you say so). A book from a phone folder is only hidden — the file stays, and Settings → Your files on this phone brings it back.',
  },
  {
    icon: 'car',
    title: 'Android Auto with the screen off',
    text: 'Skip buttons, picking a book and searching in the car keep working with the phone locked, and the car shows “Loading…” with the book’s name while it gets ready.',
  },
  {
    icon: 'headphones',
    title: 'A real player on iPhone and iPad',
    text: 'Books play through Apple’s own player: big TorBox / Real-Debrid files start faster and don’t stop to buffer, and the lock screen, headphones and Control Centre work. Settings shows which iPhone build you have.',
  },
  {
    icon: 'search',
    title: 'Search in Settings, tidier book pages',
    text: 'Type “sleep” or “folders” at the top of Settings and only the matching settings show. On a book page each source has its results in its own box, the audio files sit beside the ebook files, and ♡ is next to 👍 / 👎. Press and hold → Play works for books from Audible and Home’s lists too.',
  },
];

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
