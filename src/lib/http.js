// Small fetch wrapper: timeout, JSON/text helpers and a short-lived memory cache.
// On Android, Capacitor's native HTTP patches fetch(), so sources without CORS work too.

import { Capacitor, registerPlugin } from '@capacitor/core';
import { emptyBackoff, waitFor, noteAnswer, isRefusal } from './backoff.js';
import { keptAnswer, keepAnswer } from './answers.js';

const cache = new Map();
const TTL = 10 * 60 * 1000;

// ---- Web app (iPhone / iPad) --------------------------------------------------
// Browsers block services that don't allow cross-site requests (CORS). The web
// app sends those through a small relay (a Supabase Edge Function, see
// inkwell/relay/). The Android app talks to everything directly.
const WEB = !Capacitor.isNativePlatform();
// Hosts some networks block by DNS (MangaDex on several Indian mobile networks): on Android they're
// looked up through DNS over HTTPS in the app (DohClient.java), like a Private DNS just for them.
const DOH_HOSTS = /(^|\.)mangadex\.(org|network)$/i;
const NativeWeb = registerPlugin('InkwellWeb');
// Settings → Network → Secure DNS (Android): every search / page / API request looked up through DNS
// over HTTPS (Google, then Cloudflare). Downloads and audio streams keep the normal path.
const dohReady = () => !WEB && Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('InkwellWeb');
let secureDns = (() => {
  try {
    return !!JSON.parse(localStorage.getItem('inkwell:settings') || '{}').secureDns;
  } catch {
    return false;
  }
})();
if (secureDns && dohReady()) NativeWeb.dohAll({ on: true }).catch(() => {});
/** Turns Secure DNS on or off for the whole app (the setting itself is saved by Settings). */
export function setSecureDns(on) {
  secureDns = !!on;
  if (dohReady()) NativeWeb.dohAll({ on: secureDns }).catch(() => {});
}
export const secureDnsAvailable = () => dohReady();
const viaDoh = (url, method, body) =>
  dohReady() && /^https?:/i.test(url) && (body == null || typeof body === 'string') && (secureDns ? true : method === 'GET' && DOH_HOSTS.test(hostName(url)));
const RELAY_HOSTS = /^(api\.hardcover\.app|api\.audible\.[a-z.]+|(www\.)?getstoryshots\.com|itunes\.apple\.com)$/i;
// Goodreads is never sent through the relay: it refuses Cloudflare's addresses outright (15,000
// refused requests in one day on 21 Nov). The phone apps ask Goodreads themselves; the web app
// can't reach it at all (browsers block it), so it doesn't try — ratings come from Audible there.
const GOODREADS = /^www\.goodreads\.com$/i;
// The web app's relay for services a browser can't call directly (TorBox, Real-Debrid…):
// your own address if set, else the Supabase one, else the app's own (api.audiohubapp.com/relay).
const DEFAULT_RELAY =
  import.meta.env.VITE_RELAY_URL || (import.meta.env.VITE_SUPABASE_URL ? `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/relay` : WEB ? 'https://api.audiohubapp.com/relay' : '');

export function relayUrl() {
  try {
    const v = localStorage.getItem('inkwell:relayUrl');
    if (v === 'off') return '';
    return v || DEFAULT_RELAY;
  } catch {
    return DEFAULT_RELAY;
  }
}
export function setRelayUrl(v) {
  try {
    // Empty (or the built-in address) means "use the built-in relay".
    if (!v || v === DEFAULT_RELAY) localStorage.removeItem('inkwell:relayUrl');
    else localStorage.setItem('inkwell:relayUrl', v);
    localStorage.removeItem('inkwell:relayVer');
  } catch {}
}
export const defaultRelayUrl = () => DEFAULT_RELAY;
export const isWeb = WEB;

// The relay's code version, as it last answered (v8 takes the pre-check-free form).
export function relayVersion() {
  try {
    return Number(localStorage.getItem('inkwell:relayVer')) || 0;
  } catch {
    return 0;
  }
}
function rememberRelayVersion(v) {
  try {
    localStorage.setItem('inkwell:relayVer', String(Number(v) || 0));
  } catch {}
}

