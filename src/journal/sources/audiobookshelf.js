// Audiobookshelf — connect your self-hosted server: browse libraries, stream,
// and sync listening progress back to the server.
import { isWeb, getJson, sendJson, qs, cleanUrl } from '../../lib/http.js';
import { setCoverFix } from '../../lib/format.js';
import { abs } from '../../lib/store.js';
import { logError } from '../lib/report.js';

const cfg = () => abs.get();
const auth = () => ({ Authorization: `Bearer ${cfg().token}` });
// Two addresses for the same server (e.g. home LAN + Tailscale). The one that
// answers is used; on a connection failure the other is tried automatically.
let active = '';
let checkedAt = 0;
const trim = (u) => (u || '').replace(/\/+$/, '');
const base = () => trim(active || cfg().server);

async function reachable(url) {
  try {
    const r = await getJson(trim(url) + '/ping', { timeout: 3500, fresh: true });
    return r?.success !== false;
  } catch (e) {
    return !!e.status; // an HTTP error still means the host answered
  }
}

/** Pick the address that currently answers (cached for a minute). */
// The web app (an https page) can't use plain http:// addresses: browsers block them.
const usable = (u) => !(isWeb && typeof location !== 'undefined' && location.protocol === 'https:' && /^http:/i.test(u || ''));

export async function resolveServer(force = false) {
  const { server, altServer } = cfg();
  const both = [server, altServer].filter(Boolean);
  const ok = both.filter(usable);
  if (ok.length <= 1) return (active = trim(ok[0] || server));
  if (!force && active && Date.now() - checkedAt < 60e3) return active;
  checkedAt = Date.now();
  const order = active === trim(altServer) ? [altServer, server] : [server, altServer];
  for (const u of order) {
    if (await reachable(u)) {
      if (trim(u) !== active && active) console.info('Audiobookshelf: switched to', u);
      return (active = trim(u));
    }
  }
  return (active = trim(server));
}
export const connected = () => !!(cfg().server && cfg().token);

// Is the server answering at all (either address)? Remembered for 2 minutes when it isn't, so
// finding your copy of a book doesn't wait on a server that's off (it went on to TorBox only
// after every address and search had timed out).
let downUntil = 0;
export async function serverUp() {
  if (!connected()) return false;
  if (Date.now() < downUntil) return false;
  const { server, altServer } = cfg();
  for (const u of [active, server, altServer].filter(Boolean)) {
    if (await reachable(u)) {
      active = trim(u);
      checkedAt = Date.now();
      return true;
    }
  }
  downUntil = Date.now() + 120e3;
  return false;
}

// A saved cover link (in your library, progress, Continue…) has the address in use then (home
// Wi-Fi or Tailscale) and the sign-in token of then, which newer servers renew: away from home,
// or once the token was renewed, the picture was refused and the book showed its typed title.
// Shown with the address that answers now and the current token instead.
setCoverFix((u) => {
  const { server, altServer, token } = cfg();
  if (!token || !/\/api\/items\/[^/?]+\/cover/.test(u)) return u;
  const mine = [server, altServer].filter(Boolean).map(trim);
  const from = mine.find((x) => u.startsWith(x + '/api/items/'));
  if (!from) return u;
  const id = u.slice(from.length).match(/^\/api\/items\/([^/?]+)\/cover/)[1];
  return `${base()}/api/items/${id}/cover?${qs({ token, width: 400 })}`;
});
// Find out which address answers, so covers point at it from the start.
if (connected()) resolveServer().catch(() => {});

