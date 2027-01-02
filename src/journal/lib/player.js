import { record as playStartRecord, keep as keepPlayStart } from '../../lib/playstart.js';
import { Capacitor } from '@capacitor/core';
// Global audiobook player: multi-track books, chapters, speed, sleep timer,
// bookmarks, progress persistence and system media controls. Audio output is
// delegated to an engine (native Media3 on Android, <audio> on the web).
import * as stats from '../../lib/stats.js';
import { catchUpFor } from '../../lib/resume.js';
import { pauseBefore } from '../../lib/speechpause.js';
import { LOCK_DEFAULT, nextSpeed, speedLabel, nextSleep, sleepLabel, chapterStep, cleanEq, isFlat, widgetInfo } from '../../lib/lockbuttons.js';
import { createEngine } from '../../lib/engine.js';
import { adoptPlace } from '../../lib/nativeplace.js';
import { explainFormatError, friendlyError } from '../../lib/formaterror.js';
import { canPlay, markCantPlay } from '../../lib/playable.js';
import { progress, bookmarks, settings, summarize, persisted, removeBookmark } from '../../lib/store.js';
import { syncProgress, switchTracks, closeSession, serverPlace, mirrorPlace, connected as absConnected } from '../sources/audiobookshelf.js';
import { fetchStatus } from '../sources/debrid.js';
import { applyLocal, isDownloaded, downloads } from './downloads.js';
import { otherCopyProgress, sameWork } from './works.js';
import { shouldTryOtherCopy, switchingLine } from '../../lib/fallback.js';
import { estimateDuration, copyPlace, partByPercent, fitted } from '../../lib/place.js';
import { samePhoneBook } from '../../lib/match.js';
import { localCfg } from '../sources/local.js';
import { fixFor, coverNow } from './meta.js';

/** The cover the app shows for a book (your pick, a phone book's own) — for the lock screen too. */
// …else the cover the app shows for it (found by the details lookup — a phone book without a
// picture in its folder showed one everywhere but on the lock screen; user, 1 Dec).
const artworkOf = (b) => fixFor(b?.uid)?.cover || (b?.source === 'loc' && (localCfg.get().books || []).find((x) => x.uid === b.uid)?.cover) || b?.cover || coverNow(b) || '';

// The lock screen's cover: a small picture handed over as data, not an address. A cover on your
// Audiobookshelf (http://192.168…, signed in) or any plain-http host never showed there (the
// phone made it https:// and couldn't load it; user, 28 Nov). Made once per cover, 512 px.
const lockArtCache = new Map();
/**
 * No cover yet (a new install hasn't made or looked them up): a phone book's cover made now, else
 * the online lookup — waited for 2.5 s at most, so playing never waits long for a picture.
 */
function findArt(b) {
  const find = (async () => {
    if (b.source === 'loc') {
      const { coverNowFor } = await import('../sources/local.js');
      if (await coverNowFor(b.uid)) return;
    }
    const { lookup } = await import('./meta.js');
    await lookup(b, { urgent: true });
  })().catch(() => {});
  return Promise.race([find, new Promise((r) => setTimeout(r, 2500))]);
}
export { artworkOf };
function lockArt(b) {
  const url = artworkOf(b);
  if (!url || /^data:/.test(url)) return Promise.resolve(url);
  if (lockArtCache.has(url)) return lockArtCache.get(url);
  const p = import('../../lib/image.js')
    .then((m) => (m.needsProxy(url) ? m.loadImage(url) : url))
    .then((src) => (/^data:/.test(src) ? shrinkArt(src) : src))
    .catch(() => url);
  lockArtCache.set(url, p);
  return p;
}
function shrinkArt(src) {
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => {
      try {
        const k = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k);
        c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        ok(c.toDataURL('image/jpeg', 0.85));
      } catch {
        ok(src);
      }
    };
    img.onerror = () => ok(src);
    img.src = src;
  });
}
// Waits for the picture a moment at most (playback never waits longer than that for a cover).
const lockArtNow = (b) => Promise.race([lockArt(b), new Promise((r) => setTimeout(() => r(artworkOf(b)), 800))]);

// ---- safety net: a part that won't play --------------------------------------
// First a fresh link and one more try; then another copy of the same book you
// have (downloaded, on the phone, Audiobookshelf, TorBox / Real-Debrid), at the
// same point in the book.
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const IOS = typeof navigator !== 'undefined' && Capacitor.getPlatform() === 'ios';
let rescue = { key: '', step: 0 };
const rescueTried = new Set(); // copies already tried for this listen
/**
 * The names a book may go by when looking for another copy: its title, and — when the server's
 * title is wrong (e.g. the author's name) — the title in its own file names
 * ("The Selfish Gene Unabridged 1_001" → "The Selfish Gene").
 */
async function titlesFor(b) {
  const { searchTitle, words } = await import('../../lib/match.js');
  const fromFiles = [b?.tracks?.[0]?.title, state.book?.uid === b?.uid ? state.tracks[0]?.title : '', b?.chaptersMeta?.[0]?.title, b?.part0, progress.get()[b?.uid]?.book?.part0]
    .map((x) => searchTitle(x || ''))
    .find((x) => words(x).length >= 2 && !/^(chapter|part|track|disc|cd)\b/i.test(x));
  // A "title" that is really the author's name ("Richard Dawkin" for a Dawkins book) finds the
  // author's other books, never this one: left out.
  const by = words(b?.author || '');
  const isAuthor = (t) => {
    const w = words(t);
    return w.length > 0 && w.every((x) => by.some((a) => a === x || (x.length > 3 && (a.startsWith(x) || x.startsWith(a)))));
  };
  return [...new Set([fromFiles, b?.title].filter((t) => t && !isAuthor(t)))];
}
/**
 * No copy of your own: a result from your sources that your TorBox / Real-Debrid can play
 * at once (cached there), found by the book's title (or its file name's). { details, where } or null.
 */
