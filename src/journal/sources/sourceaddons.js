// "Source" addons in the InkShelf declarative format: the manifest describes an
// HTTP request (with {TITLE}/{AUTHOR}/{QUERY} placeholders) and how to map the
// JSON response into results carrying a magnet link / info-hash. Inkwell hands
// the magnet to the user's TorBox or Real-Debrid account to stream it.
import { getJson, sendJson } from '../../lib/http.js';
import { addons, persisted } from '../../lib/store.js';
import { logError, redact } from '../lib/report.js';
import { words, matches, cleanAuthor, otherBook, searchTitle } from '../../lib/match.js';
import { infoHash, torboxCached } from './debrid.js';

export const isSourceManifest = (m) => !!(m && typeof m === 'object' && m.id && m.name && m.adapters?.source?.request?.url);

// No sources come with the app: every source is an addon you add (Settings → Addons),
// shown by its own name.
export const sourceLabel = (name) => name;

export const sourceAddons = () => addons.get().filter((a) => a.kind === 'source');

// ---- helpers ----------------------------------------------------------------
function fill(v, vars, encode) {
  if (typeof v === 'string')
    return v.replace(/\{(TITLE|AUTHOR|QUERY|NARRATOR|ISBN|LIMIT)\}/gi, (_, k) => {
      const val = vars[k.toUpperCase()] ?? '';
      return encode ? encodeURIComponent(val) : val;
    });
  if (Array.isArray(v)) return v.map((x) => fill(x, vars, encode));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, vars, encode)]));
  return v;
}

const at = (obj, path) =>
  !path ? obj : String(path).split('.').reduce((o, k) => (o == null ? undefined : Array.isArray(o) && /^\d+$/.test(k) ? o[+k] : o[k]), obj);

// Share of the wanted title's words found in a result title, 0..1 — release
// names carry lots of extra words (author, format, uploader), so containment
// works better than symmetric similarity here.
function similarity(wanted, title) {
  const A = new Set(words(wanted)), B = new Set(words(title));
  if (!A.size || !B.size) return 0;
  let n = 0;
  A.forEach((w) => B.has(w) && n++);
  return n / A.size;
}