function normalizeServer(server) {
  const bare = cleanUrl(server, '').replace(/^:\/\//, '');
  // LAN servers are almost always plain http, so default to that when no scheme is typed.
  const isLocal = /^((\d{1,3}\.){3}\d{1,3}|localhost|[^/:]+\.local)([:/]|$)/i.test(bare);
  return cleanUrl(server, isLocal ? 'http' : 'https').replace(/\/+$/, '').replace(/\/login$/i, '');
}

// Authenticated GET/POST that transparently refreshes short-lived access
// tokens (Audiobookshelf 2.26+) once before giving up.
async function call(path, { method = 'GET', body, fresh, timeout } = {}) {
  const run = () =>
    method === 'GET' ? getJson(base() + path, { headers: auth(), fresh, ...(timeout ? { timeout } : {}) }) : sendJson(base() + path, method, body, auth());
  await resolveServer();
  if (!usable(base()))
    throw new Error("The web app can't use an http:// Audiobookshelf address — add your https (Tailscale) address in Settings → Audiobookshelf (as the main or the second address)");
  try {
    return await run();
  } catch (e) {
    // Network failure (no HTTP status): try the other address once.
    if (!e.status && cfg().altServer) {
      const before = base();
      if ((await resolveServer(true)) !== before) return run();
    }
    if (e.status === 401 && cfg().refreshToken && (await refresh())) return run();
    if (e.status === 401) throw new Error('Audiobookshelf session expired — please sign in again');
    if (!e.status && isWeb)
      throw new Error(`Can't reach ${base().replace(/^https?:\/\//, '')} from the web app — is Tailscale on here, and was Audiobookshelf started with ALLOW_CORS=1?`);
    throw e;
  }
}

async function refresh() {
  try {
    const res = await sendJson(base() + '/auth/refresh', 'POST', undefined, { 'x-refresh-token': cfg().refreshToken });
    const token = res?.user?.accessToken;
    if (!token) return false;
    abs.patch({ token, refreshToken: res.user.refreshToken || cfg().refreshToken });
    return true;
  } catch {
    return false;
  }
}

async function pickLibrary() {
  const libs = await libraries();
  const book = libs.find((l) => l.mediaType === 'book') || libs[0];
  abs.patch({ libraryId: book?.id || '' });
  return libs;
}

export async function login(server, username, password) {
  server = normalizeServer(server);
  let res;
  try {
    res = await sendJson(server + '/login', 'POST', { username: username.trim(), password }, { 'x-return-tokens': 'true' });
  } catch (e) {
    if (e.status === 401) throw new Error('Wrong username or password');
    if (!e.status && isWeb && /^http:/i.test(server)) throw new Error('The web app can only reach Audiobookshelf over https:// (browsers block http:// from secure pages) — use your Tailscale HTTPS address');
    if (!e.status && isWeb) throw new Error(`${server} refused the web app — in Audiobookshelf, set ALLOW_CORS=1 and restart the server (the Android app doesn't need this)`);
    if (!e.status) throw new Error(`Can't reach ${server} — check the address and that your phone is on the same network`);
    throw e;
  }
  const u = res?.user || {};
  // Prefer the long-lived legacy token when the server still issues one.
  const token = u.token || u.accessToken;
  if (!token) throw new Error('Login failed — the server returned no token');
  abs.set({ server, altServer: cfg().altServer || '', token, refreshToken: u.token ? '' : u.refreshToken || '', username: u.username || username, libraryId: '' });
  active = server;
  return pickLibrary();
}

// Sign in with an API key (Settings → API Keys in Audiobookshelf 2.26+) or a legacy token.
export async function loginWithKey(server, key) {
  server = normalizeServer(server);
  const token = String(key).trim().replace(/^Bearer\s+/i, '');
  const me = await getJson(server + '/api/me', { headers: { Authorization: `Bearer ${token}` }, fresh: true }).catch((e) => {
    throw new Error(e.status === 401 ? 'That API key was rejected' : `Can't reach ${server}`);
  });
  abs.set({ server, altServer: cfg().altServer || '', token, refreshToken: '', username: me.username || 'API key', libraryId: '' });
  active = server;
  return pickLibrary();
}

export function setAltServer(url) {
  const u = url.trim() ? normalizeServer(url) : '';
  abs.patch({ altServer: u });
  active = '';
  return resolveServer(true);
}

export function logout() {
  abs.set({ server: '', altServer: cfg().altServer, token: '', refreshToken: '', username: '', libraryId: '' });
  active = '';
}

let libNames = {};
export async function libraries() {
  const data = await call('/api/libraries', { fresh: true });
  const libs = data.libraries || [];
  libNames = Object.fromEntries(libs.map((l) => [l.id, l.name]));
  return libs;
}

// ---- Send to Audiobookshelf (a book from your cloud, uploaded into one of your folders) ----

/** Where uploads can go: every folder of your book libraries, as { library, folder, label }. */
export async function uploadTargets() {
  const libs = await libraries();
  const out = [];
  for (const l of libs.filter((x) => x.mediaType !== 'podcast')) {
    for (const f of l.folders || []) out.push({ library: l.id, folder: f.id, label: (l.folders.length > 1 ? `${l.name} › ${f.fullPath}` : l.name) });
  }
  return out;
}

/** The chosen place (Settings → Audiobookshelf → Send books to), else the first one. */
export async function uploadTarget() {
  const want = cfg().uploadTo;
  const all = await uploadTargets();
  return all.find((t) => want && t.library === want.library && t.folder === want.folder) || all[0] || null;
}

/** The upload address and a fresh sign-in (short-lived tokens are renewed first). */
export async function uploadAuth() {
  await call('/api/me', { fresh: true }); // renews an expired access token if needed
  return { url: base() + '/api/upload', token: cfg().token };
}

/** Look for new books in a library now (after an upload). */
export const scanLibrary = (id) => call(`/api/libraries/${id}/scan`, { method: 'POST' }).catch(() => {});

/** Why a list came back empty: which library, on which address. */
export function emptyHint() {
  const name = libNames[cfg().libraryId];
  if (!name) libraries().catch(() => {}); // learn the names for next time
  const where = base().replace(/^https?:\/\//, '');
  return `No books in ${name ? `the library “${name}”` : 'the chosen library'} on ${where}. If that's the wrong library, pick your audiobook library in Settings → Audiobookshelf.`;
}

function toBook(item) {
  const li = item.libraryItem || item;
  const md = li.media?.metadata || {};
  return {
    uid: 'abs:' + li.id,
    source: 'abs',
    kind: li.media?.numAudioFiles === 0 && li.media?.ebookFormat ? 'text' : 'audio',
    title: md.title || li.name || 'Untitled',
    author: md.authorName || (md.authors || []).map((a) => a.name).join(', '),
    // The server gives a cover address for every book, even one it has no picture for (that
    // answers "not found"): those count as without a cover, so Find missing covers sees them.
    cover: li.media && 'coverPath' in li.media && !li.media.coverPath ? '' : `${base()}/api/items/${li.id}/cover?${qs({ token: cfg().token, width: 400 })}`,
    year: md.publishedYear || '',
    duration: li.media?.duration || 0,
    genres: [...(md.genres || []), ...(li.media?.tags || [])],
  };
}

// The main library, plus the ebooks library when one is chosen (Settings → Audiobookshelf).
const libIds = () => [...new Set([cfg().libraryId, cfg().ebookLibraryId].filter(Boolean))];
// A library that can't be reached is skipped; if none can be reached, that's an error
// (not an empty list). strict: any unreachable library is an error.
async function fromLibraries(path, pick, strict = false) {
  const res = await Promise.allSettled(libIds().map((id) => call(`/api/libraries/${id}${path}`).then(pick)));
  const bad = res.filter((r) => r.status === 'rejected');
  if (bad.length && (strict || bad.length === res.length)) throw bad[0].reason;
  return res.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).map(toBook);
}

// No library chosen yet (e.g. signed in on another device): pick the audiobook library.
async function ensureLibrary() {
  if (!cfg().libraryId) await pickLibrary();
  return !!cfg().libraryId;
}

export async function recent() {
  if (!connected() || !(await ensureLibrary())) return [];
  return fromLibraries('/items?' + qs({ limit: 30, sort: 'addedAt', desc: 1, minified: 1 }), (d) => d.results || []);
}

/**
 * A library's books page by page (500 a page) until the server has given them all: it used to
 * stop at the first 500, so a library of 800 showed "500" (up to 10,000 here).
 */
export async function allPages(fetchPage, size = 500, maxPages = 20) {
  const out = [];
  for (let page = 0; page < maxPages; page++) {
    let d;
    try {
      d = await fetchPage(page);
    } catch (e) {
      // A later page failing (a slow home server): keep the books already in, once more first.
      if (!page) throw e;
      try {
        d = await fetchPage(page);
      } catch {
        out.partial = true;
        break;
      }
    }
    const got = d?.results || [];
    out.push(...got);
    const total = Number(d?.total) || 0;
    if (got.length < size || (total && out.length >= total)) break;
  }
  return out;
}

/** Whole library (every book, in pages), newest first. */
export async function all({ strict = false } = {}) {
  if (!connected() || !(await ensureLibrary())) return [];
  const res = await Promise.allSettled(
    // Up to 60 s a page: 500 books is a big answer for a small home server.
    libIds().map((id) => allPages((page) => call(`/api/libraries/${id}/items?` + qs({ limit: 500, page, sort: 'addedAt', desc: 1, minified: 1 }), { timeout: 60000 })))
  );
  const bad = res.filter((r) => r.status === 'rejected');
  if (bad.length && (strict || bad.length === res.length)) throw bad[0].reason;
  return res.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).map(toBook);
}

