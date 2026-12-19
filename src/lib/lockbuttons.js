// Lock-screen buttons and the 10-band equalizer: the plain rules (no player state here).

/** The extra lock-screen buttons you can pick (up to 3), in Settings order. */
export const LOCK_BUTTONS = [
  ['speed', 'Speed'],
  ['sleep', 'Sleep timer'],
  ['ask', 'Ask (driving)'],
  ['bookmark', 'Bookmark'],
  ['nextch', 'Next chapter'],
  ['prevch', 'Previous chapter'],
];
export const LOCK_DEFAULT = ['speed', 'sleep', 'ask'];
export const LOCK_MAX = 3;

/** Add / remove a button from the chosen ones (adding a 4th drops the oldest pick). */
export function toggleLock(list, id) {
  const cur = Array.isArray(list) ? list : LOCK_DEFAULT;
  if (cur.includes(id)) return cur.filter((x) => x !== id);
  return [...cur, id].slice(-LOCK_MAX);
}

// The speed button steps through these, then starts over.
export const LOCK_SPEEDS = [0.8, 1, 1.25, 1.5, 1.75, 2];
export function nextSpeed(rate) {
  return LOCK_SPEEDS.find((r) => r > (rate || 1) + 0.01) ?? LOCK_SPEEDS[0];
}
export const speedLabel = (rate) => `${+(+rate || 1).toFixed(2)}×`;

// The sleep button: off → 15 → 30 → 60 min → end of chapter → off.
export const LOCK_SLEEPS = [15, 30, 60, 'track', null];
export function nextSleep(step) {
  const i = LOCK_SLEEPS.indexOf(step ?? null);
  return LOCK_SLEEPS[(i + 1) % LOCK_SLEEPS.length];
}
export function sleepLabel({ sleepUntil, sleepEndOfTrack } = {}, now = Date.now()) {
  if (sleepEndOfTrack) return 'Sleep: end of chapter';
  if (sleepUntil && sleepUntil > now) return `Sleep: ${Math.ceil((sleepUntil - now) / 60e3)} min`;
  return 'Sleep timer';
}

/**
 * Where Next / Previous chapter goes: the chapter (from `chapters`) to start, or null.
 * Previous goes to the start of this chapter first when more than 5 s into it.
 */
export function chapterStep(chapters, g, dir) {
  if (!chapters?.length) return null;
  let i = chapters.findIndex((c) => g >= c.start && g < (c.end || Infinity));
  if (i < 0) i = g < chapters[0].start ? -1 : chapters.length - 1;
  if (dir > 0) return chapters[i + 1] || null;
  if (i >= 0 && g - chapters[i].start > 5) return chapters[i];
  return chapters[Math.max(0, i - 1)] || null;
}

// ------------------------------------------------------------- equalizer
export const EQ_BANDS = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
export const EQ_MAX = 12;
export const EQ_PRESETS = [
  ['Flat', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  ['Clear voice', [-4, -3, -2, -1, 0, 2, 4, 3, 1, -2]],
  ['Less hiss', [0, 0, 0, 0, 0, 0, -1, -4, -7, -9]],
  ['Warm', [3, 3, 2, 1, 0, -1, -1, -2, -2, -3]],
  ['Less boom', [-8, -7, -5, -3, -1, 0, 0, 0, 0, 0]],
  ['Bright', [-1, -1, 0, 0, 0, 1, 2, 4, 5, 5]],
];
export const FLAT = EQ_PRESETS[0][1];

/** Ten numbers in −12…+12, whatever was saved. */
export function cleanEq(g) {
  return EQ_BANDS.map((_, i) => Math.max(-EQ_MAX, Math.min(EQ_MAX, Math.round(+(g?.[i] ?? 0) || 0))));
}
export const isFlat = (g) => cleanEq(g).every((x) => x === 0);
/** The preset these gains are, or '' (your own curve). */
export function presetOf(g) {
  const c = cleanEq(g).join();
  return EQ_PRESETS.find(([, v]) => v.join() === c)?.[0] || '';
}

/**
 * What the home-screen player widget shows (Android, issue #20). Rounded so it changes about
 * once a minute while playing, not every second: the widget is only redrawn when this changes.
 */
export function widgetInfo({ book, playing, rate, sleepUntil, sleepEndOfTrack } = {}, chapters = [], g = 0, total = 0, now = Date.now()) {
  if (!book) return null;
  const i = chapters.findIndex((c, k) => g >= c.start && g < (c.end ?? chapters[k + 1]?.start ?? Infinity));
  const ch = chapters[i];
  const start = ch ? ch.start : 0;
  const end = ch ? (ch.end ?? chapters[i + 1]?.start ?? total) : total;
  const min = Math.max(0, Math.ceil((end - g) / (+rate || 1) / 60));
  const span = end - start;
  const sleep = sleepEndOfTrack ? 'End of ch' : sleepUntil && sleepUntil > now ? `${Math.ceil((sleepUntil - now) / 60e3)} min` : '';
  return {
    title: book.title || '',
    author: book.author || '',
    narrator: book.narrator || '',
    chapter: ch ? (chapters.length > 1 ? `Ch ${i + 1}` : '') : '',
    chapterName: ch?.title && !/^(chapter|track|part)?\s*\d+$/i.test(ch.title.trim()) ? ch.title.trim() : '',
    left: span > 0 && end > g ? `${min} min left` : '',
    progress: span > 0 ? Math.min(1, Math.max(0, Math.round(((g - start) / span) * 50) / 50)) : 0,
    speed: (+rate || 1) === 1 ? '' : speedLabel(rate),
    sleep,
    playing: !!playing,
  };
}