async function instantCopy(book, why) {
  const cloud = await import('../sources/debrid.js');
  const provider = cloud.preferredProvider(settings.get().debridPreferred);
  if (!provider) return null;
  const { searchSources, sourceAddons } = await import('../sources/sourceaddons.js');
  if (!sourceAddons().length) return null;
  const { getDetails } = await import('../sources/index.js');
  const where = cloud.providerName(provider);
  const ebookish = /\b(epub|pdf|mobi|azw3?|ebook)\b/i;
  const { matches } = await import('../../lib/match.js');
  const usable = (r, title) =>
    r && !r.loose && matches(title, r.title || '') && (r.magnet || r.hash) && r.contentType !== 'ebook' && !ebookish.test(`${r.title} ${r.format || ''}`) && (provider === 'torbox' ? r.cache?.torbox : r.cache?.realdebrid) && !rescueTried.has('h:' + r.hash);
  const titles = await titlesFor(book);
  if (!titles.length) return null; // only the author's name to go by: nothing safe to look for
  if (why) set({ loading: true, error: null, phase: `${why} — looking for it ready in your ${where}…` });
  // Every title at once; the first source that has it ready wins (no waiting for slow ones).
  const pick = await new Promise((resolve) => {
    let done = false;
    const finish = (v) => !done && ((done = true), resolve(v));
    const tries = titles.map((title) =>
      searchSources({ title, author: book.author || '' }, (n, list) => {
        const r = (list || []).filter((x) => usable(x, title)).sort((x, y) => (y.seeders || 0) - (x.seeders || 0))[0];
        if (r) finish({ r, title });
      }).catch(() => {})
    );
    Promise.all(tries).then(() => finish(null));
    setTimeout(() => finish(null), 20000);
  });
  if (!pick) return null;
  rescueTried.add('h:' + pick.r.hash);
  try {
    if (why) set({ loading: true, error: null, phase: `${why} — playing it from your ${where} (ready there)…` });
    const stub = await cloud.prepareMagnet(provider, pick.r);
    const details = await getDetails({ ...stub, title: pick.title, author: book.author || pick.r.author || stub.author, cover: book.cover || stub.cover });
    if (details?.tracks?.length || details?.resolveTracks) return { details, where };
  } catch {}
  return null;
}
async function otherCopy(b) {
  const { localSrc, findOwned } = await import('../sources/index.js');
  const { matches, mainTitle } = await import('../../lib/match.js');
  for (const title of await titlesFor(b)) {
    const hit = await otherCopyNamed({ ...b, title }, findOwned, localSrc, matches, mainTitle(title));
    if (hit) return hit;
  }
  return null;
}
async function otherCopyNamed(b, findOwned, localSrc, matches, t) {
  if (!t) return null;
  const same = (x) => x && x.uid !== b.uid && !rescueTried.has(x.uid) && x.kind !== 'text' && canPlay(x) && matches(t, `${x.title || ''} ${x.rawName || ''}`);
  const o = await findOwned(b).catch(() => null);
  // Real-Debrid failing: your TorBox copy is the closest match (same files), so it goes first.
  const tb = b.source === 'rd' ? o?.cloud?.find((x) => x.source === 'tb' && same(x)) : null;
  if (tb) return { book: tb, label: 'your TorBox' };
  const dl = Object.values(downloads.get()).find((d) => d?.status === 'done' && same(d.book));
  if (dl) return { book: dl.book, label: 'your downloaded copy' };
  const ph = (localSrc.localCfg.get().books || []).find(same);
  if (ph) return { book: ph, label: 'the copy on this phone' };
  const s = o?.server?.find(same);
  if (s) return { book: s, label: 'your Audiobookshelf' };
  const c = o?.cloud?.find(same);
  if (c) return { book: c, label: c.source === 'rd' ? 'your Real-Debrid' : 'your TorBox' };
  return null;
}
/** Returns true when it took over (retrying or switching copies). */
async function recover(msg = '') {
  const b = state.book;
  if (!b || b.source === 'pod') return false;
  const key = `${b.uid}#${state.index}`;
  if (rescue.key !== key) rescue = { key, step: 0 };
  const t = state.tracks[state.index];
  const at = state.time || loadingAt?.at || 0;
  // Real-Debrid saying its file server is down (503 hoster_unavailable…): another try won't
  // help, go straight to TorBox.
  const rdDown = b.source === 'rd' && /\b5\d\d\b|hoster|unavailable|not available|infringing|too many/i.test(String(msg));
  if (rescue.step === 0 && t?.resolve && !b.offline && !rdDown) {
    rescue.step = 1;
    set({ loading: true, error: null, phase: 'Reconnecting…' });
    await delay(1500);
    t.url = null;
    loadTrack(state.index, at);
    return true;
  }
  if (rescue.step <= 1) {
    rescue.step = 2;
    const g = globalTime();
    // The downloaded files of this book won't play (deleted from the phone): the same book,
    // streamed from where it came from, at the same point.
    if (b.offline && downloads.get()[b.uid]?.status === 'done') {
      forgetDownload(b.uid);
      try {
        const { getDetails } = await import('../sources/index.js');
        set({ loading: true, error: null, phase: 'The downloaded files are gone — streaming it instead…' });
        const d = await getDetails({ ...b, tracks: undefined, offline: undefined });
        rescuing = true;
        await playBook(d, { globalStart: g, percent: progress.get()[b.uid]?.percent });
        return true;
      } catch {
        rescuing = false;
      }
    }
    rescueTried.add(b.uid);
    // Set when a cloud copy is being downloaded again (not done here yet): another copy plays meanwhile.
    let refetching = null;
    // A Real-Debrid book: your Audiobookshelf copy first (checked like "Already on your
    // Audiobookshelf"), then the same torrent from TorBox (instant when TorBox has it).
    if (b.source === 'rd') {
      try {
        const { absSrc, getDetails } = await import('../sources/index.js');
        const qb = await import('../sources/qbit.js');
        const hit = absSrc.connected() ? await qb.onServer({ title: b.title, author: b.author || '' }) : null;
        if (hit && !rescueTried.has(hit.uid)) {
          set({ loading: true, error: null, phase: 'Real-Debrid can’t serve this right now — playing it from your Audiobookshelf…' });
          const d = await getDetails(hit);
          rescuing = true;
          await playBook(d, { globalStart: g, percent: progress.get()[b.uid]?.percent });
          return true;
        }
      } catch {
        rescuing = false;
      }
    }
    if (b.source === 'rd' && b.hash) {
      try {
        const { cloud, getDetails } = await import('../sources/index.js');
        if (cloud.tbConnected()) {
          set({ loading: true, error: null, phase: 'Real-Debrid can’t serve this right now — playing it from TorBox…' });
          const stub = await cloud.prepareMagnet('torbox', { hash: b.hash, title: b.title });
          const d = await getDetails({ ...stub, title: b.title, author: b.author, cover: b.cover });
          rescuing = true;
          await playBook(d, { globalStart: g, percent: progress.get()[b.uid]?.percent });
          return true;
        }
      } catch {
        rescuing = false;
      }
    }
    const alt = await otherCopy(b).catch(() => null);
    // No copy of your own: one ready to stream from your sources (your server down, or the
    // cloud copy downloading again).
    // (Any copy that's gone — removed from TorBox or inactive there too — not just a server that's down.)
    if (!alt && (refetching || shouldTryOtherCopy(b, msg))) {
      const inst = await instantCopy(b, refetching || (b.source === 'abs' ? 'Your server isn’t answering' : 'This copy isn’t available any more')).catch(() => null);
      if (inst) {
        rescuing = true;
        await playBook(inst.details, { globalStart: g, percent: progress.get()[b.uid]?.percent });
        return true;
      }
    }
    if (alt) {
      set({ loading: true, error: null, phase: `This copy won't play — switching to ${alt.label}…` });
      try {
        const { getDetails } = await import('../sources/index.js');
        const d = await getDetails(alt.book);
        rescuing = true;
        await playBook(d, { globalStart: g, percent: progress.get()[b.uid]?.percent });
        return true;
      } catch {
        rescuing = false;
      }
    }
  }
  return false;
}
let rescuing = false;

const state = {
  book: null,
  tracks: [],
  index: 0,
  playing: false,
  loading: false,
  time: 0,
  duration: 0,
  rate: settings.get().speed || 1,
  error: null,
  phase: '', // what's happening while loading: shown in the player
  interrupted: false, // paused by a phone call / another app using audio
  preparing: null, // { provider, progress (0..1), state } while TorBox / Real-Debrid is still downloading
  sleepUntil: null, // timestamp
  sleepEndOfTrack: false,
};

const subs = new Set();
let emitQueued = false;
function emit() {
  if (emitQueued) return;
  emitQueued = true;
  const run = () => {
    if (!emitQueued) return; // already done (frame or the fallback below)
    emitQueued = false;
    const snap = { ...state };
    subs.forEach((f) => f(snap));
  };
  // Screen hidden (app in the background, the car playing): animation frames never come, so
  // everything listening (the car, Up next, saving) would wait until the app is opened.
  if (typeof document !== 'undefined' && (document.hidden || document.documentElement.dataset.away)) Promise.resolve().then(run);
  else {
    requestAnimationFrame(run);
    setTimeout(run, 300); // hidden before the frame came: still delivered
  }
}
// Called when a book (or podcast episode) plays to the very end.
const finishedSubs = new Set();
export const onFinished = (f) => (finishedSubs.add(f), () => finishedSubs.delete(f));
export const subscribe = (f) => (subs.add(f), f({ ...state }), () => subs.delete(f));
export const getState = () => ({ ...state });

function set(p) {
  if (timing && p.phase && p.phase !== timing.phase) stepTo(p.phase);
  if (timing && p.error) stopTiming();
  Object.assign(state, p);
  emit();
}

// ---- how long Play takes (Settings → Report a problem: a "Play timing" line) ----------------
// Each step from the tap to the first sound, how long the app itself was too busy to move on,
// and how full the phone's app storage is — so a slow start shows where the seconds went.
let timing = null;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
function startTiming(book) {
  // Still starting (openAndPlay → playBook, or a switch to another copy): one timing for it all.
  if (timing && now() - timing.t0 < 60e3) return;
  stopTiming();
  const t = now();
  timing = { t0: t, at: t, phase: 'Tap', steps: [], busy: 0, last: t, title: book?.title || '', src: book?.source || '' };
  timing.iv = setInterval(() => {
    const n = now();
    if (!timing) return;
    timing.busy = Math.max(timing.busy, n - timing.last - 100);
    timing.last = n;
    if (n - timing.t0 > 120e3) stopTiming();
  }, 100);
}
function stepTo(phase) {
  const n = now();
  timing.steps.push([timing.phase, n - timing.at]);
  timing.phase = phase;
  timing.at = n;
}
// A step the screen doesn't show (the phone-copy check, the lock-screen cover): timed all the same.
function mark(label) {
  if (timing && timing.phase !== label) stepTo(label);
}
function stopTiming() {
  if (timing) clearInterval(timing.iv);
  timing = null;
}
function storageMb() {
  try {
    let n = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      n += k.length + (localStorage.getItem(k) || '').length;
    }
    return (n * 2) / 1e6;
  } catch {
    return 0;
  }
}
function endTiming(src) {
  if (!timing) return;
  const tm = timing;
  stepTo('Playing');
  stopTiming();
  const sec = (ms) => `${(ms / 1000).toFixed(1)} s`;
  const total = now() - tm.t0;
  const steps = tm.steps.filter(([, ms]) => ms >= 50).map(([p, ms]) => `${p.replace(/…$/, '').replace(/ — .*$/, '').slice(0, 48)} ${sec(ms)}`);
  const line = `${sec(total)} — “${String(tm.title).slice(0, 40)}” (${src || tm.src}): ${steps.join(' · ') || 'at once'}; app busy up to ${sec(tm.busy)}; storage ${storageMb().toFixed(1)} MB`;
  import('./report.js').then(({ logError }) => logError('Play timing', line)).catch(() => {});
  try {
    keepPlayStart(playStartRecord({ title: tm.title, src: src || tm.src, total, steps: tm.steps, busy: tm.busy, prefetched: tm.prefetched })); // Settings → Playback → Play start timer
  } catch {}
}