/**
 * How many books your libraries hold, as the server counts them (one tiny request each — the
 * Home tile shows this, so it's right even before the whole library has loaded). null if unknown.
 */
export async function count() {
  if (!connected() || !(await ensureLibrary())) return null;
  const res = await Promise.allSettled(libIds().map((id) => call(`/api/libraries/${id}/items?` + qs({ limit: 1, page: 0, minified: 1 }), { fresh: true })));
  const totals = res.map((r) => (r.status === 'fulfilled' ? Number(r.value?.total) : NaN));
  return totals.some((n) => Number.isFinite(n)) ? totals.filter(Number.isFinite).reduce((a, b) => a + b, 0) : null;
}

export async function inProgress() {
  if (!connected()) return [];
  const data = await call('/api/me/items-in-progress?limit=20', { fresh: true });
  return (data.libraryItems || []).map(toBook);
}

export async function search(term, { strict = false } = {}) {
  if (!connected() || !term.trim() || !(await ensureLibrary())) return [];
  return fromLibraries('/search?' + qs({ q: term, limit: 25 }), (d) => d.book || d.podcast || [], strict);
}

export async function details(book) {
  const id = book.uid.slice(4);
  const li = await call(`/api/items/${id}?expanded=1`);
  const b = toBook(li);
  const md = li.media?.metadata || {};
  return {
    ...book,
    ...b,
    description: md.description || '',
    subjects: md.genres || [],
    narrator: md.narratorName,
    ...(md.publisher ? { publisher: md.publisher } : {}),
    series: md.seriesName,
    chaptersMeta: (li.media?.chapters || []).map((c) => ({ title: c.title, start: c.start, end: c.end })),
    // Its ebook file (EPUB opens in the reader; any format can go to Kindle / another app).
    ebooks: ebookOf(li),
    ...transcriptOf(li),
    tracks: null, // resolved at play time through a playback session
    resolveTracks: () => startSession(id),
    link: `${base()}/item/${id}`,
  };
}