export function fmtSize(bytes) {
  const n = Number(bytes);
  if (!n) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i >= 2 ? 1 : 0)} ${u[i]}`;
}

// Per-addon rate limiting + short result cache.
const calls = new Map();
const cache = new Map();
// Results survive restarts for a few hours, so reopening a book shows its sources at once.
const saved = persisted('sourceCache', {}); // key -> { t, v }
const SAVED_TTL = 6 * 3600e3;
function remembered(key) {
  const hit = cache.get(key) || saved.get()[key];
  return hit && Date.now() - hit.t < (cache.has(key) ? 10 * 60e3 : SAVED_TTL) ? hit.v : null;
}
// When a site doesn't answer: what it found for the same search before (up to 30 days old).
function fallback(addon, attempts) {
  for (const p of attempts) {
    const { title = '', author = '', query = '' } = p;
    const vars = { TITLE: title || query, AUTHOR: author, QUERY: query || [title, author].filter(Boolean).join(' '), LIMIT: '20' };
    const hit = saved.get()[addon.manifest.id + '|' + JSON.stringify(vars)];
    if (hit && Date.now() - hit.t < 30 * 86400e3 && hit.v?.length) return Object.assign([...hit.v], { older: hit.t });
  }
  return null;
}
function remember(key, v) {
  const e = { t: Date.now(), v };
  cache.set(key, e);
  saved.set((c) => {
    const next = { ...c, [key]: e };
    const keys = Object.keys(next);
    if (keys.length > 80) keys.sort((a, b) => next[a].t - next[b].t).slice(0, keys.length - 80).forEach((k) => delete next[k]);
    return next;
  });
}
// Respect an addon's requests-per-minute by waiting for a free slot instead of
// failing the search.
async function takeSlot(addon) {
  const rpm = addon.manifest.rateLimit?.requestsPerMinute;
  if (!rpm) return;
  for (let tries = 0; tries < 30; tries++) {
    const now = Date.now();
    const recent = (calls.get(addon.manifest.id) || []).filter((t) => now - t < 60e3);
    if (recent.length < rpm) {
      recent.push(now);
      calls.set(addon.manifest.id, recent);
      return;
    }
    calls.set(addon.manifest.id, recent);
    await new Promise((r) => setTimeout(r, Math.min(5000, 60e3 - (now - recent[0]) + 50)));
  }
  throw new Error(`${addon.manifest.name}: too many searches right now — try again in a minute`);
}

function cachedFlag(v) {
  if (v === true) return { any: true };
  if (!v || typeof v !== 'object') return { any: false };
  const flat = JSON.stringify(v).toLowerCase();
  return {
    torbox: /torbox|"tb"/.test(flat) && /true|cached|instant/.test(flat) ? !!(v.torbox ?? v.tb ?? v.TorBox ?? true) : false,
    realdebrid: /real|"rd"/.test(flat) && /true|cached|instant/.test(flat) ? !!(v.realdebrid ?? v.rd ?? v.RealDebrid ?? v['real-debrid'] ?? true) : false,
    any: /true|cached|instant/.test(flat),
  };
}

// ---- search ------------------------------------------------------------------
async function run(addon, params, onSlow) {
  // Try the precise search first; if it finds nothing, widen it (title only, then
  // the plain query). A dropped connection or a slow site (often a free server
  // waking up, or a busy search for a popular title) gets one more, longer go.
  const { title = '', author = '', query = '' } = params;
  const attempts = [params];
  if (author) attempts.push({ title, query, fullTitle: params.fullTitle });
  // A short title is also searched with the author in the words — at the same time, not after
  // (unless the addon limits requests per minute: then only if the first finds nothing that fits).
  const both = title && author && shortTitle(title) ? `${searchTitle(title)} ${author}` : '';
  const ask = () => runOnce(addon, { title: both, query: both }, 0).catch(() => []);
  const early = both && !addon.manifest.rateLimit?.requestsPerMinute ? ask() : null;
  let lastErr = null;
  for (const p of attempts) {
    for (let retry = 0; retry < 2; retry++) {
      try {
        const r = await runOnce(addon, p, retry);
        // Every result has to be this book, the precise search's too: many addons search the title
        // alone and ignore the author ("The Secret" → Hellboy, Asterix…).
        if (r.length) {
          if (!(title && author)) return r;
          const checked = Object.assign(sameBook(r, title, author), { partial: r.partial });
          if (checked.some((x) => !x.loose) || !both) return checked;
          // A short title with nothing that fits: the search with the author in the words.
          const more = sameBook(await (early || ask()), title, author);
          const seen = new Set(checked.map((x) => x.hash || x.title));
          return Object.assign([...more.filter((x) => !x.loose), ...checked, ...more.filter((x) => x.loose && !seen.has(x.hash || x.title))], { partial: r.partial });
        }
        break;
      } catch (e) {
        lastErr = e;
        if (e.final || /too many searches/.test(e.message)) throw e;
        // Twice too slow: say so rather than make you wait through a wider search too.
        if (retry) {
          if (e.timeout) throw e;
          break;
        }
        if (e.timeout) onSlow?.();
        await new Promise((res) => setTimeout(res, 800));
      }
    }
  }
  if (lastErr) {
    const old = fallback(addon, attempts);
    if (old) return title && author ? Object.assign(sameBook(old, title, author), { older: old.older }) : old;
    throw lastErr;
  }
  return [];
}

// The same search already on its way (the book page refreshing, a second list) shares
// that request instead of sending another to a slow site.
const inflight = new Map();
function runOnce(addon, p, retry = 0) {
  // Comics are searched by their whole title: after the colon is the story ("Batman: Under the
  // Red Hood" — "Batman" alone finds every Batman comic), unlike an audiobook's subtitle.
  if (addon.manifest.contentType === 'comic' && p.fullTitle) p = { ...p, title: p.fullTitle };
  const { title = '', author = '', query = '' } = p;
  const vars = { TITLE: title || query, AUTHOR: author, QUERY: query || [title, author].filter(Boolean).join(' '), LIMIT: '20' };
  const key = addon.manifest.id + '|' + JSON.stringify(vars);
  const hit = remembered(key);
  if (hit) return Promise.resolve(hit);
  if (!inflight.has(key)) inflight.set(key, searchOnce(addon, vars, key, p, retry).finally(() => inflight.delete(key)));
  return inflight.get(key);
}

/** The headers an addon asks your details in (manifest.userConfig.fields), from what you entered. */
export function userHeaders(addon) {
  const out = {};
  for (const f of addon?.manifest?.userConfig?.fields || []) {
    const v = String(addon?.config?.[f.key] ?? '').trim();
    if (f.header && v) out[f.header] = encodeURIComponent(v);
  }
  return out;
}

const slowSources = new Map(); // addon id -> { fails, at }: sources that keep timing out
async function searchOnce(addon, vars, key, { title = '', author = '', query = '' }, retry) {
  const src = addon.manifest.adapters.source;
  await takeSlot(addon);

  const req = src.request || {};
  const method = (req.method || 'GET').toUpperCase();
  const url = fill(req.url, vars, true);
  // Your own details for this addon (an addon on your own server that asks for a sign-in), kept on
  // this device and sent with each search in the headers the addon asks for.
  const headers = { ...(req.headers || {}), ...userHeaders(addon) };
  // Torrent search sites can take a while; the second go waits longer. A source that timed out
  // twice in the last half hour (down, or very slow) gets only 10 s — the others aren't held up.
  const id = addon.manifest.id;
  const slow = slowSources.get(id);
  const stalled = slow && slow.fails >= 2 && Date.now() - slow.at < 30 * 60e3;
  const timeout = stalled ? 10000 : Math.max(req.timeout || 0, retry ? 60000 : 30000);
  let data;
  try {
    data =
      method === 'GET'
        ? await getJson(url, { headers, timeout, fresh: true })
        : await sendJson(url, method, fill(req.body || {}, vars, false), headers, { timeout });
    slowSources.delete(id);
  } catch (e) {
    // AudiobookBay down for the worker (its name stopped leading to its server, 2 Dec): the phone
    // searches it itself at the server's own address (Android), answering in this source's shape.
    data = await abbFromPhone(addon, url, src.response || {}, e).catch(() => null);
    if (!data) {
      if (/timed out|timeout|took too long/i.test(e?.message || '')) slowSources.set(id, { fails: (slow && Date.now() - slow.at < 30 * 60e3 ? slow.fails : 0) + 1, at: Date.now() });
      if (stalled) throw Object.assign(new Error(`${addon.manifest.name} isn't answering — skipped for now`), { final: true });
      throw e;
    }
  }

  const res = src.response || {};
  const list = at(data, res.resultsPath);
  // Say why nothing shows instead of failing silently (these aren't retried).
  const why = (msg) => Object.assign(new Error(msg), { final: true });
  const hasData = data && typeof data === 'object' && Object.keys(data).length > 0;
  if ((list === undefined && hasData) || (list != null && !Array.isArray(list)))
    throw why(`unexpected reply — no result list at "${res.resultsPath || '(top level)'}" (keys: ${Object.keys(data || {}).slice(0, 6).join(', ')})`);
  // Nothing found and the addon says why (e.g. "the site's bot check stopped the server"):
  // shown under the results instead of an empty silence.
  const said = data && typeof data.errors === 'object' ? Object.values(data.errors).filter(Boolean) : [];
  if (Array.isArray(list) && !list.length && said.length) throw why(said.join(' · '));
  const map = res.mapping || {};
  const get = (row, field) => (map[field] ? at(row, map[field]) : row[field]);
  const threshold = addon.manifest.matching?.threshold ?? 0;
  const wanted = title || query;

  const all = (Array.isArray(list) ? list : [])
    .map((row, i) => {
      const r = {
        key: `${addon.manifest.id}:${i}:${get(row, 'infoHash') || get(row, 'title')}`,
        addon: addon.manifest.name,
        // An ebook source's results are ebooks, whatever their names say (Read, not Play).
        contentType: addon.manifest.contentType || '',
        // The title as the provider has it, when the addon gives it apart from its display title.
        title: String(get(row, 'original_title') || get(row, 'title') || 'Untitled'),
        author: get(row, 'author') || '',
        narrator: get(row, 'narrator') || '',
        magnet: get(row, 'magnetUrl') || get(row, 'magnet') || '',
        hash: '',
        size: Number(get(row, 'sizeBytes')) || 0,
        // Not given by the source (AudiobookBay's own pages don't show it): unknown, not 0.
        seeders: get(row, 'seeders') == null || get(row, 'seeders') === '' ? null : Number(get(row, 'seeders')) || 0,
        format: get(row, 'format') || '',
        language: get(row, 'language') || '',
        date: get(row, 'date') || '',
        cache: cachedFlag(get(row, 'debridCache')),
        link: get(row, 'downloadUrl') || get(row, 'url') || get(row, 'link') || get(row, 'pageUrl') || '',
      };
      r.hash = infoHash(r.magnet, get(row, 'infoHash'));
      // One addon can search several sites (e.g. a comics server: GetComics, …): the site's own name.
      const provider = get(row, 'provider_name');
      if (provider) r.provider = String(provider).trim().slice(0, 40);
      // A release page with download options the addon's server can list (shown inside the app);
      // the page itself (r.link) stays the "Release page", never treated as the file.
      // Comics and other reading sources: a cover, what access it needs, where to read it, its issues.
      const web = (v) => {
        try {
          const u = new URL(String(v), url);
          return /^https?:$/.test(u.protocol) ? u.href : '';
        } catch {
          return '';
        }
      };
      const cover = get(row, 'cover');
      if (cover && web(cover)) r.cover = web(cover);
      const access = get(row, 'access_type');
      if (access) r.access = String(access).toLowerCase().slice(0, 30);
      const reading = get(row, 'reading_url');
      if (reading && web(reading)) r.readingUrl = web(reading);
      const issues = get(row, 'issues_url');
      if (issues && web(issues)) r.issuesUrl = web(issues);
      if (Number(get(row, 'issue_count')) > 0) r.issueCount = Number(get(row, 'issue_count'));
      if (get(row, 'reader')) r.reader = String(get(row, 'reader')).slice(0, 20);
      // A comic's publisher and blurb, shown on its result.
      if (get(row, 'publisher')) r.publisher = String(get(row, 'publisher')).slice(0, 40);
      if (get(row, 'description') && r.contentType === 'comic') r.blurb = String(get(row, 'description')).replace(/\s+/g, ' ').trim().slice(0, 300);
      // Manga right to left, webtoons top to bottom: the comic reader starts that way.
      const dir = String(get(row, 'reading_direction') || '').toLowerCase();
      if (/^(rtl|ltr|vertical)$/.test(dir)) r.direction = dir;
      // The series' year ("Batman (2016)" vs "Batman (2025)": the same name otherwise).
      const year = /\b(1[89]|20)\d{2}\b/.exec(String(get(row, 'publication_date') || ''));
      if (year && r.cover) r.year = year[0];
      const options = get(row, 'download_links_url');
      if (options && get(row, 'download_available') !== false) {
        try {
          const u = new URL(String(options), url);
          if (/^https?:$/.test(u.protocol)) r.downloadsUrl = u.href;
        } catch {}
      }
      r.score = wanted ? similarity(wanted, r.title) : 1;
      return r;
    })
    .filter((r) => r.magnet || r.hash || /^https?:/i.test(r.link));
  if (list?.length && !all.length) throw why(`found ${list.length} result${list.length === 1 ? '' : 's'} but none had a magnet, info-hash or link — check the addon's mapping`);
  // Keep close matches; if the addon's threshold would hide everything, show the best few anyway.
  const close = all.filter((r) => r.score >= Math.min(threshold, 0.9));
  let results = close.length ? close : all.filter((r) => r.score >= 0.34).slice(0, 8);
  // From a book page (title and author known), keep only results for that book.
  if (title && author) results = sameBook(results, title, author);

  // A source that says 0 seeders for every result doesn't know them (AudiobookBay's pages
  // don't show seeders): unknown, not dead — else they all sit behind "no seeders".
  if (results.length && results.every((r) => r.seeders === 0 || r.seeders == null)) for (const r of results) r.seeders = null;
  results.sort((a, b) => Number(b.cache.any) - Number(a.cache.any) || Number(b.seeders !== 0) - Number(a.seeders !== 0) || b.score - a.score || (b.seeders || 0) - (a.seeders || 0));
  // For "Report a problem": what was asked and how many came back / were kept.
  noteSearch(addon, url, {
    reply: data == null ? 'empty reply' : Array.isArray(list) ? `${list.length} results` : 'no result list',
    usable: all.length,
    kept: results.filter((r) => !r.loose).length,
    loose: results.filter((r) => r.loose).length,
  });
  // Only remember searches that found something, so a temporary empty answer isn't sticky.
  // (Not when part of the addon failed: "Try again" should really ask again.)
  if (results.length && !said.length) remember(key, results);
  // Some found, but part of the addon failed (one of the sites it searches answered, another didn't):
  // the results show, and why the rest is missing is said under them.
  if (results.length && said.length) results.partial = said.join(' · ');
  return results;
}

