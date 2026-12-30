// Cover-to-page transition (owner, 29 Dec, sample "transition"): the tapped cover grows into the book
// page's cover, and shrinks back on Back. The WebView's own view transitions do the animation on the
// GPU (snapshots, transform and opacity only); nothing runs once it's done. Skipped where the phone
// has "Remove animations" on, or the WebView can't.
const NAME = 'bk-cover';
let lastUid = '';
let busy = false;

const can = () =>
  typeof document !== 'undefined' &&
  typeof document.startViewTransition === 'function' &&
  !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) &&
  !busy;
const tick = () => new Promise((r) => setTimeout(r, 0));
const onScreen = (el) => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
};
// The picture inside a tapped tile (tile cards, Home gallery frames, list lines).
export const coverIn = (el) => el?.querySelector('.book-card-cover, .jg-frame, .cover') || null;
const hero = () => document.querySelector('.screen.book .book-hero-content > .book-cover');
async function waitFor(find, ms = 160) {
  for (let t = 0; t < ms; t += 20) {
    const el = find();
    if (el) return el;
    await new Promise((r) => setTimeout(r, 20));
  }
  return null;
}
function run(update) {
  busy = true;
  let named = [];
  const t = document.startViewTransition(async () => {
    named.forEach((el) => (el.style.viewTransitionName = ''));
    named = (await update()) || [];
  });
  const done = () => {
    named.forEach((el) => el && (el.style.viewTransitionName = ''));
    busy = false;
  };
  t.finished.then(done, done);
  return (el) => {
    el.style.viewTransitionName = NAME;
    named.push(el);
  };
}

/** Open a book from its cover with the transition (or straight away where it can't run). */
export function flyOpen(coverEl, book, go) {
  if (!can() || !coverEl || !book?.uid) return go();
  lastUid = book.uid;
  const name = run(async () => {
    go();
    await tick();
    const h = await waitFor(hero);
    if (h) h.style.viewTransitionName = NAME;
    return [h];
  });
  name(coverEl);
}

/** Back from the book page to the tile it was opened from. Returns false when it doesn't apply. */
export function flyBack(top, pop) {
  if (!can() || top?.name !== 'book' || top.params?.book?.uid !== lastUid) return false;
  const h = hero();
  if (!onScreen(h)) return false;
  const uid = lastUid;
  const name = run(async () => {
    pop();
    await tick();
    await tick();
    const tile = await waitFor(() => [...document.querySelectorAll(`[data-fly="${CSS.escape(uid)}"]`)].map((el) => (el.matches('.book-card-cover') ? el : coverIn(el))).find(onScreen));
    if (tile) tile.style.viewTransitionName = NAME;
    return [tile];
  });
  name(h);
  return true;
}