// A transcript in the book's folder (.vtt / .srt, e.g. made with Whisper): shown in step with the
// audio in the player's transcript, timed from the start of the book (owner, 31 Dec, after AudioBooth).
export function transcriptOf(li) {
  const files = (li.libraryFiles || []).filter((f) => /^\.(vtt|srt)$/i.test(f.metadata?.ext || ''));
  const f = files.find((x) => /vtt/i.test(x.metadata.ext)) || files[0];
  if (!f?.ino) return {};
  const url = `${base()}/api/items/${li.id}/file/${f.ino}?` + qs({ token: cfg().token });
  return { transcript: { url, type: /vtt/i.test(f.metadata.ext) ? 'text/vtt' : 'application/srt', global: true } };
}

function ebookOf(li) {
  const f = li.media?.ebookFile;
  if (!f) return [];
  const format = String(f.ebookFormat || (f.metadata?.ext || '').replace('.', '') || 'epub').toUpperCase();
  const url = `${base()}/api/items/${li.id}/ebook?` + qs({ token: cfg().token });
  return [{ name: f.metadata?.filename || `${li.media?.metadata?.title || 'Book'}.${format.toLowerCase()}`, format, size: f.metadata?.size || 0, url, resolve: async () => url }];
}

async function startSession(id) {
  const s = await call(`/api/items/${id}/play`, { method: 'POST', body: {
    deviceInfo: { clientName: 'AudioYam', deviceId: 'audiohub-android' },
    forceDirectPlay: true,
    mediaPlayer: 'html5',
    supportedMimeTypes: ['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/flac', 'audio/webm', 'audio/x-m4b'],
  } });
  const tok = cfg().token;
  const tracks = (s.audioTracks || []).map((t, i) => ({
    title: t.title || t.metadata?.filename || `Part ${i + 1}`,
    url: (/^https?:/.test(t.contentUrl) ? t.contentUrl : base() + t.contentUrl) + (t.contentUrl.includes('?') ? '&' : '?') + qs({ token: tok }),
    duration: t.duration,
    offset: t.startOffset,
    server: /^https?:/.test(t.contentUrl) ? '' : base(), // which address the link points at (for switching)
    // Native playback sends the token as a header too (newer servers prefer it).
    headers: { Authorization: `Bearer ${tok}` },
    index: i,
  }));
  // The server's own saved place and when it was saved (another app may be further on).
  const mp = await call(`/api/me/progress/${id}`, { fresh: true }).catch(() => null);
  const server = mp && mp.currentTime >= 0 ? { time: mp.currentTime || 0, updatedAt: mp.lastUpdate || 0, finished: !!mp.isFinished } : null;
  session = { id: s.id, uid: 'abs:' + id, at: Date.now() };
  return { tracks, sessionId: s.id, startTime: s.currentTime || 0, server };
}

// The playback session opened for the book playing: progress goes through it (the
// official apps do the same), so the server works out the percentage and counts the
// listening time. Without one (or once it's gone), progress is saved directly.
let session = null;
let lastError = '';
const failed = (e) => {
  const msg = e?.message || String(e);
  if (msg !== lastError) logError('abs-sync', msg);
  lastError = msg;
};