// The last few searches per source, for Settings → Report a problem.
const searchLog = [];
function noteSearch(addon, url, info) {
  searchLog.push({ t: Date.now(), name: addon.manifest.name, url: redact(url), ...info });
  if (searchLog.length > 12) searchLog.shift();
}
export const recentSearches = () => searchLog.slice();

// The book's author(s) as first and last names: "Vivek H. Murthy, Jane Doe" ->
// { last: [murthy, doe], first: [vivek, jane] } (initials and "Dr" / "PhD" left out).
const NOT_NAMES = new Set(['phd', 'md', 'mrs', 'jr', 'sr', 'prof', 'dr']);
function names(author) {
  const last = [];
  const first = [];
  for (const a of String(author).split(/,|&|\band\b|;/)) {
    const w = words(cleanAuthor(a)).filter((x) => x.length >= 3 && !NOT_NAMES.has(x));
    if (!w.length) continue;
    last.push(w[w.length - 1]);
    if (w.length > 1) first.push(w[0]);
  }
  return { last, first };
}

// Release details that say nothing about which book it is.
const NOISE = /^(\d+|\d+kbps|kbps|mp3|m4b|m4a|aac|flac|opus|epub|pdf|mobi|azw3|audiobook|audio|book|ebook|unabridged|abridged|retail|vbr|cbr|read|narrated|english|eng|web|dl|rip|cd|part|pt|vol|volume|edition|complete|series|full|cast)$/;