// --- engine -----------------------------------------------------------------
const handlers = {
  time(pos, dur) {
    // A new link reports 0 until it has jumped to the resume point: don't lose the spot.
    if (loadingAt && loadingAt.at > 1 && pos < 0.5) return;
    const t = state.tracks[state.index];
    if (t && dur > 0) t.duration = dur;
    set({ time: pos, duration: dur || state.duration });
    if (pctSeek && dur > 0) {
      const ps = pctSeek;
      pctSeek = null;
      if (ps.i === state.index && ps.frac > 0.002) return seekTo(Math.min(dur - 5, ps.frac * dur));
    }
    saveProgress();
    stats.tick(state.playing, state.rate, state.book, globalTime());
    // The show's outro: treat it as the end of the episode.
    const o = showPrefsFor(state.book)?.outro || 0;
    if (o > 0 && dur > o * 2 && pos >= dur - o && !outroAt) {
      outroAt = pos;
      engine.pause();
      handlers.ended();
    }
    if (state.sleepUntil && Date.now() >= state.sleepUntil) fadeOutAndPause();
    if (state.playing && settings.get().skipCredits !== false) skipCredits();
    // "End of chapter" inside one long file (an M4B with chapter marks): stop at the mark.
    if (state.sleepChapterEnd && globalTime() >= state.sleepChapterEnd - 0.3) {
      set({ sleepChapterEnd: null, sleepEndOfTrack: false });
      fadeOutAndPause();
    }
  },
  playing(on) {
    if (sleepAgain(on)) return;
    if (on) loadingAt = null;
    if (on && timing) endTiming(state.book?.source);
    // Back after a break: a few seconds again, so the sentence you were in isn't lost
    // (5 s after a call or a notification, 30 s after a pause of hours). Not after a jump.
    if (on) catchUp();
    // The old part stopping while a new one loads (a chapter jump) isn't a pause either (#16).
    else if (state.book && !paused && !loadingAt) paused = listenBefore({ at: Date.now(), g: globalTime(), call: !!state.interrupted });
    set({ playing: on, ...(on ? { loading: false, error: null, phase: '', interrupted: false } : {}) });
    if (on) clearTimeout(resumeTimer), clearTimeout(stallTimer), (stallTimer = null);
    if (!on) saveProgress(true), stats.tick(false);
  },
  waiting() {
    if (!state.loading) set({ loading: true, phase: 'Buffering…' });
    // Stuck buffering on your server (e.g. you left home Wi‑Fi): try its other address.
    // (Android reports buffering many times a second: start the clock once.)
    if (isAbs(state.book) && !stallTimer)
      stallTimer = setTimeout(() => {
        stallTimer = null;
        if (state.loading && !state.error) trySwitch();
      }, 12000);
    // Anything else stuck on "Buffering…" (a podcast or cloud link that expired during a pause —
    // user, 28 Nov): the part is opened again at the same point, once; still stuck, it says so.
    else if (!isAbs(state.book) && !stallTimer)
      stallTimer = setTimeout(() => {
        stallTimer = null;
        if (!state.loading || state.error || !state.book) return;
        const here = `${state.book.uid}|${state.index}|${Math.round((state.time || 0) / 10)}`;
        if (reopenedAt === here) return set({ loading: false, phase: '', error: "It stopped loading — check your connection, then press play" });
        reopenedAt = here;
        const t = state.tracks[state.index];
        if (t?.resolve) t.url = undefined; // a cloud link: asked for afresh
        set({ phase: 'Reconnecting…' });
        loadTrack(state.index, state.time || 0, true);
      }, 12000);
  },
  ready() {
    clearTimeout(stallTimer);
    stallTimer = null;
    if (state.loading) set({ loading: false, phase: '' });
  },
  interrupted(on) {
    if (on && state.book) paused = paused ? { ...paused, call: true } : listenBefore({ at: Date.now(), g: globalTime(), call: true });
    if (on) set({ playing: false, loading: false, phase: '', interrupted: true });
    else set({ interrupted: false });
  },
  // The phone's player moved on to a queued part by itself.
  advanced(item) {
    const i = queueBase + item;
    if (!state.tracks[i] || i === state.index) return;
    loadingAt = null;
    set({ index: i, time: 0, duration: state.tracks[i].duration || 0 });
    sayGap(i);
    saveProgress(true);
    queueAhead(loadToken);
  },
  ended() {
    if (state.sleepEndOfTrack) {
      set({ sleepEndOfTrack: false, playing: false });
      saveProgress(true);
      return;
    }
    if (state.index < state.tracks.length - 1) loadTrack(state.index + 1, 0);
    else {
      set({ playing: false });
      saveProgress(true);
      // Ended within a minute of starting (a copy shorter than your place, a broken file): not
      // a finished book — don't move on to Up next.
      if (bookStartedAt && Date.now() - bookStartedAt < 60000) return set({ error: 'This copy ended right away — it may be shorter or incomplete. Try another copy from the book page.' });
      finishedSubs.forEach((f) => f(state.book));
    }
  },
  error: async (msg) => {
    clearTimeout(stallTimer);
    stallTimer = null;
    const token = loadToken;
    if (isAbs(state.book) && (await trySwitch())) return;
    if (token !== loadToken) return; // something else started loading meanwhile
    // The file's format can't be read: this copy won't be picked again, and the safety net
    // below goes straight to another copy.
    if (/PARSING_CONTAINER|format can't be played/i.test(String(msg)) && state.book) {
      const ft = state.tracks[state.index];
      markCantPlay(state.book.uid, explainFormatError(msg, ft?.name || ft?.url || '').split('.')[0]);
    }
    if (await recover(msg)) return;
    if (token !== loadToken) return;
    const t = state.tracks[state.index];
    msg = friendlyError(msg, { source: state.book?.source, file: t?.name || t?.url || '' });
    set({ loading: false, playing: false, phase: '', error: msg });
    checkCloud(state.index, state.time, msg);
  },
  remote(action, e = {}) {
    const s = settings.get();
    if (action === 'toggle') return toggle(); // the home-screen widget's play button
    if (action === 'next') skip(s.skipForward || 30);
    else if (action === 'previous') skip(-(s.skipBack || 15));
    else lockButton(action, e);
  },
};
const engine = createEngine(handlers);

// Skip silence and volume boost (Settings, per listener; Android only).
// Each audiobook remembers its own speed and volume boost (uid -> { speed, boost });
// a new book starts with the last ones you used.
export const bookPrefs = persisted('bookPrefs', {});
const prefOf = (b) => (b?.uid && b.source !== 'pod' ? bookPrefs.get()[b.uid] : null) || {};
function savePref(patch) {
  const uid = state.book?.uid;
  if (!uid || state.book.source === 'pod') return;
  bookPrefs.set((all) => {
    const keys = Object.keys(all);
    const next = keys.length > 400 ? Object.fromEntries(keys.slice(-300).map((k) => [k, all[k]])) : { ...all };
    next[uid] = { ...(all[uid] || {}), ...patch };
    return next;
  });
}

export function applyAudio() {
  const s = settings.get();
  const boost = prefOf(state.book).boost;
  engine.setSkipSilence?.(!!s.skipSilence)?.catch?.(() => {});
  engine.setBoost?.(boost ?? s.boost ?? 0)?.catch?.(() => {});
  engine.setEq?.(eqFor(state.book))?.catch?.(() => {});
  engine.setLeveling?.(prefOf(state.book).leveling ?? s.leveling ?? 0)?.catch?.(() => {});
}
applyAudio();
// The skip lengths, also for the car's and headset's skip buttons (the phone does those itself).
let skipsSent = '';
const sendSkips = () => {
  const s = settings.get();
  const key = `${s.skipForward || 30}/${s.skipBack || 15}`;
  if (key === skipsSent) return;
  skipsSent = key;
  engine.setSkips?.(s.skipForward || 30, s.skipBack || 15)?.catch?.(() => {});
};
sendSkips();
settings.subscribe(sendSkips);
export function setAudio(patch) {
  settings.patch(patch);
  if ('boost' in patch) savePref({ boost: patch.boost });
  if ('leveling' in patch) savePref({ leveling: patch.leveling });
  applyAudio();
}

// The 10-band equalizer (Android): this book's own curve, else the one for all books.
export function eqFor(book) {
  const own = prefOf(book).eq;
  return cleanEq(own || settings.get().eq);
}
/** Set the equalizer for this book (`all`: the default for every book without its own). */
export function setEq(gains, all = false) {
  const g = cleanEq(gains);
  if (all) {
    settings.patch({ eq: isFlat(g) ? null : g });
    savePref({ eq: undefined });
  } else savePref({ eq: g });
  applyAudio();
}

// --- lock-screen buttons (Android) ---------------------------------------------------------
let lockSleepStep = null;
function lockButton(action, e) {
  if (action === 'speed') return setRate(e.rate > 0 ? +e.rate : nextSpeed(state.rate));
  if (action === 'sleep') {
    if (!state.sleepUntil && !state.sleepEndOfTrack) lockSleepStep = null;
    lockSleepStep = nextSleep(lockSleepStep);
    return setSleep(lockSleepStep);
  }
  if (action === 'bookmark') return addBookmark();
  if (action === 'nextch' || action === 'prevch') {
    const c = chapterStep(chapters(), globalTime(), action === 'nextch' ? 1 : -1);
    if (!c) return;
    if (c.track != null) jumpTo(c.track);
    else seekGlobal(c.start);
    return;
  }
  // Ask with the app on screen: Driving mode, listening.
  if (action === 'ask') import('../components/drive-mode.jsx').then((m) => m.openDrive(true)).catch(() => {});
}
/** Driving mode opened over the lock screen closed: back to the lock screen. */
export const lockDone = () => engine.lockDone?.()?.catch?.(() => {});
let lockSent = '';
function sendLock() {
  if (!engine.setLockButtons) return;
  const s = settings.get();
  const buttons = Array.isArray(s.lockButtons) ? s.lockButtons : LOCK_DEFAULT;
  const o = { buttons, speed: speedLabel(state.rate), sleep: sleepLabel(state) };
  const key = JSON.stringify(o);
  if (key === lockSent) return;
  lockSent = key;
  engine.setLockButtons(o)?.catch?.(() => {});
}
setTimeout(() => {
  sendLock();
  settings.subscribe(sendLock);
  subscribe(sendLock);
  setInterval(sendLock, 60e3); // the sleep minutes left
});

// The home-screen player widget (Android, #20): sent only when what it shows changes (about once a
// minute while playing); the phone skips the redraw when no widget is on the home screen.
let widgetSent = '';
function sendWidget() {
  if (!engine.setWidget) return;
  const o = widgetInfo(state, state.book ? chapters() : [], state.book ? globalTime() : 0, state.book ? totalDuration() : 0);
  if (!o) return;
  const key = JSON.stringify(o);
  if (key === widgetSent) return;
  widgetSent = key;
  engine.setWidget(o)?.catch?.(() => {});
}
setTimeout(() => {
  subscribe(sendWidget);
  setInterval(sendWidget, 60e3); // the sleep and chapter minutes left
});