// Hosts the relay will forward to (keep in step with relay/index.ts). Anything
// else — e.g. your own Audiobookshelf server — must allow the web app directly.
const RELAY_ALLOWED = /^(api\.hardcover\.app|api\.audible\.[a-z.]+|(www\.)?getstoryshots\.com|itunes\.apple\.com|api\.torbox\.app|api\.real-debrid\.com|openlibrary\.org|www\.googleapis\.com|archive\.org|gutendex\.com|standardebooks\.org|librivox\.org|jsonkeeper\.com|([a-z0-9-]+\.)*knaben\.(org|eu|net|cc)|[a-z0-9.-]+\.workers\.dev)$/i;
function relayable(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && RELAY_ALLOWED.test(u.hostname);
  } catch {
    return false;
  }
}

const viaRelay = (url) => `${relayUrl()}?url=${encodeURIComponent(url)}`;
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
// Supabase checks its own Authorization header, so the service's headers travel
// JSON-encoded in x-relay-headers and the relay puts them back.
const relayHeaders = (headers) => ({
  ...(ANON ? { Authorization: `Bearer ${ANON}`, apikey: ANON } : {}),
  'x-relay-headers': JSON.stringify(Object.fromEntries(Object.entries(headers || {}).filter(([k]) => !/^content-type$/i.test(k)))),
  ...Object.fromEntries(Object.entries(headers || {}).filter(([k]) => /^content-type$/i.test(k))),
});
function needsRelay(url) {
  if (!WEB || !relayUrl()) return false;
  try {
    return RELAY_HOSTS.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

// Sites that turn away apps but not browsers (Goodreads refuses the phone's plain HTTP client):
// asked the way a phone browser would.
export const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7',
  'Accept-Language': 'en-US,en;q=0.9',
};

// Services that refused recently are left alone for a while (see backoff.js), kept on the device.
let backoff = emptyBackoff();
try {
  backoff = { ...emptyBackoff(), ...JSON.parse(localStorage.getItem('inkwell:backoff') || '{}') };
} catch {}
const saveBackoff = () => {
  try {
    localStorage.setItem('inkwell:backoff', JSON.stringify(backoff));
  } catch {}
};
const refused = (msg, status, url) => Object.assign(new Error(msg), { status, refused: true, url });
const hostName = (url) => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

async function request(url, opts = {}) {
  const host = hostName(url);
  if (WEB && GOODREADS.test(host)) throw refused("Goodreads can't be reached from the web app — use the phone app, or import your Goodreads export file (CSV)", 403, url);
  const askKey = opts.method && opts.method !== 'GET' ? `${url} ${String(opts.body || '').slice(0, 300)}` : url;
  // Something you asked for yourself (a podcast search, Top shows) is always tried: the pause is
  // for the background book lookups that share the host (iTunes).
  const wait = opts.urgent ? null : waitFor(backoff, url, askKey);
  if (wait) {
    const mins = Math.max(1, Math.round((wait.until - Date.now()) / 60e3));
    throw refused(wait.why === 'paused' ? `${host} keeps refusing — paused for ${mins < 90 ? `${mins} min` : `${Math.round(mins / 60)} h`}` : `${host} refused this a little while ago — not asked again yet`, 429, url);
  }
  const note = (status, retryAfter = 0) => noteAnswer(backoff, url, askKey, status, Date.now(), retryAfter) && saveBackoff();
  try {
    const res = await send(url, opts);
    note(res.status);
    return res;
  } catch (e) {
    if (e.status) note(e.status, e.retryAfter || 0);
    throw e;
  }
}

async function send(url, { timeout = 15000, headers, method = 'GET', body, feed = false, hops = 0 } = {}) {
  const ctrl = new AbortController();
  let timer;
  // Android's native HTTP ignores abort signals, so also race a timer:
  // a slow server then fails with a clear error instead of hanging forever.
  const timedOut = new Promise((_, reject) => {
    timer = setTimeout(() => {
      ctrl.abort();
      const e = new Error(`Timed out after ${Math.round(timeout / 1000)}s — pull down to try again`);
      e.timeout = true;
      reject(e);
    }, timeout);
  });
  try {
    const go = (u, h, m = method, b = body) => Promise.race([fetch(u, { method: m, headers: h, body: b, signal: ctrl.signal }), timedOut]);
    // Podcast feeds live on countless hosts: the relay fetches those read-only (?feed=1, XML only).
    const relayed = async () => {
      const u = viaRelay(url) + (feed ? '&feed=1' : '');
      const fromRelay = (r) => {
        const v = r.headers.get('x-relay-version');
        if (v) rememberRelayVersion(v);
        return !!v;
      };
      // Relay v8+: one POST with a text body and the public key in the address. Browsers
      // send that without a CORS pre-check, which Safari (every iPhone browser) is
      // fussiest about. The service's own method, headers and body travel inside it.
      if (relayVersion() >= 8 && (body == null || typeof body === 'string')) {
        try {
          const r = await go(`${u}&env=1${ANON ? `&apikey=${encodeURIComponent(ANON)}` : ''}`, { 'Content-Type': 'text/plain' }, 'POST', JSON.stringify({ method, headers: headers || {}, body: body ?? null }));
          if (fromRelay(r)) return r;
        } catch (e) {
          if (e.timeout) throw e;
        }
      }
      // A plain GET also skips the pre-check. Only trusted if the relay itself answered
      // (Supabase's gateway may refuse a request without the key).
      if (method === 'GET' && !Object.keys(headers || {}).length) {
        try {
          const r = await go(`${u}${ANON ? `&apikey=${encodeURIComponent(ANON)}` : ''}`, undefined);
          if (fromRelay(r)) return r;
        } catch (e) {
          if (e.timeout) throw e;
        }
      }
      const r = await go(u, relayHeaders(headers));
      fromRelay(r);
      return r;
    };
    let res;
    if (viaDoh(url, method, body)) {
      const r = await Promise.race([NativeWeb.dohRequest({ url, method, headers: headers || {}, body: body ?? null }), timedOut]);
      const type = r.type || (/^\s*[[{]/.test(r.text) ? 'application/json' : 'text/plain');
      // A Response can't carry a 1xx / 204-with-body status: keep the text, report the code.
      res = new Response(r.status === 204 || r.status === 304 ? null : r.text, { status: r.status >= 200 && r.status <= 599 ? r.status : 200, headers: { 'Content-Type': type } });
    } else if (needsRelay(url)) res = await relayed();
    else {
      try {
        res = await go(url, headers);
      } catch (e) {
        // In a browser a CORS block looks like a network error; on a phone, a site the
        // network blocks (e.g. StoryShots' on some Indian networks) fails the same way:
        // try the relay once.
        if (e.timeout || !relayUrl() || !(relayable(url) || (WEB && feed && /^https:/i.test(url)))) throw e;
        res = await relayed();
      }
    }
    // Android: a site behind Cloudflare that refuses the phone (403 / 429 / 503 / 52x error
    // pages — e.g. Knaben) often answers the relay fine, as it does for the web app. Try it once.
    if (!WEB && !res.ok && (res.status === 403 || res.status === 429 || res.status === 503 || res.status >= 520) && relayUrl() && relayable(url)) {
      try {
        const r = await relayed();
        if (r.ok) res = r;
      } catch (e) {
        if (e.timeout) throw e;
      }
    }
    // A server that moved the request elsewhere (301/302/303/307/308) and wasn't followed —
    // the phone's native HTTP doesn't follow some (e.g. to a new host): follow it here, a few times.
    if (res.status >= 301 && res.status <= 308 && res.status !== 304 && hops < 4) {
      let to = res.headers.get('Location') || '';
      if (!to) {
        try {
          to = /redirecting to\s+(https?:\/\/\S+)/i.exec(await res.clone().text())?.[1] || '';
        } catch {}
      }
      if (to) {
        to = new URL(to.replace(/[.,;)]+$/, ''), url).href;
        const again = res.status === 303 ? { method: 'GET', body: undefined } : { method, body };
        clearTimeout(timer);
        return request(to, { timeout, headers, feed, hops: hops + 1, ...again });
      }
    }
    if (!res.ok) {
      let detail = '';
      try {
        const text = await res.text();
        try {
          const j = JSON.parse(text);
          detail = j.message || j.detail || j.error_description || (typeof j.error === 'string' ? j.error : '') || (typeof j.result === 'string' ? j.result : '') || '';
        } catch {}
        // A web page instead of an API answer (e.g. Cloudflare's error page): use its title, not a scrap of HTML.
        if (!detail && /<(!doctype|html|head|script)/i.test(text)) detail = (/<title[^>]*>([^<]*)/i.exec(text)?.[1] || 'the site sent an error page').replace(/\s+/g, ' ').trim().slice(0, 90);
        if (!detail) detail = text.slice(0, 160).replace(/<[^>]*>?/g, ' ').replace(/\s+/g, ' ').trim();
      } catch {}
      const relayMissing = WEB && res.status === 404 && /\/functions\/v1\/relay/.test(res.url || '') && /function/i.test(detail);
      const err = new Error(relayMissing ? 'This service needs the web relay — see Settings → Web app' : `HTTP ${res.status}${detail ? ` — ${detail}` : ''}`);
      err.url = url.replace(/([?&](token|apikey|api_key)=)[^&]+/gi, '$1…');
      err.status = res.status;
      if (isRefusal(res.status)) err.refused = true;
      err.retryAfter = Number(res.headers.get('Retry-After')) || 0;
      throw err;
    }
    return res;
  } finally {
    clearTimeout(timer);
  }
}

// iTunes searches and lookups are kept 12 hours on the device (it refuses shared addresses fast).
const KEEP_LONG = /^https:\/\/itunes\.apple\.com\/(search|lookup)\?/i;
export async function getJson(url, opts = {}) {
  const key = opts.method && opts.method !== 'GET' ? null : 'j:' + url + JSON.stringify(opts.headers || {});
  if (key && !opts.fresh) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.t < TTL) return hit.v;
  }
  const long = key && KEEP_LONG.test(url);
  if (long && !opts.fresh) {
    const kept = await keptAnswer(key, 12 * 3600e3);
    if (kept !== undefined) return (cache.set(key, { t: Date.now(), v: kept }), kept);
  }
  const res = await request(url, opts);
  const v = await res.json();
  if (key) cache.set(key, { t: Date.now(), v });
  if (long && v) keepAnswer(key, v);
  return v;
}