/**
 * How surely a result is this book (from a book page, where title and author are known):
 * - title + the author's last name: yes
 * - title + only the first name: yes if the rest of the name is just release details
 *   ("Together (Vivek) MP3"), not other words ("Together Again – Vivek's Show")
 * - a long title (3+ words) with every word present: yes, even without the author
 * Anything else is marked loose: hidden behind "Show loose matches", never lost.
 */
// One or two words that say which book ("The Secret", "Hero"): too common to search alone.
const shortTitle = (title) => words(searchTitle(title)).filter((w) => !NOISE.test(w)).length <= 2;

const NO_AUTHOR = /^(|anonymous|anon\.?|unknown|unknown author|various|various authors|traditional|folklore|folk tale|n\/a)$/i;

export function sameBook(list, title, author) {
  // A title that carries its author ("Hero by Rhonda Byrne", from a file name): the title alone.
  const { last: sur } = names(author);
  const by = /^(.+?)\s+by\s+(.+)$/i.exec(String(title));
  const t = searchTitle(by && sur.some((n) => words(by[2]).includes(n)) ? by[1] : title);
  const tw = new Set(words(t));
  const { last, first } = names(author);
  const long = tw.size >= 3;
  return list.map((r) => {
    const text = `${r.title} ${r.author || ''} ${r.narrator || ''}`;
    // Clearly another book (of the same author or series): never this one, however it matches.
    if (otherBook(r.title, t, author)) return { ...r, loose: true };
    let ok = false;
    if (matches(t, text)) {
      const hay = new Set(words(text));
      // No real author ("Anonymous", folk tales, old epics): copies go by their translator or reader
      // (owner, 2 Jan: The Arabian Nights' audiobooks were all "loose"), so the title is enough.
      if (NO_AUTHOR.test(String(author || '').trim())) ok = true;
      // The surname, or near it ("Dawkin" in a file name for "Dawkins").
      else if (last.some((n) => hay.has(n) || (n.length >= 4 && [...hay].some((h) => h.startsWith(n) && h.length - n.length <= 2)))) ok = true;
      else if (long && r.score >= 0.6) ok = true;
      else if (first.some((n) => hay.has(n))) {
        const rest = words(r.title).filter((w) => !tw.has(w) && !first.includes(w) && !NOISE.test(w));
        ok = rest.length <= 1;
      }
    }
    return ok ? r : { ...r, loose: true };
  });
}

