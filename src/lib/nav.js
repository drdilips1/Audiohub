// Minimal stack navigator with bottom-nav tabs, Android back button friendly.
import { useEffect, useRef } from 'preact/hooks';
const listeners = new Set();
let tab = 'home';
const stacks = { home: [], discover: [], podcasts: [], library: [], tracker: [], settings: [] };
let overlay = null; // e.g. full player
// Where each tab's main screen was scrolled to: tabs stay alive in the background, so
// coming back (to the tab, or from a book page) lands where you were.
const scrolls = {};
const saveScroll = () => {
  if (!stacks[tab].length) scrolls[tab] = window.scrollY;
};
const restore = (y) => requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y || 0)));

// Open sheets and panels: Back closes the newest one first.
const closers = [];

/** While `open`, the phone's Back button calls `onClose` instead of leaving the screen. */
export function useBackClose(open, onClose) {
  const fn = useRef(onClose);
  fn.current = onClose;
  useEffect(() => {
    if (!open) return;
    const entry = () => fn.current?.();
    closers.push(entry);
    return () => {
      const i = closers.lastIndexOf(entry);
      if (i >= 0) closers.splice(i, 1);
    };
  }, [open]);
}

function emit() {
  const s = nav.state();
  listeners.forEach((f) => f(s));
}

let popHook = null;
/** lib/fly.js: Back from a book page animates (set once at start). */
export const setPopHook = (f) => (popHook = f);

export const nav = {
  state: () => ({ tab, stack: stacks[tab], top: stacks[tab][stacks[tab].length - 1] || null, overlay }),
  subscribe(f) {
    listeners.add(f);
    return () => listeners.delete(f);
  },
  tab(t) {
    stacks[t] ||= [];
    saveScroll();
    // Tapping the tab you're on: back to its top.
    const again = t === tab;
    if (again) stacks[t] = [];
    tab = t;
    emit();
    restore(again || stacks[t].length ? 0 : scrolls[t]);
  },
  push(name, params = {}) {
    saveScroll();
    stacks[tab] = [...stacks[tab], { name, params, key: Date.now() + Math.random() }];
    window.scrollTo(0, 0);
    emit();
  },
  /** The screen on top swapped for another (a book you just combined / split opens in its place). */
  replace(name, params = {}) {
    stacks[tab] = [...stacks[tab].slice(0, -1), { name, params, key: Date.now() + Math.random() }];
    window.scrollTo(0, 0);
    emit();
  },
  back() {
    if (closers.length) {
      closers[closers.length - 1]();
      return true;
    }
    // Any other sheet on screen (What's new, Update, a shared quote…): Back closes it like a
    // tap outside it does (user, 1 Dec: Back did nothing there).
    const sheet = typeof document !== 'undefined' ? [...document.querySelectorAll('.sheet-backdrop')].pop() : null;
    if (sheet) {
      sheet.click();
      return true;
    }
    if (overlay) {
      overlay = null;
      emit();
      return true;
    }
    if (stacks[tab].length) {
      // From a book page back to its tile: the cover shrinks back into place (lib/fly.js). Its scroll is
      // put back at once, so the tile is where the animation lands.
      const pop = (now) => {
        stacks[tab] = stacks[tab].slice(0, -1);
        emit();
        if (!stacks[tab].length) {
          const y = scrolls[tab] || 0;
          // Animated: right after the screen has drawn (before the tile is looked for), not two frames later.
          if (now) setTimeout(() => window.scrollTo(0, y), 0);
          else restore(y);
        }
      };
      if (popHook && popHook(stacks[tab][stacks[tab].length - 1], () => pop(true))) return true;
      pop();
      return true;
    }
    if (tab !== 'home') {
      saveScroll();
      tab = 'home';
      emit();
      restore(stacks.home.length ? 0 : scrolls.home);
      return true;
    }
    return false;
  },
  openOverlay(name) {
    overlay = name;
    emit();
  },
  closeOverlay() {
    overlay = null;
    emit();
  },
};