export async function getText(url, opts = {}) {
  const key = 't:' + url;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < TTL) return hit.v;
  const res = await request(url, { timeout: 30000, ...opts });
  const v = await res.text();
  cache.set(key, { t: Date.now(), v });
  return v;
}

/**
 * Download a file's bytes (ebooks etc.). A plain fetch: on Android, Capacitor
 * routes GETs through its native proxy, which streams binary data directly
 * (the CapacitorHttp plugin would hand it over as one huge base64 string,
 * which froze the app on big ebooks).
 */
// Downloads in progress, for screens that show them ("2.1 MB of 5.0 MB · 45%") without
// starting the download themselves (Text → Get the ebook).
const byteSubs = new Set();
export const onDownloadProgress = (f) => (byteSubs.add(f), () => byteSubs.delete(f));
const tell = (p) => byteSubs.forEach((f) => f(p));

/**
 * A file's bytes. `onProgress(received, total)` follows the download when the answer can be read
 * as it arrives (total is 0 when the server doesn't say the size); `signal` cancels it.
 */
// blob: a Blob instead of one big array (big ebooks: the browser can keep it out of the app's memory).
export async function getBytes(url, { timeout = 180000, onProgress, signal, headers, blob = false } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  const stop = () => ctrl.abort();
  signal?.addEventListener('abort', stop);
  try {
    const res = await fetch(url, { signal: ctrl.signal, ...(headers ? { headers } : {}) });
    if (!res.ok) throw new Error(`Download failed (HTTP ${res.status})`);
    if ((!onProgress && !byteSubs.size) || !res.body?.getReader) return blob ? await res.blob() : new Uint8Array(await res.arrayBuffer());
    const total = Number(res.headers.get('content-length')) || 0;
    tell({ url, got: 0, total });
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      onProgress?.(got, total);
      tell({ url, got, total });
    }
    tell({ url, got, total, done: true });
    if (blob) return new Blob(chunks);
    const out = new Uint8Array(got);
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.length;
    }
    return out;
  } catch (e) {
    if (signal?.aborted) throw Object.assign(new Error('Download cancelled'), { cancelled: true });
    if (e.name === 'AbortError') throw new Error('The download took too long — try again');
    // Out of memory for one big array (a 500 MB file on a small phone).
    if (e instanceof RangeError) throw new Error('This file is too big to load on this phone');
    throw e;
  } finally {
    clearTimeout(t);
    signal?.removeEventListener('abort', stop);
  }
}