/**
 * Search the installed source addons (all, or just those named in `only`).
 * `onResult(addonName, results, error, slow)` per addon; `slow` means it's still trying.
 */
export function searchSources(params, onResult, only = null) {
  return Promise.all(
    sourceAddons()
      .filter((a) => !only || only.includes(a.manifest.name))
      .map((a) =>
        run(a, params, () => onResult(a.manifest.name, [], null, true))
          .then((r) => {
            // Show results straight away; which ones TorBox can stream instantly is filled in after.
            // Didn't answer, but found this book before: show that, and say so.
            if (r.older) return onResult(a.manifest.name, r, Object.assign(new Error('older'), { older: r.older }));
            const part = r.partial ? Object.assign(new Error(r.partial), { partial: true }) : null;
            onResult(a.manifest.name, r, part);
            return markInstant(r).then((marked) => marked && onResult(a.manifest.name, marked, part));
          })
          .catch((e) => {
            logError(`source ${a.manifest.name}`, `${e.status ? `HTTP ${e.status} ` : ''}${e.message}`);
            onResult(a.manifest.name, [], e);
          })
      )
  );
}

/** The results again with TorBox's instant (cached) ones marked and moved up, or null if none. */
async function markInstant(results) {
  const instant = await Promise.race([torboxCached(results.map((r) => r.hash)), new Promise((r) => setTimeout(() => r(new Set()), 8000))]);
  if (!instant.size) return null;
  const out = results.map((r) => (instant.has(r.hash) ? { ...r, cache: { ...r.cache, torbox: true, any: true } } : r));
  return out.sort((a, b) => Number(b.cache.any) - Number(a.cache.any) || Number(b.seeders !== 0) - Number(a.seeders !== 0) || b.score - a.score || (b.seeders || 0) - (a.seeders || 0));
}