// Per-show podcast settings: own speed, skip the intro / the outro.
let showPrefsFor = () => null;
let showPrefsSave = null;
export const setShowPrefsSource = (get, save) => ((showPrefsFor = get), (showPrefsSave = save));
let outroAt = 0; // seconds into the episode where its outro starts (0 = none)

// --- Audiobookshelf: carry on from the same second on the server's other address ---
const isAbs = (b) => (b?.uid || '').startsWith('abs:');
let stallTimer = null;
let reopenedAt = ''; // where a stuck part was last opened again (once per place)
let lastSwitch = 0;
let switching = null;
let loadingAt = null; // { index, at } from starting a part until it plays
function trySwitch() {
  if (switching) return switching; // the error and the failed start both ask: switch once
  if (Date.now() - lastSwitch < 20000) return Promise.resolve(false); // don't bounce between addresses
  lastSwitch = Date.now();
  const book = state.book;
  const i = loadingAt?.index ?? state.index;
  const at = loadingAt?.at ?? state.time;
  switching = switchTracks(state.tracks)
    .catch(() => '')
    .then((moved) => {
      if (!moved || state.book !== book) return false;
      set({ error: null, phase: 'Switching to ' + moved.replace(/^https?:\/\//, '') + '…' });
      loadTrack(i, at, true);
      return true;
    })
    .finally(() => (switching = null));
  return switching;
}

// --- time helpers (global position across tracks) ---------------------------
// A part's length is only known once it has played. Until then it's estimated:
// from its file size at the rate of the parts already played, else as their
// average — so "% of book" and "time left" cover the whole book, not one file.
const estDuration = (i) => estimateDuration(state.tracks, i);
export function trackOffset(i) {
  const t = state.tracks[i];
  if (t && typeof t.offset === 'number') return t.offset;
  let o = 0;
  for (let k = 0; k < i; k++) o += estDuration(k);
  return o;
}
export function totalDuration() {
  return state.tracks.reduce((a, _, i) => a + estDuration(i), 0) || state.duration;
}
export function globalTime() {
  return trackOffset(state.index) + state.time;
}
export function chapters() {
  if (state.book?.chaptersMeta?.length) return state.book.chaptersMeta;
  return state.tracks.map((t, i) => ({ title: t.title, start: trackOffset(i), end: trackOffset(i) + estDuration(i), track: i, estimated: !(t.duration > 0) }));
}

// --- loading ----------------------------------------------------------------
let loadToken = 0;
async function loadTrack(i, startAt = 0, autoplay = true) {
  const token = ++loadToken;
  // Downloaded (maybe after this book was opened): play the files on the phone.
  if (state.book && !state.book.offline && isDownloaded(state.book.uid)) {
    const local = applyLocal(state.book);
    if (local.tracks?.length === state.tracks.length) set({ book: local, tracks: local.tracks });
  }
  const t = state.tracks[i];
  if (!t) return;
  if (state.preparing) stopWaiting();
  // A jump isn't a break: no "pick up the thread" rewind where it lands (#16).
  paused = null;
  loadingAt = { index: i, at: startAt };
  outroAt = 0;
  set({ index: i, loading: true, error: null, time: startAt, duration: t.duration || 0, phase: !t.url && t.resolve ? 'Getting the audio link…' : 'Connecting…' });
  if (startAt === 0) sayGap(i);
  try {
    let url = t.url;
    // A link fetched ahead of time that's getting old: fetch a new one.
    if (url && t.resolve && t.urlAt && Date.now() - t.urlAt > LINK_FRESH) url = null;
    if (!url && t.resolve) {
      url = await t.resolve();
      t.urlAt = Date.now();
      t.early = false;
      if (token === loadToken) set({ phase: 'Buffering… large files can take a few seconds' });
      t.url = url;
    }
    if (token !== loadToken) return;
    if (!url) throw new Error('No playable stream for this part');
    const b = state.book;
    const was = state.phase;
    mark('Lock-screen cover');
    const art = await lockArtNow(b);
    if (token !== loadToken) return;
    mark(was || 'Connecting…');
    await engine.load(url, {
      start: startAt,
      autoplay,
      rate: state.rate,
      headers: t.headers,
      // The lock screen: the book's title (not the file's name, "…ness - George Loewenstein.mp3").
      meta: { title: b.title || t.title, artist: b.author || '', album: b.title, artwork: art, bookId: b.uid, part: i, ...(t.mime ? { mime: t.mime } : {}) },
    });
    if (!autoplay) set({ loading: false, phase: '' });
    // A downloaded file that never starts (it sat on "Connecting…" for ever — user, 28 Nov):
    // after 8 s it counts as broken, and the book or episode streams from where it came from.
    if (autoplay && b.offline) {
      setTimeout(() => {
        if (token === loadToken && state.book?.uid === b.uid && state.loading && !state.playing && !state.error) handlers.error("The downloaded file won't start");
      }, 8000);
    }
    // One long file with chapter marks inside (M4B): read them, for the chapter list,
    // "end of chapter" and "next chapter".
    if (state.tracks.length === 1 && !b.chaptersMeta?.length) {
      const uid = b.uid;
      import('./m4bchapters.js')
        .then((m) => m.m4bChapters(uid, url, t.headers, () => (state.book?.uid === uid ? state.tracks[0]?.duration || state.duration : 0) || 0, b))
        .then((list) => list.length && state.book?.uid === uid && patchBook(uid, { chaptersMeta: list }))
        .catch(() => {});
    }
    queueBase = i;
    queueAhead(token);
  } catch (e) {
    if (token !== loadToken || e?.name === 'AbortError') return;
    if (e.pending) return waitForCloud(i, startAt, e.pending);
    // A link fetched ahead of time may have expired: get a fresh one, once.
    if (t.early && t.resolve) {
      t.early = false;
      t.url = null;
      return loadTrack(i, startAt, autoplay);
    }
    if (isAbs(state.book) && (await trySwitch())) return;
    if (token !== loadToken) return;
    if (await recover(e.message)) return;
    if (token !== loadToken) return;
    set({ loading: false, playing: false, phase: '', error: friendlyError(e.message || 'Playback failed', { source: state.book?.source }) });
  }
}

// --- the next parts, queued in the phone's player -----------------------------
// Android plays them one after another by itself, even with the screen off and
// the app asleep (the app's own code may not run then to start the next part).
let queueBase = 0; // the track the phone's player list starts with
const AHEAD = 3;
async function queueAhead(token) {
  if (!engine.queue || state.sleepEndOfTrack) return;
  const b = state.book;
  const items = [];
  for (let k = state.index + 1; k < Math.min(state.tracks.length, state.index + 1 + AHEAD); k++) {
    const t = state.tracks[k];
    try {
      if (!t.url && t.resolve) t.url = await t.resolve();
    } catch {
      break; // e.g. still downloading on TorBox: the app starts it itself later
    }
    if (token !== loadToken || !t.url) break;
    items.push({ url: t.url, title: b.title || t.title, artist: b.author || '', album: b.title, artwork: await lockArtNow(b), ...(t.mime ? { mime: t.mime } : {}) });
  }
  if (token === loadToken) engine.queue(items).catch?.(() => {});
}

// --- still downloading on TorBox / Real-Debrid --------------------------------
// Instead of failing on a half-downloaded file, show the download progress and
// start playing by itself once the service has the whole file.
let prepTimer = null;
const isCloud = (b) => /^(tb|rd):/.test(b?.uid || '');

function stopWaiting() {
  clearTimeout(prepTimer);
  prepTimer = null;
  if (state.preparing) set({ preparing: null });
}

function waitForCloud(i, startAt, status) {
  const book = state.book;
  set({ loading: false, playing: false, error: null, preparing: status });
  clearTimeout(prepTimer);
  prepTimer = setTimeout(async function poll() {
    if (state.book !== book) return;
    let st;
    try {
      st = await fetchStatus(book);
    } catch {
      prepTimer = setTimeout(poll, 15000);
      return;
    }
    if (state.book !== book) return;
    if (st.ready) {
      set({ preparing: null });
      state.tracks.forEach((t) => t.resolve && (t.url = null)); // links made mid-download are partial
      loadTrack(i, startAt);
    } else {
      set({ preparing: st });
      prepTimer = setTimeout(poll, 8000);
    }
  }, 8000);
}

/** After a playback error on a cloud book, check whether the service is still downloading it. */
async function checkCloud(i, startAt, msg) {
  const book = state.book;
  if (!isCloud(book)) return;
  let st = null;
  try {
    st = await fetchStatus(book);
  } catch {}
  if (state.book !== book || state.index !== i) return;
  if (st && !st.ready) return waitForCloud(i, startAt, st);
  if (/PARSING|MALFORMED|format can.t be played|UNSUPPORTED|no supported source|cannot play/i.test(msg || '')) {
    const more = i < state.tracks.length - 1;
    set({ error: `This part isn't a playable audio file — it may be damaged or packed in an archive.${more ? ' Tap ⏭ to skip to the next part.' : ''}` });
  }
}

/**
 * Start a book. `details` comes from sources.getDetails(); tracks may need a
 * playback session (Audiobookshelf, addon streams) which is resolved here.
 */
/**
 * Show the player straight away while a book's details are still being
 * fetched, so a tap on Play always gives visible feedback.
 */
// ---- getting ready before you press play ------------------------------------
// The book page and Home's "Continue" fetch the book's parts and the audio link of the
// part you'll resume in the background, so pressing play starts at once.
const LINK_FRESH = 20 * 60e3; // cloud links expire; older ones are fetched again
const ready = new Map(); // uid -> { t, details }

/** Fetch the audio link for the part this book would resume at (no-op if not needed). */
export async function prepare(details) {
  try {
    if (!details?.tracks?.length || details.offline || isDownloaded(details.uid)) return details;
    const saved = progress.get()[details.uid];
    const i = saved && !saved.finished ? Math.min(saved.track || 0, details.tracks.length - 1) : 0;
    const t = details.tracks[i];
    if (t && t.resolve && (!t.url || Date.now() - (t.urlAt || 0) > LINK_FRESH)) {
      t.url = await t.resolve();
      t.urlAt = Date.now();
      t.early = true;
    }
    // Warm the file up too (owner, 2 Jan: starts took 3 s one time and 9 s another): the server gets it ready and
    // the connection stays open, so play starts sooner. Once per link; under 0.6 MB.
    if (t?.url && /^https?:/.test(t.url) && engine.warm && t.warmed !== t.url) {
      t.warmed = t.url;
      engine.warm(t.url, t.headers, details.tracks.length === 1 || /\.(m4b|m4a|mp4)(\?|$)/i.test(t.url));
    }
  } catch {} // e.g. still downloading: playing will show that
  return details;
}

/** Get a book ready to play (details + link), kept for 15 minutes. */
export function prefetch(book, getDetails) {
  // The book already in the player, paused: warm its part up for when play is pressed.
  if (book?.uid && state.book?.uid === book.uid && !state.playing && !state.loading && state.tracks?.length)
    return void prepare({ ...state.book, tracks: state.tracks });
  if (!book?.uid || ready.has(book.uid) || state.book?.uid === book.uid) return;
  const entry = { t: Date.now(), details: null };
  ready.set(book.uid, entry);
  getDetails(book, { fast: true })
    .then((d) => prepare(d))
    .then((d) => (entry.details = d))
    .catch(() => ready.delete(book.uid));
}

// A different book: drop the previous one's parts at once, so nothing (the transcript,
// the progress bar) takes the old audio for the new book while it opens.
const freshBook = (book) => (state.book?.uid === book?.uid ? {} : { tracks: [], index: 0, time: 0, duration: 0 });

export async function openAndPlay(book, getDetails, opts) {
  stopWaiting();
  startTiming(book);
  set({ ...freshBook(book), book, loading: true, error: null, playing: false, phase: 'Opening the book…' });
  try {
    const early = ready.get(book.uid);
    ready.delete(book.uid);
    if (early?.details && Date.now() - early.t < 15 * 60e3) {
      if (timing) timing.prefetched = true; // got ready on the book page: the timer says so
      return playBook(early.details, opts);
    }
    const asked = getDetails(book, { fast: true });
    // Your server slow to answer: look for a copy ready in TorBox / Real-Debrid meanwhile, and
    // play whichever is ready first (as quick as tapping an instant source yourself).
    let details = book.source === 'abs' ? await Promise.race([asked, delay(6000).then(() => null)]) : await asked;
    if (!details) {
      const token = loadToken;
      const instant = instantCopy(book, '').catch(() => null);
      const first = await Promise.race([asked.then((d) => ({ d }), (e) => ({ e })), instant.then((i) => (i ? { i } : null))]);
      if (token !== loadToken) return; // you started something else meanwhile
      if (first?.d) details = first.d;
      else if (first?.i) {
        set({ phase: `Your server is slow — playing your ${first.i.where} copy (ready there)…` });
        const g = opts?.globalStart ?? (opts?.index == null && opts?.time == null ? progress.get()[book.uid]?.global : undefined);
        rescuing = true;
        return playBook(first.i.details, g != null && !progress.get()[book.uid]?.finished ? { globalStart: g, percent: progress.get()[book.uid]?.percent } : opts);
      } else {
        // The ready copy wasn't found first: whatever the server says decides.
        details = await asked;
      }
    }
    return playBook(details, opts);
  } catch (e) {
    if (await playOtherCopy(book, e, opts)) return;
    set({ loading: false, phase: '', error: friendlyError(e.message || String(e), { source: state.book?.source }) });
  }
}

/**
 * The copy you tapped won't open — your server is down, it's gone from your TorBox, its file was
 * deleted, its source says "not available": play another copy of the same book (on the phone,
 * downloaded, your Audiobookshelf, TorBox / Real-Debrid, else one ready in your sources) from the
 * same place, instead of stopping at an error. Before, only a server that was down or a network
 * error got this; anything else ended at a red "Can't play" while other copies were there.
 */
async function playOtherCopy(book, err, opts = {}, tries = 0) {
  if (tries > 3 || !shouldTryOtherCopy(book, err)) return false;
  rescueTried.add(book.uid); // never back to the copy that just failed
  try {
    const { localCfg } = await import('../sources/local.js');
    const { findOwned, getDetails } = await import('../sources/index.js');
    const near = [
      ...(localCfg.get().books || []).filter((b) => b.kind !== 'text'),
      ...Object.values(downloads.get())
        .filter((d) => d?.status === 'done')
        .map((d) => d.book),
    ];
    let copy = null;
    // By its title, then (a server title that's wrong) by the title in its file names.
    for (const title of await titlesFor(book)) {
      const named = { ...book, title };
      copy = near.find((c) => c && c.uid !== book.uid && sameWork(c, named) && !rescueTried.has(c.uid));
      if (!copy) {
        const o = await findOwned({ title, author: book.author || '' }).catch(() => null);
        copy = [...(o?.server || []), ...(o?.cloud || [])].find((c) => c.kind !== 'text' && c.uid !== book.uid && sameWork(c, named) && !rescueTried.has(c.uid));
      }
      if (copy) break;
    }
    if (!copy) {
      const inst = await instantCopy(book, book.source === 'abs' ? 'Your server isn’t answering' : 'That copy isn’t available');
      if (!inst) return false;
      const g = opts.globalStart ?? (opts.index == null && opts.time == null ? progress.get()[book.uid]?.global : undefined);
      rescuing = true;
      await playBook(inst.details, g != null && !progress.get()[book.uid]?.finished ? { globalStart: g, percent: progress.get()[book.uid]?.percent } : opts);
      return true;
    }
    rescueTried.add(copy.uid);
    const where = { loc: 'on this phone', tb: 'in TorBox', rd: 'in Real-Debrid', abs: 'on your Audiobookshelf' }[copy.source] || (downloads.get()[copy.uid] ? 'downloaded' : 'another copy');
    set({ loading: true, error: null, phase: switchingLine(book, where) });
    const d = await getDetails(copy);
    const g = opts.globalStart ?? (opts.index == null && opts.time == null ? progress.get()[book.uid]?.global : undefined);
    rescuing = true;
    await playBook(d, g != null && !progress.get()[book.uid]?.finished ? { globalStart: g, percent: progress.get()[book.uid]?.percent } : opts);
    return true;
  } catch {
    rescuing = false;
    // That copy wouldn't open either: the next one (each tried copy is remembered, so no loop).
    return playOtherCopy(book, err, opts, tries + 1);
  }
}

// Sources whose files are already on the phone, or that have no phone copy to look for.
const NO_PHONE_SWAP = new Set(['loc', 'pod', 'tts', 'sum', 'ss', 'url']);
/** This book in your "On this phone" folders (same title and author), with its details. */
async function phoneCopy(book) {
  const { localCfg, localUrl } = await import('../sources/local.js');
  const books = (localCfg.get().books || []).filter((b) => b && b.kind !== 'text' && b.uid !== book.uid && canPlay(b));
  if (!books.length) return null;
  const m = await import('../../lib/match.js');
  const hit = books.find((c) => sameWork(c, book)) || books.find((c) => samePhoneBook(book, c));
  const note = (msg) => import('./report.js').then((r) => r.logError?.('phone copy', msg)).catch(() => {});
  if (!hit) {
    const near = books.find((c) => m.matches(m.mainTitle(m.searchTitle(book.title)), `${c.title} ${c.rawName || ''}`));
    if (near) note(`“${near.title}” on the phone looked like “${book.title}” but wasn't taken`);
    return null;
  }
  const { getDetails } = await import('../sources/index.js');
  const d = await getDetails(hit);
  if (!d?.tracks?.length) return null;
  // Deleted since the last folder scan? Open the first file (2 bytes); if it's gone, stream as before.
  if (!(await fileThere(d.tracks[0].url, localUrl))) {
    note(`“${hit.title}”: its file isn't there any more — streaming instead`);
    return null;
  }
  return d;
}

/**
 * Is this file on the phone still there? Opens 2 bytes of it (2 s at most). True for no URL or a
 * file that isn't on the phone; false when it's gone or didn't answer. `sure`: false only when the
 * phone said it isn't there (a slow answer counts as there — a download is never dropped for that).
 */
async function fileThere(u, toUrl = null, sure = false) {
  if (!u || !/^(content|file|capacitor|blob):|_capacitor_/.test(u)) return true;
  if (!toUrl) toUrl = (await import('../sources/local.js')).localUrl;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 2000);
  try {
    const r = await fetch(/^(content|file):/.test(u) ? toUrl(u) : u, { headers: { Range: 'bytes=0-1' }, signal: ctl.signal });
    return r.ok;
  } catch {
    return sure;
  } finally {
    clearTimeout(t);
  }
}

/** A download whose files are gone: shown as needing to be downloaded again, and not used. */
function forgetDownload(uid) {
  downloads.set((all) => (all[uid] ? { ...all, [uid]: { ...all[uid], status: 'error', done: 0, error: 'Its files were deleted from the phone — download it again' } } : all));
}

// A part missing from the book's numbering (its book check found it): said when the player
// reaches the part after it, instead of jumping on silently. Once per book and place.
const gapsSaid = new Set();
function sayGap(i) {
  const hole = state.book?.partsCheck?.gapBefore?.[i];
  const key = `${state.book?.uid}#${i}`;
  if (!hole?.length || gapsSaid.has(key)) return;
  gapsSaid.add(key);
  const parts = hole.length === 1 ? `Part ${hole[0]} is` : `Parts ${hole[0]}–${hole[hole.length - 1]} are`;
  import('../components/common.jsx').then(({ toast }) => toast(`${parts} missing from this copy — carrying on with the next part`)).catch(() => {});
}

let pctSeek = null; // { i, frac }: go to this point of part i once its length is known
let bookStartedAt = 0; // when a copy the app switched to started (one that 'ends' at once isn't finished)
export async function playBook(details, { index, time, globalStart, percent, autoplay = true, exact = false } = {}) {
  if (details && !artworkOf(details)) await findArt(details);
  if (details) lockArt(details); // the lock screen's cover, ready by the time the audio starts
  if (autoplay) startTiming(details);
  bookStartedAt = rescuing ? Date.now() : 0;
  pctSeek = null;
  stopWaiting();
  // Another book (or the same one again): the previous server session is done.
  if (state.book) {
    saveProgress(true);
    endAbsSession();
  }
  // A book you chose (not a switch by the safety net): start its list of tried copies afresh.
  if (!rescuing) rescueTried.clear();
  const wasRescue = rescuing;
  rescuing = false;
  if (details && !details.offline && isDownloaded(details.uid)) {
    const local = applyLocal(details);
    // Its files deleted since (in My Files, or by a cleaner app): stream it from where it came from,
    // and the download shows as needing to be done again — not a "can't play" on a gone file.
    if (await fileThere(local.tracks?.[0]?.url, null, true)) details = local;
    else forgetDownload(details.uid);
  }
  // The same book is also on this phone ("On this phone" folders): play that, not the cloud.
  if (!wasRescue && !exact && details && !details.offline && !NO_PHONE_SWAP.has(details.source) && details.kind !== 'text') {
    mark('Looking on this phone…');
    const phone = await phoneCopy(details).catch(() => null);
    if (phone) {
      const p = progress.get()[details.uid];
      const g = globalStart ?? (index == null && time == null && p && !p.finished ? p.global : undefined);
      rescuing = true;
      return playBook(phone, g != null ? { globalStart: g, percent: p?.percent, autoplay } : { index, time, globalStart, percent, autoplay });
    }
  }
  set({ ...freshBook(details), loading: true, error: null, book: details, phase: 'Opening the book…' });
  try {
    let tracks = details.tracks;
    let serverStart = 0;
    let server = null;
    if (!tracks?.length && details.resolveTracks) {
      set({ phase: 'Starting a session on your server…' });
      // Your server slow to start a session: look for a copy ready in TorBox / Real-Debrid
      // meanwhile and play whichever is ready first (no waiting out every timeout).
      const asked = details.resolveTracks();
      asked.catch(() => {});
      let r = details.uid.startsWith('abs:') ? await Promise.race([asked, delay(6000).then(() => null)]) : await asked;
      if (!r) {
        set({ phase: 'Your server is slow — also looking for a copy ready in TorBox / Real-Debrid…' });
        const inst = instantCopy(details, '').catch(() => null);
        const first = await Promise.race([asked.then((v) => ({ v }), (e) => ({ e })), inst.then((i) => (i ? { i } : null))]);
        if (state.book?.uid !== details.uid) return; // you started something else meanwhile
        if (first?.v) r = first.v;
        else if (first?.i) {
          set({ phase: `Your server is slow — playing your ${first.i.where} copy (ready there)…` });
          const p = progress.get()[details.uid];
          const g = globalStart ?? (index == null && time == null && p && !p.finished ? p.global : undefined);
          rescuing = true;
          return playBook(first.i.details, g != null ? { globalStart: g, percent: p?.percent } : { autoplay });
        } else r = await asked;
      }
      tracks = r.tracks;
      serverStart = r.startTime || 0;
      server = r.server || null;
    }
    // Only archives (.zip / .rar) in TorBox / Real-Debrid: unpacked on the phone, then played.
    if (!tracks?.length && details?.archives?.length) {
      const up = await import('./unpack.js');
      if (!up.canUnpack()) throw new Error('This one is packed in an archive (.zip / .rar), which this phone can’t unpack');
      set({ book: details, tracks: [], loading: true, phase: 'Downloading and unpacking the archive… (Library → Downloaded keeps it)' });
      try {
        return await up.unpackBook(details);
      } catch (e) {
        set({ loading: false, phase: '', error: e.message || String(e) });
        throw e;
      }
    }
    if (!tracks?.length) throw new Error('No audio tracks found for this title');
    set({ book: details, tracks, playing: false });
    // Played from another copy (TorBox, a download…): your server's place for this book
    // counts too — Absorb or the web player may have gone further since.
    // Asked at once but never waited for: a quick answer (home Wi-Fi) is used now; a slow one
    // (away from home, server off) is checked once the book plays — it waited 4 s every time.
    let laterPlace = null;
    if (!server && absConnected() && !details.uid.startsWith('abs:') && details.source !== 'pod') {
      const asked = serverPlace(details).catch(() => null);
      const place = await Promise.race([asked, delay(600).then(() => undefined)]);
      if (place === undefined) laterPlace = asked;
      const g = place && fitted(place, totalDuration());
      if (g != null) server = { time: g, updatedAt: place.updatedAt, finished: place.finished, percent: place.duration > 0 ? place.time / place.duration : undefined };
    }
    let saved = progress.get()[details.uid];
    // One place per book, whatever the copy: if you listened further on in another copy
    // (another source, a download, your server) more recently, carry on from there.
    const other = index == null && time == null && globalStart == null ? otherCopyProgress(details) : null;
    const useOther = other && (!saved || saved.finished || other.updatedAt > (saved.updatedAt || 0) + 60e3);
    if (useOther) saved = null;
    // Your server's place is newer (another app listened further, or went back): use it,
    // instead of sending this phone's older place back over it.
    const serverNewer =
      index == null && time == null && globalStart == null && server && !server.finished && server.time > 0 &&
      (!saved || server.updatedAt > (saved.updatedAt || 0) + 30e3) && (!useOther || server.updatedAt > other.updatedAt);
    if (serverNewer) saved = null;
    const resume = saved && !saved.finished;
    let i = index ?? (resume ? saved.track : 0) ?? 0;
    let t = time ?? (resume ? saved.time : 0);
    let g = globalStart ?? (serverNewer ? server.time : null) ?? (useOther ? other.global : null) ?? (index == null && time == null && !resume && serverStart ? serverStart : null);
    // Switched to another copy (another edition, another length): the same point by how far
    // through you were, never past its end.
    const whole = totalDuration();
    g = copyPlace(g, percent, whole);
    // The parts' lengths aren't known yet (a cloud copy before it loads, a free site's MP3 parts):
    // by how far through you were — the right part, then the right point in it once its length is
    // known. Without that, the beginning: seconds placed on parts of unknown length (all "0 long")
    // landed on the last part or a random one.
    if (g != null && !(whole > 0)) {
      const pc = percent > 0 ? percent : serverNewer ? server.percent : useOther ? other.percent : undefined;
      if (pc > 0) {
        pctSeek = partByPercent(pc, tracks);
        i = pctSeek.i;
      } else i = 0;
      t = 0;
      g = null;
    }
    if (g != null) ({ i, t } = locate(g));
    // Gentle rewind when resuming after a break.
    if (resume && index == null && time == null) {
      const st = settings.get();
      const own = st.rewindShort != null || st.rewindDay != null || st.rewindLong != null;
      const back = own ? catchUpFor({ at: saved.updatedAt }, Date.now(), st) : Date.now() - saved.updatedAt > 5 * 60e3 ? 10 : 0;
      if (back > 0) t = Math.max(0, t - back);
    }
    // Back after two weeks or more: the player offers a recap (fiction: characters too).
    const away = resume && saved.updatedAt ? Math.floor((Date.now() - saved.updatedAt) / 86400e3) : 0;
    set({ awayDays: away >= 14 ? away : 0 });
    // The show's own speed, and skip its intro when starting from the top.
    const pref = showPrefsFor(details) || {};
    const rate = pref.speed || prefOf(details).speed || settings.get().speed || 1;
    if (rate !== state.rate) set({ rate });
    // This book's own volume boost.
    applyAudio();
    if (pref.intro && !t && (i || 0) === 0) t = pref.intro;
    // autoplay false: ready but quiet (e.g. a scene is looked up first, then it plays from there).
    await loadTrack(Math.min(i, tracks.length - 1), t, autoplay);
    if (laterPlace && index == null && time == null && globalStart == null) {
      const newest = Math.max(saved?.updatedAt || 0, useOther ? other.updatedAt || 0 : 0);
      const startG = globalTime();
      laterPlace.then((place) => moveToServerPlace(details, place, newest, startG));
    }
  } catch (e) {
    if (await playOtherCopy(details, e, { index, time, globalStart, autoplay })) return;
    set({ loading: false, phase: '', error: friendlyError(e.message || String(e), { source: state.book?.source }) });
  }
}

/**
 * Your server's place came in after the book had started (another app went further since):
 * carry on from there — only while you're still near where it started (not after you moved).
 */
function moveToServerPlace(book, place, newest, startG = null) {
  if (!place || place.finished || state.book?.uid !== book.uid || place.updatedAt <= newest + 30e3) return;
  // Parts of unknown length: seconds can't be placed (it landed on the last part).
  if (!(totalDuration() > 0)) return;
  const g = fitted(place, totalDuration());
  const now = globalTime();
  if (g == null || Math.abs(g - now) <= 15) return;
  if (startG != null && Math.abs(now - startG) > 90) return;
  playAt(g);
  window.dispatchEvent(new CustomEvent('inkwell-toast', { detail: '⏩ Carrying on from your server’s place (another app went further)' }));
}

function locate(g) {
  for (let i = state.tracks.length - 1; i >= 0; i--) {
    const o = trackOffset(i);
    // A part whose start isn't known (the parts before it have no length yet) isn't a match:
    // every such part "starts at 0", so the last one won every time.
    if (i > 0 && !(o > 0)) continue;
    if (g >= o) return { i, t: g - o };
  }
  return { i: 0, t: 0 };
}

// --- playback history (lib/history.js listens) -----------------------------------
let historyHook = null;
export const setHistoryHook = (f) => (historyHook = f);
const hist = (type, g = globalTime(), to) => {
  try {
    historyHook?.(type, g, to);
  } catch {}
};

// --- controls ---------------------------------------------------------------
let resumeTimer = null;

// Where and when the book stopped, and whether a call / notification stopped it.
let paused = null;

// Start at a pause in speech (Settings → Playback, on unless turned off; Android): on pausing, the
// loudness of the stretch before is read in the background, so resuming can step back to the
// narrator's last breath before where it would start.
function listenBefore(p) {
  const st = settings.get();
  if (!engine.levels || st.startAtPause === false || !(state.time > 1)) return p;
  const own = [st.rewindShort, st.rewindDay, st.rewindLong].filter((x) => x != null);
  const span = Math.min(65, Math.max(30, ...own)) + 5;
  const t = state.time;
  return { ...p, index: state.index, t, levels: engine.levels({ from: Math.max(0, t - span), to: t }).catch(() => null) };
}

function catchUp() {
  const p = paused;
  paused = null;
  if (!p || !state.book) return;
  // Only where it stopped: after you've moved (a jump, a chapter, another book) it plays from there.
  if (Math.abs(globalTime() - p.g) > 3) return;
  const back = catchUpFor(p, Date.now(), settings.get());
  const target = Math.max(0, state.time - back);
  if (back > 0 && state.time > 1) {
    seekTo(target);
    window.dispatchEvent(new CustomEvent('inkwell-toast', { detail: `⏪ Back ${back} s to pick up the thread` }));
  }
  // Then to the breath just before (up to 4 s more; 3 s when there was no rewind).
  if (!p.levels || Date.now() - p.at < 1500) return;
  const book = state.book;
  const asked = Date.now();
  p.levels.then((lv) => {
    if (!lv || state.book !== book || state.index !== p.index) return;
    const at = pauseBefore(lv, target, { back: back > 0 ? 4 : 3 });
    // Still about where it started (allowing for the moment it took): step back to the breath.
    const drift = (Date.now() - asked) / 1000 + 1;
    if (at != null && at < target && state.time >= target - 0.5 && state.time <= target + drift + 1) seekTo(at);
  });
}

export function toggle() {
  if (state.preparing) return; // starts by itself when the download finishes
  if (state.error) return loadTrack(state.index, state.time); // retry after a failure
  if (state.playing) return engine.pause();
  // Back after a break: another app may have moved on (Absorb, the web player). Your
  // server's place, when it's newer than this phone's, is where this carries on.
  const saved = state.book && progress.get()[state.book.uid];
  // Asked in the background — it plays at once, and moves only if the server's place is newer.
  if (state.book && absConnected() && state.book.source !== 'pod' && Date.now() - (saved?.updatedAt || 0) > 45e3) {
    const book = state.book;
    const startG = globalTime();
    serverPlace(book)
      .catch(() => null)
      .then((place) => moveToServerPlace(book, place, saved?.updatedAt || 0, startG));
  }
  // Resuming: show it, and if nothing plays within 12s (dead connection or an
  // expired link after a long pause or a call), reload this part at the same spot.
  set({ loading: true, phase: state.interrupted ? 'Taking the audio back from the call…' : 'Resuming…', interrupted: false });
  clearTimeout(resumeTimer);
  resumeTimer = setTimeout(() => {
    if (state.playing || !state.book || engine.paused) return; // user paused again meanwhile
    state.tracks.forEach((t) => t.resolve && (t.url = null));
    set({ phase: 'Reconnecting…' });
    if (isAbs(state.book)) return trySwitch().then((ok) => ok || loadTrack(state.index, state.time));
    loadTrack(state.index, state.time);
  }, 12000);
  Promise.resolve(engine.play()).catch((e) => set({ loading: false, phase: '', error: e.message }));
}

export const pause = () => engine.pause();
/** Move within this part — a jump you made (noted in the playback history). */
export function seek(t) {
  if (!isFinite(t)) return;
  hist('seek', globalTime(), trackOffset(state.index) + t);
  seekTo(t);
}
function seekTo(t) {
  if (!isFinite(t)) return;
  const d = state.duration || engine.duration;
  const clamped = Math.max(0, d ? Math.min(t, d - 0.25) : t);
  loadingAt = null;
  engine.seek(clamped);
  set({ time: clamped });
}
export function seekGlobal(g) {
  hist('seek', globalTime(), g);
  const { i, t } = locate(g);
  if (i === state.index) seekTo(t);
  else loadTrack(i, t, state.playing);
}
export function skip(delta) {
  hist(delta < 0 ? 'back' : 'forward', globalTime(), globalTime() + delta);
  const t = state.time + delta;
  if (t < 0 && state.index > 0) {
    const prevTrack = state.tracks[state.index - 1];
    return loadTrack(state.index - 1, Math.max(0, (prevTrack.duration || 0) + t), state.playing);
  }
  const d = state.duration || engine.duration;
  if (d && t > d && state.index < state.tracks.length - 1) return loadTrack(state.index + 1, 0, state.playing);
  seekTo(t);
}
// Going to another part: the one playing stops at once, not after the new link is ready (#16).
const hushForJump = () => state.playing && engine.pause();
export function next() {
  if (state.index < state.tracks.length - 1) hist('chapter', globalTime(), trackOffset(state.index + 1)), hushForJump(), loadTrack(state.index + 1, 0);
}
export function prev() {
  hist('chapter', globalTime(), state.time > 5 || state.index === 0 ? trackOffset(state.index) : trackOffset(state.index - 1));
  if (state.time > 5 || state.index === 0) seekTo(0);
  else hushForJump(), loadTrack(state.index - 1, 0);
}
export function jumpTo(i, t = 0) {
  hist('chapter', globalTime(), trackOffset(i) + t);
  if (i !== state.index) hushForJump();
  loadTrack(i, t);
}
export function setRate(r) {
  engine.setRate(r);
  set({ rate: r });
  // A show with its own speed keeps the change for that show.
  if (showPrefsFor(state.book)?.speed && showPrefsSave) showPrefsSave(state.book, { speed: r });
  else settings.patch({ speed: r }), savePref({ speed: r });
}
export function setSleep(mode) {
  const wasTrack = state.sleepEndOfTrack;
  if (mode === 'track') engine.queue?.([]);
  else if (wasTrack && state.book) setTimeout(() => queueAhead(loadToken));
  // A book with chapter marks inside its file(s): the end of the chapter you're in.
  let chapterEnd = null;
  if (mode === 'track' && state.book?.chaptersMeta?.length) {
    const g = globalTime();
    const c = state.book.chaptersMeta.find((x) => g >= x.start && g < (x.end || Infinity));
    if (c?.end) chapterEnd = c.end;
  }
  if (mode === 'track') set({ sleepUntil: null, sleepEndOfTrack: true, sleepChapterEnd: chapterEnd });
  else if (!mode) set({ sleepUntil: null, sleepEndOfTrack: false, sleepChapterEnd: null });
  else set({ sleepUntil: Date.now() + mode * 60e3, sleepEndOfTrack: false, sleepChapterEnd: null });
  // Shake to restart: on with a timer of minutes, off otherwise.
  if (typeof mode === 'number' && mode > 0) (lastSleepMin = mode), settings.get().lastSleepMin !== mode && settings.patch({ lastSleepMin: mode }); // also Home's bedtime pick
  watchShake(typeof mode === 'number' && mode > 0);
}

/** Add details to the book that's playing (e.g. chapters fetched afterwards). */
export function patchBook(uid, patch) {
  if (state.book?.uid === uid) set({ book: { ...state.book, ...patch } });
}

/** Stop playback and dismiss the player completely. */
export function stop() {
  saveProgress(true);
  endAbsSession();
  loadToken++;
  Promise.resolve(engine.stop()).catch(() => {});
  stopWaiting();
  set({ book: null, tracks: [], playing: false, loading: false, error: null, time: 0, duration: 0, sleepUntil: null, sleepEndOfTrack: false });
}

/** Give a bookmark a better name (it's found by the moment it was made). */
export function renameBookmark(uid, createdAt, label) {
  if (!label) return;
  bookmarks.set((all) => ({ ...all, [uid]: (all[uid] || []).map((b) => (b.createdAt === createdAt ? { ...b, label } : b)) }));
}

/** Play from a moment in the book (seconds from its start), whether playing or paused. */
export function playAt(g) {
  hist('seek', globalTime(), Math.max(0, g));
  const at = locate(Math.max(0, g));
  if (at.i === state.index && state.playing) seekTo(at.t);
  else loadTrack(at.i, at.t, true);
}

/** Bookmarks play from a little before the marked moment, to catch the start of it. */
export const BOOKMARK_LEAD = 30;
export function playBookmark(bm) {
  const t = bm.time - BOOKMARK_LEAD;
  // Near the start of a part: the end of the part before it.
  const at = t >= 0 || !bm.track ? { i: bm.track, t: Math.max(0, t) } : locate(trackOffset(bm.track) + t);
  hist('bookmark', globalTime(), trackOffset(at.i) + at.t);
  if (at.i === state.index && state.playing) seekTo(at.t);
  else loadTrack(at.i, at.t, true);
}

export function addBookmark(label) {
  if (!state.book) return;
  const uid = state.book.uid;
  const bm = { track: state.index, time: state.time, global: globalTime(), label: label || `${state.tracks[state.index]?.title || 'Bookmark'}`, createdAt: Date.now() };
  bookmarks.set((all) => ({ ...all, [uid]: [...(all[uid] || []), bm].sort((a, b) => a.global - b.global) }));
  return bm;
}

/**
 * Highlight a transcript line: a bookmark at that moment, labelled with the line's words
 * (shown in Notes as a quote; tapping it plays from there). Highlighting it again removes it.
 * Returns true when added, false when removed.
 */
export function toggleQuote(time, text) {
  if (!state.book) return null;
  const uid = state.book.uid;
  const label = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  const list = bookmarks.get()[uid] || [];
  const same = list.find((b) => b.quote && b.track === state.index && (Math.abs(b.time - time) < 1.5 || b.label === label));
  if (same) {
    removeBookmark(uid, same.createdAt);
    return false;
  }
  const bm = { track: state.index, time, global: trackOffset(state.index) + time, label, quote: true, createdAt: Date.now() };
  bookmarks.set((all) => ({ ...all, [uid]: [...(all[uid] || []), bm].sort((a, b) => a.global - b.global) }));
  return true;
}

// --- progress ---------------------------------------------------------------
let lastSave = 0;
let lastSaved = { uid: '', g: -1 }; // the place last saved (to skip saving an unmoved, paused one)
function saveProgress(force = false) {
  if (!state.book || !state.tracks.length) return;
  const now = Date.now();
  // iPhone: every 12 s (each save rewrites the whole progress list, slow in its web view); Android 4 s.
  if (!force && now - lastSave < (IOS ? 12000 : 4000)) return;
  const total = totalDuration();
  const g = globalTime();
  // Paused and not moved: nothing new to save. (Saving it again would stamp an old place as
  // "just now" — switching to Absorb and back then sent chapter 28 over Absorb's chapter 29.)
  const same = lastSaved.uid === state.book.uid && Math.abs(g - lastSaved.g) < 1.5;
  if (same && !state.playing) return;
  lastSaved = { uid: state.book.uid, g };
  lastSave = now;
  const d = state.duration;
  // Finish line (Ink & Echo): you choose how far in a book counts as finished (default: the end).
  const line = Number(settings.get().finishAt) || 0;
  const finished = (state.index === state.tracks.length - 1 && ((d > 0 && state.time >= d - 2) || outroAt > 0)) || (line > 0 && total > 0 && g / total >= line);
  const uid = state.book.uid;
  progress.set((p) => ({
    ...p,
    [uid]: {
      startedAt: p[uid]?.startedAt || (p[uid]?.global > 60 ? undefined : now),
      kind: 'audio',
      track: state.index,
      time: state.time || 0,
      global: g,
      total,
      percent: total ? Math.min(1, g / total) : 0,
      finished: !!finished,
      finishedAt: finished ? p[uid]?.finishedAt || now : undefined,
      updatedAt: now,
      book: summarize(state.book),
    },
  }));
  if (!uid.startsWith('abs:') && absConnected() && state.book.source !== 'pod' && (force || finished || now - lastAbsSync >= 30000)) {
    // Another copy of a book that's also on your server: keep the server's place with it.
    lastAbsSync = now;
    mirrorPlace(state.book, g, total, !!finished);
  }
  if (uid.startsWith('abs:')) {
    // Real listening time since the last sync (for the server's history and stats).
    const listened = state.playing && lastAbsSync ? Math.min(60, (now - lastAbsSync) / 1000) * (state.rate || 1) : 0;
    if (force || finished || now - lastAbsSync >= 15000) {
      lastAbsSync = now;
      syncProgress(uid, g, total, !!finished, listened);
    }
  }
}
let lastAbsSync = 0;
/** The book is put away: close its server session (with the last place). */
function endAbsSession() {
  if (!state.book?.uid?.startsWith('abs:')) return;
  lastAbsSync = 0;
  // Only send the place if this phone moved it; else the server's (maybe newer) place stays.
  const moved = !(lastSaved.uid === state.book.uid && Math.abs(globalTime() - lastSaved.g) < 1.5) || state.playing;
  closeSession(moved ? globalTime() : null, totalDuration());
}

// Opening credits, the publisher's intro and end credits: skipped (Settings → Playback).
const CREDITS = /^(\d+\s*[-–.:]?\s*)?((opening|closing|end|ending)\s+credits|credits|intro(duction)?\s+(music|credits)|publisher'?s?\s+(intro|introduction|note)|audible\s+(intro|outro)|outro)$/i;
let creditsDone = '';
function skipCredits() {
  const list = chapters();
  if (list.length < 3) return;
  const g = globalTime();
  const i = list.findIndex((c) => g >= c.start && g < (c.end || Infinity));
  const c = list[i];
  if (!c || !CREDITS.test(String(c.title || '').trim())) return;
  const key = `${state.book?.uid}|${i}`;
  if (creditsDone === key) return; // skipped once; going back to it on purpose plays it
  creditsDone = key;
  if (i < list.length - 1) {
    playAt(list[i + 1].start);
    window.dispatchEvent(new CustomEvent('inkwell-toast', { detail: `⏭ Skipped “${c.title}”` }));
  } else if (i > 0) {
    // The end credits at the very end: the book is done.
    engine.pause();
  }
}

/** Where the sleep timer stopped each book, for "You drifted off — catch up". */
export const driftedOff = persisted('driftedOff', {});
function fadeOutAndPause() {
  hist('sleep');
  if (state.book?.uid) driftedOff.set({ [state.book.uid]: { g: globalTime(), at: Date.now() } });
  set({ sleepUntil: null });
  let step = 0;
  clearInterval(fadeIv);
  fadeIv = setInterval(() => {
    step++;
    engine.setVolume(Math.max(0, 1 - step / 20));
    if (step >= 20) {
      clearInterval(fadeIv);
      fadeIv = null;
      engine.pause();
      engine.setVolume(1);
      // A shake (or Play, on the headphones too) in the next 2 minutes still brings it back.
      sleptAt = Date.now();
      if (lastSleepMin && settings.get().sleepResume !== false)
        engine.sleepNote?.({ on: true, title: 'Sleep timer ended', text: `Press play in the next 2 minutes for ${lastSleepMin} more minutes` });
      clearTimeout(shakeOffTimer);
      shakeOffTimer = setTimeout(() => watchShake(false), 120e3);
    }
  }, 150);
}

// Shake the phone to restart the sleep timer (Smart AudioBook Player style; Android): while
// the timer runs, as it fades out, and up to 2 minutes after it paused the book.
let lastSleepMin = 0;
let fadeIv = null;
let sleptAt = 0;
let shakeOffTimer = null;
function watchShake(on) {
  engine.setShakeWatch?.(!!on && settings.get().shakeSleep !== false);
}
// Play or pause on your headphones (owner, 31 Dec, after AudioBooth): pause while it fades out keeps it
// playing with the timer again; Play within 2 minutes of it pausing the book starts the timer again.
// Returns true when it handled the change. Settings: sleepResume (on unless turned off).
function sleepAgain(on) {
  if (settings.get().sleepResume === false || !lastSleepMin || !state.book) return false;
  if (!on && fadeIv) {
    clearInterval(fadeIv);
    fadeIv = null;
    engine.setVolume(1);
    setSleep(lastSleepMin);
    engine.play();
    window.dispatchEvent(new CustomEvent('inkwell-toast', { detail: `😴 Sleep timer extended: ${lastSleepMin} min` }));
    return true;
  }
  if (on && sleptAt && Date.now() - sleptAt < 120e3) {
    sleptAt = 0;
    clearTimeout(shakeOffTimer);
    engine.sleepNote?.({ on: false });
    setSleep(lastSleepMin);
    window.dispatchEvent(new CustomEvent('inkwell-toast', { detail: `😴 Sleep timer restarted: ${lastSleepMin} min` }));
  }
  return false;
}
handlers.shake = () => {
  if (settings.get().shakeSleep === false || !lastSleepMin || !state.book) return;
  const fading = !!fadeIv;
  const justSlept = sleptAt && Date.now() - sleptAt < 120e3;
  if (!state.sleepUntil && !fading && !justSlept) return;
  if (fading) {
    clearInterval(fadeIv);
    fadeIv = null;
    engine.setVolume(1);
  }
  sleptAt = 0;
  clearTimeout(shakeOffTimer);
  engine.sleepNote?.({ on: false });
  setSleep(lastSleepMin);
  if (!state.playing) engine.play();
  window.dispatchEvent(new CustomEvent('inkwell-toast', { detail: `😴 Sleep timer restarted: ${lastSleepMin} min` }));
};

document.addEventListener('visibilitychange', () => saveProgress(true));
// iPhone: the place the player kept with the screen locked (the app's code was asleep and
// saved nothing) — taken over on opening / coming back, when it's newer than the app's.
async function adoptNativePlace() {
  if (!IOS || !engine.lastPlace) return;
  const place = await engine.lastPlace().catch(() => null);
  const uid = place?.bookId;
  // The book that's loaded right now keeps its own (live) place.
  if (!uid || state.book?.uid === uid) return;
  const next = adoptPlace(progress.get()[uid], place);
  if (next) progress.set((p) => ({ ...p, [uid]: next }));
}
if (IOS) {
  setTimeout(adoptNativePlace, 500);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && adoptNativePlace());
}