// Remove whitespace and invisible characters that phone keyboards like to insert
// (e.g. "http:// 192.168.1.2"), and add a scheme when one is missing.
export function cleanUrl(u, defaultScheme = 'https') {
  u = String(u || '').replace(/[\s\u200B-\u200D\uFEFF\u00A0]+/g, '');
  if (u && !/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u = `${defaultScheme}://${u}`;
  return u;
}

/** Any request, returning the response text (no caching). */
export async function requestText(url, opts = {}) {
  const res = await request(url, opts);
  return res.text();
}

/** Any request, returning { status, text, headers } (no caching). */
export async function requestFull(url, opts = {}) {
  const res = await request(url, opts);
  return { status: res.status, text: await res.text().catch(() => ''), headers: res.headers };
}

export function sendForm(url, method, params, headers = {}, { timeout } = {}) {
  return request(url, {
    method,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
    body: qs(params),
    ...(timeout ? { timeout } : {}),
  }).then((r) => (r.status === 204 ? null : r.json().catch(() => null)));
}

export function sendJson(url, method, data, headers = {}, { timeout } = {}) {
  return request(url, {
    method,
    ...(timeout ? { timeout } : {}),
    headers: { 'Content-Type': 'application/json', ...headers },
    body: data === undefined ? undefined : JSON.stringify(data),
  }).then((r) => (r.status === 204 ? null : r.json().catch(() => null)));
}

export function clearHttpCache() {
  cache.clear();
}

export const qs = (params) =>
  Object.entries(params)
    .flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]]))
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