/**
 * An AudiobookBay source that failed (its worker couldn't reach the site): the same search from the
 * phone (sources/abbdirect.js), put into the shape this source's manifest reads (its results path
 * and field names). null when it isn't AudiobookBay, not Android, or the phone can't reach it either.
 */
async function abbFromPhone(addon, url, res, err) {
  // Which addons the phone stands in for comes from the config (the store build names no site).
  const { canSearchDirect, abbSearchDirect, helpsAddon } = await import('../../sources/abbdirect.js');
  if (!canSearchDirect() || !(await helpsAddon(addon, url))) return null;
  let q = '';
  try {
    q = new URL(url).searchParams.get('q') || '';
  } catch {}
  if (!q) return null;
  const { logError } = await import('../lib/report.js');
  try {
    const { results } = await abbSearchDirect(q);
    logError(`source ${addon.manifest.name}`, `the worker failed (${err?.status ? `HTTP ${err.status} ` : ''}${String(err?.message || err).slice(0, 80)}); searched from the phone: ${results.length} results`);
    const map = res.mapping || {};
    const items = results.map((r) => {
      const o = {};
      for (const [field, key] of Object.entries(map)) if (typeof key === 'string' && r[field] !== undefined) o[key] = r[field];
      return Object.keys(map).length ? o : r;
    });
    const path = String(res.resultsPath || '').split('.').filter(Boolean);
    if (!path.length) return items;
    const out = {};
    path.reduce((node, k, i) => (node[k] = i === path.length - 1 ? items : {}), out);
    return out;
  } catch (e) {
    logError(`source ${addon.manifest.name}`, e.message);
    return null;
  }
}