/**
 * Playback on one address failed or stalled: if the other address answers, point the
 * book's audio links at it. Returns the new address, or '' when there's nothing to switch to.
 */
export async function switchTracks(tracks) {
  if (!cfg().altServer || !tracks?.some((t) => t.server)) return '';
  const now = await resolveServer(true);
  let moved = false;
  for (const t of tracks) {
    if (t.server && t.server !== now && t.url?.startsWith(t.server)) {
      t.url = now + t.url.slice(t.server.length);
      t.server = now;
      moved = true;
    }
  }
  return moved ? now : '';
}

export async function syncProgress(uid, currentTime, duration, isFinished = false, timeListened = 0) {
  if (!connected() || !uid.startsWith('abs:')) return;
  if (session?.uid === uid && !isFinished) {
    try {
      await call(`/api/session/${session.id}/sync`, { method: 'POST', body: { currentTime, timeListened: Math.max(0, Math.round(timeListened)), duration } });
      lastError = '';
      return;
    } catch (e) {
      // The session ended on the server (restarted, timed out): save directly from now on.
      if (e?.status === 404) session = null;
      else return failed(e);
    }
  }
  try {
    await call(`/api/me/progress/${uid.slice(4)}`, {
      method: 'PATCH',
      body: { currentTime, duration, progress: duration ? Math.min(1, currentTime / duration) : 0, isFinished },
    });
    lastError = '';
  } catch (e) {
    failed(e);
  }
}

/** Close the playback session (book stopped or another one started). */
export async function closeSession(currentTime, duration, timeListened = 0) {
  const s = session;
  session = null;
  if (!s || !connected()) return;
  try {
    // No place given: close without touching the server's saved place.
    await call(`/api/session/${s.id}/close`, { method: 'POST', body: currentTime == null ? {} : { currentTime, timeListened: Math.max(0, Math.round(timeListened)), duration } });
  } catch (e) {
    if (e?.status !== 404) failed(e);
  }
}

// ---- Your server's place for any copy of a book --------------------------------
// Listening in another app (Absorb, the web player) moves the place on your server. A
// book played here from another copy (TorBox, a download) follows it, and its place is
// written back, so the two apps stay together.
const absIds = new Map(); // book uid -> server item id ('' = none on the server)
async function serverIdFor(book) {
  if (!book?.uid) return '';
  if (book.uid.startsWith('abs:')) return book.uid.slice(4);
  if (absIds.has(book.uid)) return absIds.get(book.uid);
  const [{ progress, library }, { sameWork }] = await Promise.all([import('../../lib/store.js'), import('../lib/works.js')]);
  const known = [...Object.values(progress.get()).map((p) => p?.book), ...Object.values(library.get())].find((b) => b?.uid?.startsWith('abs:') && sameWork(b, book));
  let id = known ? known.uid.slice(4) : '';
  if (!id) {
    try {
      const qb = await import('./qbit.js');
      const hit = await qb.onServer({ title: book.title, author: book.author || '' });
      if (hit?.uid?.startsWith('abs:')) id = hit.uid.slice(4);
    } catch {}
  }
  absIds.set(book.uid, id);
  return id;
}

/** Your server's place for this book (any copy): { id, time, updatedAt, finished, duration } or null. */
export async function serverPlace(book) {
  if (!connected()) return null;
  const id = await serverIdFor(book).catch(() => '');
  if (!id) return null;
  const mp = await call(`/api/me/progress/${id}`, { fresh: true }).catch(() => null);
  if (!mp || !(mp.currentTime >= 0)) return null;
  if (mp.duration) absLen.set(id, mp.duration);
  return { id, time: mp.currentTime || 0, updatedAt: mp.lastUpdate || 0, finished: !!mp.isFinished, duration: mp.duration || 0 };
}
const absLen = new Map(); // server item id -> its length (seconds)

/** Write this phone's place for a book played from another copy to its server copy. */
export async function mirrorPlace(book, currentTime, duration, isFinished = false) {
  if (!connected() || book?.uid?.startsWith('abs:')) return;
  const id = absIds.get(book?.uid);
  if (!id) return;
  // In the server copy's own time (lengths differ by a few seconds of intro); another
  // edition (much longer or shorter) is left alone.
  const len = absLen.get(id) || duration;
  if (!len || !duration || Math.abs(1 - duration / len) > 0.06) return;
  const t = currentTime * (len / duration);
  try {
    await call(`/api/me/progress/${id}`, { method: 'PATCH', body: { currentTime: t, duration: len, progress: Math.min(1, t / len), isFinished } });
  } catch (e) {
    failed(e);
  }
}