/** Web app: is the relay deployed, and which version? */
export async function probeRelay() {
  const url = relayUrl();
  if (!url) return { ok: false, error: 'Relay is switched off' };
  // Open Library: generous with shared addresses (Apple rate-limits Cloudflare's).
  const target = 'https://openlibrary.org/search.json?q=habit&limit=1&fields=title';
  const key = ANON ? `&apikey=${encodeURIComponent(ANON)}` : '';
  const version = (res) => Number(res.headers.get('x-relay-version')) || 0;
  const tries = [
    ['text', () => fetch(`${viaRelay(target)}&env=1${key}`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ method: 'GET', headers: {}, body: null }) })],
    ['plain', () => fetch(viaRelay(target) + key)],
    ['key', () => fetch(viaRelay(target), { headers: relayHeaders({}) })],
  ];
  const seen = [];
  for (const [how, run] of tries) {
    let res;
    try {
      res = await run();
    } catch (e) {
      seen.push(`${how}: ${e.message}`);
      continue;
    }
    const v = version(res);
    // The relay answered (whatever the service behind it said): it works.
    if (v) {
      rememberRelayVersion(v);
      // Works — but Safari / iPhone need the pre-check-free form (v8).
      if (v < 8) return { ok: true, version: v, how, error: '', note: 'Works here. For Safari and iPhone, copy the new relay code (v9) below and deploy it again' };
      return { ok: true, version: v, how, error: '' };
    }
    seen.push(`${how}: HTTP ${res.status}${v ? '' : ' (from Supabase, not the relay)'}`);
    if (res.status === 503 || res.status === 540) return { ok: false, error: `Supabase answered ${res.status} — your project may be paused: open supabase.com and restore it` };
  }
  const host = url.replace(/^https?:\/\//, '');
  const all = seen.join(' · ');
  if (/HTTP 404/.test(all) && !/Load failed|Failed to fetch/i.test(all))
    return { ok: false, error: `Supabase says there's nothing at ${host}${url !== DEFAULT_RELAY && DEFAULT_RELAY ? ' — this browser uses its own relay address: tap "Use built-in address" below' : ' — deploy the relay (steps below)'}` };
  if (/HTTP 401/.test(all)) return { ok: false, error: 'Supabase refused the request (401): open the relay function in Supabase and turn off "Verify JWT", then Check again' };
  return { ok: false, error: `Can't reach the relay at ${host} (${all}). Copy the new relay code (v9) below and deploy it again; if it still fails, a content blocker, iCloud Private Relay or "Limit IP address tracking" may be blocking supabase.co` };
}
