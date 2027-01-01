// "On screen" (owner, 31 Dec): films and series based on a book, played inside the app.
// Which adaptations: Wikidata ("based on" + IMDb ID; names in English or its shared "mul" label). Their poster, length and cast: Cinemeta.
// The streams: your own movie add-on (the one you use in Dipash, added in Settings → Add-ons) —
// nothing built in. A torrent it offers plays through your TorBox / Real-Debrid. The video plays in
// the Android app's own screen (InkwellVideo / VideoActivity, Media3). Not in the store edition.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { getJson } from '../../lib/http.js';
import { addons, settings, persisted } from '../../lib/store.js';
import { STORE } from '../../lib/edition.js';
import { mainTitle, surname } from '../../lib/match.js';

const Video = registerPlugin('InkwellVideo');
const native = () => Capacitor.getPlatform() === 'android';
/** Films can be played here (the Android app, full edition). */
export const canWatch = () => !STORE && native();

// ---- which films / series -----------------------------------------------------------------------
const memo = persisted('onScreen', {}, { delay: 1000 }); // key -> { at, list }
const DAY = 864e5;
const SERIES = new Set(['Q5398426', 'Q1259759', 'Q526877', 'Q117467246', 'Q63952888']); // TV series, miniseries, web series…
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

/** Step 1: the book (label in English or "mul", by an author with this surname) and the series it's part of.
 *  Two small queries: one joined query makes Wikidata scan every name and time out. */
export function adaptationQuery(title, sur) {
  return `SELECT DISTINCT ?book ?ser WHERE {
  { ?book rdfs:label "${esc(title)}"@en } UNION { ?book rdfs:label "${esc(title)}"@mul }
  ?book wdt:P50 ?a. ?a rdfs:label ?an.
  FILTER((LANG(?an) = "en" || LANG(?an) = "mul") && CONTAINS(LCASE(?an), "${esc(sur.toLowerCase())}"))
  OPTIONAL { ?book wdt:P179 ?ser }
} LIMIT 20`;
}

/** Step 2: films / series based on those books ("b") or their series ("s"), with an IMDb ID; no games, no adult films. */
export function filmsQuery(books, series) {
  const q = (u) => 'wd:' + String(u).split('/').pop().replace(/[^A-Z0-9]/gi, '');
  const vals = [...books.map((b) => `(${q(b)} "b")`), ...series.map((x) => `(${q(x)} "s")`)].join(' ');
  return `SELECT ?imdb (MIN(?via) AS ?how) (SAMPLE(?l) AS ?label) (MIN(?y) AS ?year) (GROUP_CONCAT(DISTINCT STR(?i)) AS ?inst) WHERE {
  VALUES (?src ?via) { ${vals} }
  ?film wdt:P144 ?src; wdt:P345 ?imdb. FILTER(STRSTARTS(?imdb, "tt"))
  FILTER NOT EXISTS { ?film wdt:P31/wdt:P279* wd:Q7889 }
  FILTER NOT EXISTS { ?film wdt:P136/wdt:P279* wd:Q185529 }
  OPTIONAL { ?film rdfs:label ?l FILTER(LANG(?l) = "en" || LANG(?l) = "mul") }
  OPTIONAL { ?film wdt:P577 ?d } BIND(YEAR(?d) AS ?y)
  OPTIONAL { ?film wdt:P31 ?i }
} GROUP BY ?imdb LIMIT 80`;
}

/** Wikidata's answer → [{ imdb, title, year, type: 'movie' | 'series' }], one per IMDb ID, oldest year. */
export function parseAdaptations(json) {
  const by = new Map();
  for (const b of json?.results?.bindings || []) {
    const imdb = b.imdb?.value;
    if (!/^tt\d+$/.test(imdb || '')) continue;
    const x = by.get(imdb) || { imdb, title: b.label?.value || '', year: 0, type: 'movie', viaSeries: b.how?.value === 's' };
    const y = Number(b.year?.value) || 0;
    if (y && (!x.year || y < x.year)) x.year = y;
    if (!x.title && b.label?.value) x.title = b.label.value;
    if (String(b.inst?.value || '').split(' ').some((u) => SERIES.has(u.split('/').pop()))) x.type = 'series';
    by.set(imdb, x);
  }
  const all = [...by.values()];
  // From the book's series (Game of Thrones ← A Song of Ice and Fire): TV series only, unless the book itself has none
  // (fan films of the Harry Potter series stay out of Philosopher's Stone).
  const direct = all.filter((f) => !f.viaSeries);
  return (direct.length ? [...direct, ...all.filter((f) => f.viaSeries && f.type === 'series')] : all).sort((a, b) => (b.year || 0) - (a.year || 0));
}

/** Films and series based on this book (newest first); [] when none are known. Kept for 30 days. */
export async function adaptations(book) {
  const title = mainTitle(book?.title || '');
  const sur = surname(book?.author || '');
  if (!title || !sur) return [];
  const key = `v2|${title.toLowerCase()}|${sur.toLowerCase()}`;
  const kept = memo.get()[key];
  // Found: kept 30 days. None found: asked again after 3 days (Wikidata gets new links).
  if (kept && Date.now() - kept.at < (kept.list.length ? 30 : 3) * DAY) return kept.list;
  const ask = (query) => {
    const url = 'https://query.wikidata.org/sparql?' + new URLSearchParams({ format: 'json', query });
    return getJson(url, { timeout: 20000 }).catch(() => getJson(url, { timeout: 20000, fresh: true }));
  };
  const found = (await ask(adaptationQuery(title, sur)))?.results?.bindings || [];
  const books = [...new Set(found.map((b) => b.book?.value).filter(Boolean))].slice(0, 10);
  const series = [...new Set(found.map((b) => b.ser?.value).filter(Boolean))].slice(0, 5);
  let list = books.length ? parseAdaptations(await ask(filmsQuery(books, series))).slice(0, 20) : [];
  // Wikidata missed it (owner, 31 Dec: "hit and miss"): Cinemeta films / series with exactly the book's name.
  if (!list.length) list = await sameName(title, sur);
  memo.set((m) => {
    const next = { ...m, [key]: { at: Date.now(), list } };
    const keys = Object.keys(next);
    if (keys.length > 300) for (const k of keys.slice(0, keys.length - 300)) delete next[k];
    return next;
  });
  return list;
}

// Kept for the session (owner, 1 Jan: film pages slow): a film seen in a row or opened once opens at once.
const cineMemo = new Map();
const cine = (type, imdb) => {
  const k = `${type}/${imdb}`;
  if (!cineMemo.has(k))
    cineMemo.set(
      k,
      getJson(`https://v3-cinemeta.strem.io/meta/${k}.json`, { timeout: 15000 }).then(
        (j) => j?.meta || null,
        () => (cineMemo.delete(k), null),
      ),
    );
  return cineMemo.get(k);
};

/** "The Shining" ~ "Shining", "A Game of Thrones" ~ "Game of Thrones", "Shōgun" ~ "Shogun". */
export const sameTitle = (a, b) => {
  const n = (t) =>
    String(t || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9 ]+/g, ' ')
      .replace(/^\s*(the|a|an)\s+/, '')
      .replace(/\s+/g, ' ')
      .trim();
  return !!n(a) && n(a) === n(b);
};
/** Only when Cinemeta names the author too (writer or description): "Sapiens" the film isn't Harari's book. */
async function sameName(title, sur) {
  const q = encodeURIComponent(title);
  const found = await Promise.all(
    ['movie', 'series'].map((type) =>
      getJson(`https://v3-cinemeta.strem.io/catalog/${type}/top/search=${q}.json`, { timeout: 15000 }).then(
        (j) => (j?.metas || []).slice(0, 5).filter((m) => /^tt\d+$/.test(m.id || '') && sameTitle(m.name, title)).map((m) => ({ imdb: m.id, title: m.name, year: Number(String(m.releaseInfo || '').slice(0, 4)) || 0, type })),
        () => [],
      ),
    ),
  );
  const byAuthor = await Promise.all(
    found.flat().slice(0, 6).map((f) =>
      cine(f.type, f.imdb).then((m) => (m && `${(m.writer || []).join(' ')} ${m.description || ''}`.toLowerCase().includes(sur.toLowerCase()) ? f : null)),
    ),
  );
  return byAuthor.filter(Boolean);
}

/** Poster, length, cast and episodes from Cinemeta (what Dipash uses). found: false when Cinemeta has no film or
 *  series by that ID (a game, a stage play…): not shown. type: Cinemeta's, when Wikidata called it otherwise. */
export async function filmMeta(film) {
  const other = film.type === 'series' ? 'movie' : 'series';
  let m = await cine(film.type, film.imdb);
  let type = film.type;
  if (!m?.name) (m = await cine(other, film.imdb)), (type = other);
  const found = !!m?.name;
  m = m || {};
  return {
    found,
    type: found ? type : film.type,
    poster: m.poster || `https://images.metahub.space/poster/medium/${film.imdb}/img`,
    background: m.background || `https://images.metahub.space/background/medium/${film.imdb}/img`,
    name: m.name || film.title,
    runtime: m.runtime || '',
    cast: (m.cast || []).slice(0, 1).join(''),
    castList: (m.cast || []).slice(0, 4),
    director: (m.director || []).slice(0, 2).join(', '),
    rating: m.imdbRating || '',
    genres: (m.genres || m.genre || []).slice(0, 3),
    about: m.description || '',
    trailer: (m.trailerStreams || [])[0]?.ytId || (m.trailers || []).find((t) => /trailer/i.test(t.type || 'Trailer'))?.source || '',
    year: film.year || Number(String(m.releaseInfo || m.year || '').slice(0, 4)) || 0,
    videos: (m.videos || [])
      .filter((v) => v.season > 0 && v.episode > 0)
      .sort((a, b) => a.season - b.season || a.episode - b.episode)
      .map((v) => ({
        id: v.id,
        season: v.season,
        episode: v.episode,
        name: v.name || v.title || `Episode ${v.episode}`,
        thumb: v.thumbnail || '',
        about: String(v.overview || v.description || '').slice(0, 160),
      })),
  };
}

/**
 * Which book a film is based on and where that book sits in its series (owner, 31 Dec: "Dune: Part Two
 * covers book 1"): { book, series, n } from Wikidata, kept 30 days (none: 7). Wikidata can't say which
 * half of a book a film covers, so only the book and its number.
 */
const sources = persisted('filmSources', {});
export async function filmSource(imdb) {
  const kept = sources.get()[imdb];
  if (kept && Date.now() - kept.at < (kept.book ? 30 : 7) * DAY) return kept.book ? kept : null;
  const id = String(imdb).replace(/[^a-z0-9]/gi, '');
  const query = `SELECT ?bl ?sl ?n WHERE { ?film wdt:P345 "${id}"; wdt:P144 ?b.
  ?b rdfs:label ?bl FILTER(LANG(?bl) = "en" || LANG(?bl) = "mul")
  OPTIONAL { ?b p:P179 ?st. ?st ps:P179 ?s. OPTIONAL { ?st pq:P1545 ?n } ?s rdfs:label ?sl FILTER(LANG(?sl) = "en" || LANG(?sl) = "mul") } } LIMIT 6`;
  const j = await getJson('https://query.wikidata.org/sparql?' + new URLSearchParams({ format: 'json', query }), { timeout: 15000 }).catch(() => null);
  if (!j) return null; // not reached: ask again next time
  const rows = j.results?.bindings || [];
  const r = rows.find((x) => x.n) || rows.find((x) => x.sl) || rows[0];
  const out = r ? { book: r.bl.value, series: r.sl?.value || '', n: Number(r.n?.value) || 0 } : {};
  sources.set((m) => ({ ...m, [imdb]: { at: Date.now(), ...out } }));
  return out.book ? out : null;
}
/** "Book 2 of the Dune series" (or "" when Wikidata has no number). */
export const seriesLine = (src) => (src?.n && src.series ? `Book ${src.n} of the ${src.series.replace(/ (series|saga|trilogy)$/i, '')} series` : '');

// ---- streams from your add-on ---------------------------------------------------------------------
const has = (list, name) => (list || []).some((r) => r === name || r?.name === name);
/** Your add-ons that give film / series streams. */
export const movieAddons = () =>
  addons.get().filter((a) => has(a.manifest?.resources, 'stream') && ((a.manifest?.types || []).includes('movie') || (a.manifest?.types || []).includes('series')));
const baseOf = (a) => (a.base || a.url.replace(/\/manifest\.json(\?.*)?$/, '')).replace(/\/+$/, '');

/** One stream in words: { quality, size, ready, line, where }. Add-ons write these in the name / title. */
export function describe(s) {
  const text = `${s.name || ''}\n${s.title || s.description || ''}`;
  const q = /2160p|\b4k\b|uhd/i.test(text) ? '4K' : /1080p/i.test(text) ? '1080p' : /720p/i.test(text) ? '720p' : /480p|\bsd\b/i.test(text) ? '480p' : '';
  const sz = text.match(/(\d+(?:[.,]\d+)?)\s*(GB|MB)\b/i);
  const size = sz ? `${sz[1].replace(',', '.')} ${sz[2].toUpperCase()}` : '';
  // "[RD+]", "[TB+]", "⚡", "cached": ready now. "download", "⏬", "uncached": the service fetches it first.
  const notYet = /\bdownload\b|uncached|⏬|\[(rd|tb|ad|pm)\s*download\]/i.test(text);
  const ready = !!s.url && !notYet;
  const kind = /remux/i.test(text) ? 'Remux' : /blu-?ray|bdrip|brrip/i.test(text) ? 'BluRay' : /web-?dl/i.test(text) ? 'WEB-DL' : /webrip|\bweb\b/i.test(text) ? 'WEB' : /hdtv/i.test(text) ? 'HDTV' : '';
  const extra = [/hdr|dolby ?vision|\bdv\b/i.test(text) && 'HDR', /hevc|x265|h\.?265/i.test(text) && 'HEVC'].filter(Boolean);
  const svc = `${s.name || ''} ${s.description || ''}`;
  const where = /\b(tb|torbox)\b/i.test(svc) ? 'TorBox' : /\b(rd|real-?debrid)\b/i.test(svc) ? 'Real-Debrid' : '';
  // Size in GB: the add-on's own byte count when it gives one, else the "8.2 GB" in its text (unknown: 0).
  const bytes = Number(s.behaviorHints?.videoSize) || 0;
  const gb = bytes ? bytes / 1024 ** 3 : sz ? Number(sz[1].replace(',', '.')) / (sz[2].toUpperCase() === 'MB' ? 1024 : 1) : 0;
  return { quality: q, size: size || (bytes ? `${gb.toFixed(1)} GB` : ''), gb, ready, kind, extra, where, torrent: !s.url && !!s.infoHash };
}

// The owner's fixed order (31 Dec): Comet TorBox 1080p, Comet TorBox 720p, AIOStreams TorBox 1080p, 720p, then the
// same for Real-Debrid; everything else after. Ready copies always before ones the service must fetch first, and
// copies under 10 GB before bigger ones.
const QRANK = { '1080p': 0, '720p': 1, '4K': 2, '480p': 3, '': 3 };
const SRANK = { TorBox: 0, 'Real-Debrid': 1, '': 2 };
const arank = (name) => (/comet/i.test(name || '') ? 0 : /aio/i.test(name || '') ? 1 : 2);
/** In the fixed order. top: the very first choice (Comet · TorBox · 1080p, ready) — it can start before the rest answer. */
export function rankStreams(list) {
  return list
    .map((s, i) => {
      const d = describe(s);
      // 10 GB or more (a 1080p remux…) after every smaller ready copy (owner, 31 Dec), in the same order among themselves.
      const key = [d.ready ? 0 : 1, d.gb >= 10 ? 1 : 0, SRANK[d.where], arank(s.addon || s.name), QRANK[d.quality], i];
      return { s, d, i, key, top: key[0] + key[1] + key[2] + key[3] + key[4] === 0 };
    })
    .sort((a, b) => {
      for (let k = 0; k < a.key.length; k++) if (a.key[k] !== b.key[k]) return a.key[k] - b.key[k];
      return 0;
    });
}

// Comet's "Sync debrid account library" and the like: a button, not a film (as Dipash skips them).
const ACTION = /\bsync\b.{0,40}\b(library|account)\b|\b(library|account)\b.{0,40}\bsync/i;
export const isAction = (s) => !!s.url && ACTION.test(`${s.name || ''} ${s.description || s.title || ''}`);

/** Streams for a film ('movie', tt…) or an episode ('series', tt…:1:2) from every movie add-on. */
export async function streamsFor(type, id, onSome) {
  const all = [];
  await Promise.all(
    movieAddons().map((a) =>
      getJson(`${baseOf(a)}/stream/${type}/${encodeURIComponent(id)}.json`, { fresh: true, timeout: 25000 })
        .then((j) => {
          const got = (j?.streams || []).filter((s) => (s.url || s.infoHash) && !s.ytId && !s.externalUrl && !isAction(s)).map((s) => ({ ...s, addon: a.manifest?.name || 'add-on' }));
          all.push(...got);
          onSome?.(rankStreams(all));
        })
        .catch(() => {}),
    ),
  );
  return rankStreams(all);
}

const VIDEO = /\.(mkv|mp4|m4v|avi|mov|webm|ts|m2ts|wmv)$/i;
/** A link the player can open: the add-on's own, else the film's file from your debrid service. */
export async function linkFor(s, title, onStatus) {
  if (s.url) return s.url;
  const cloud = await import('../sources/debrid.js');
  const provider = cloud.preferredProvider(settings.get().debridPreferred);
  if (!provider) throw new Error('This copy is a torrent — connect TorBox or Real-Debrid in Settings to play it');
  const got = await cloud.downloadLinks(provider, { hash: s.infoHash, title }, onStatus);
  const vids = (got.files || []).filter((f) => VIDEO.test(f.name) && !/sample/i.test(f.name));
  const want = String(s.behaviorHints?.filename || '').toLowerCase();
  const f = (want && vids.find((x) => x.name.toLowerCase() === want)) || vids.sort((a, b) => (b.size || 0) - (a.size || 0))[0];
  if (!f) throw new Error('No video file in this copy');
  return f.resolve();
}

// ---- playing, and your place ------------------------------------------------------------------
export const filmPlaces = persisted('filmPlaces', {}, { delay: 500 }); // id -> { pos, dur, at, done, film, ep, book }
/** Your Watchroom lists: imdb -> { want, watched, at, film: { imdb, type, title, year, poster }, book: { uid, title, author } }. */
export const filmList = persisted('filmList', {}, { delay: 300 });
const short = (film, meta) => ({ imdb: film.imdb, type: (meta && meta.type) || film.type, title: (meta && meta.name) || film.title, year: (meta && meta.year) || film.year || 0, poster: (meta && meta.poster) || `https://images.metahub.space/poster/medium/${film.imdb}/img` });
const bookOf = (b) => (b ? { uid: b.uid, title: b.title, author: b.author || '', kind: b.kind, source: b.source, cover: b.cover || '' } : null);
/** Want to watch / Watched on and off. */
export function markFilm(film, meta, book, what, on) {
  filmList.set((all) => {
    const was = all[film.imdb] || {};
    const next = { ...was, [what]: on, at: Date.now(), film: short(film, meta), book: was.book || bookOf(book) };
    if (what === 'watched' && on) next.want = false;
    const out = { ...all, [film.imdb]: next };
    if (!next.want && !next.watched) delete out[film.imdb];
    return out;
  });
}
let listening = false;
function listen() {
  if (listening || !native()) return;
  listening = true;
  Video.addListener('closed', (e) => {
    if (!e?.id) return;
    const done = e.duration > 0 && e.position > e.duration * 0.95;
    filmPlaces.set((all) => ({ ...all, [e.id]: { ...all[e.id], pos: done ? 0 : e.position || 0, dur: e.duration || 0, at: Date.now(), done } }));
    // A film watched to the end goes on Watched.
    const info = filmPlaces.get()[e.id];
    if (done && info?.film && !info.ep) markFilm(info.film, null, info.book, 'watched', true);
    if (e.error) window.dispatchEvent(new CustomEvent('inkwell-toast', { detail: `That copy wouldn't play (${e.error}) — try another` }));
  });
}

/** Play a stream full screen. id: the film's IMDb ID or the episode's id (for the place); film / ep / book: for Carry on. */
export async function watch(s, { id, title, sub, film, meta, ep, book }, onStatus) {
  listen();
  if (film) filmPlaces.set((all) => ({ ...all, [id]: { pos: 0, dur: 0, ...all[id], at: Date.now(), film: short(film, meta), ep: ep || null, book: bookOf(book) } }));
  const url = await linkFor(s, title, onStatus);
  const place = filmPlaces.get()[id];
  const start = place && !place.done && place.pos > 30 ? place.pos - 5 : 0;
  const subtitles = (s.subtitles || []).filter((x) => x?.url).slice(0, 12).map((x) => ({ url: x.url, lang: x.lang || '', label: x.lang || 'Subtitles' }));
  const headers = s.behaviorHints?.proxyHeaders?.request || {};
  await Video.play({ url, title, sub, id, start, headers, subtitles });
}

// ---- timeline -------------------------------------------------------------------------------------
const norm = (t) =>
  String(t || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/^\s*(the|a|an)\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
/** A retelling: the film's name doesn't carry the book's (Bride & Prejudice, Lost in Austen, Fire Island). */
export const isRetelling = (filmName, bookTitle) => !!norm(bookTitle) && !norm(filmName).includes(norm(mainTitle(bookTitle)));

// ---- books behind the films (Discover) ------------------------------------------------------------
const behind = persisted('booksBehindFilms', { at: 0, list: [] }, { delay: 1000 });
const wd = (query, timeout = 25000) => getJson('https://query.wikidata.org/sparql?' + new URLSearchParams({ format: 'json', query }), { timeout });
const LABELS = `OPTIONAL { ?film rdfs:label ?fl FILTER(LANG(?fl) = "en" || LANG(?fl) = "mul") }
  OPTIONAL { ?book rdfs:label ?bl FILTER(LANG(?bl) = "en" || LANG(?bl) = "mul") }
  OPTIONAL { ?a rdfs:label ?al FILTER(LANG(?al) = "en" || LANG(?al) = "mul") }
  OPTIONAL { ?book wdt:P577 ?bd }`;
const PICK = 'SELECT ?imdb (SAMPLE(?fl) AS ?film) (SAMPLE(?bl) AS ?title) (SAMPLE(?al) AS ?author) (MIN(YEAR(?bd)) AS ?year)';
/** Films people know, each with the book it came from: what's popular now first, then the best-known ones. A week. */
export async function booksBehindFilms() {
  const kept = behind.get();
  if (kept.list.length && Date.now() - kept.at < 7 * DAY) return kept.list;
  const tops = await Promise.all(['movie', 'series'].map((t) => getJson(`https://cinemeta-catalogs.strem.io/top/catalog/${t}/top.json`, { timeout: 15000 }).then((j) => j?.metas || [], () => [])));
  const ids = tops.flat().map((m) => m.id).filter((id) => /^tt\d+$/.test(id || '')).slice(0, 100);
  const now = ids.length
    ? await wd(`${PICK} WHERE { VALUES ?imdb { ${ids.map((i) => `"${i}"`).join(' ')} } ?film wdt:P345 ?imdb; wdt:P144 ?book. ?book wdt:P50 ?a. ${LABELS} } GROUP BY ?imdb`).catch(() => null)
    : null;
  const classics = await wd(
    `${PICK} WHERE { { SELECT ?film ?imdb ?book ?a WHERE { ?film wdt:P31 wd:Q11424; wdt:P144 ?book; wdt:P345 ?imdb; wikibase:sitelinks ?n. FILTER(?n > 70) ?book wdt:P50 ?a. } ORDER BY DESC(?n) LIMIT 60 } ${LABELS} } GROUP BY ?imdb`,
    40000,
  ).catch(() => null);
  const seen = new Set();
  const list = [...(now?.results?.bindings || []), ...(classics?.results?.bindings || [])]
    .map((b) => ({ imdb: b.imdb?.value, film: b.film?.value || '', title: b.title?.value || '', author: b.author?.value || '', year: Number(b.year?.value) || 0 }))
    .filter((x) => /^tt\d+$/.test(x.imdb || '') && x.title && x.author && !seen.has(x.imdb) && seen.add(x.imdb))
    .slice(0, 24);
  if (list.length) behind.set({ at: Date.now(), list });
  return list.length ? list : kept.list;
}
/** The book page for one of those (found like any book from its title and author). */
export const behindBook = (x) => ({ uid: `want:${mainTitle(x.title).toLowerCase()}`, kind: 'discover', title: x.title, author: x.author, cover: x.cover || '' });

// ---- book vs film (Wikipedia) ---------------------------------------------------------------------
const diffs = persisted('filmDiffs', {}, { delay: 1000 }); // imdb -> { at, d: { title, url, items } | null }
const DIFF = /differ|comparison|changes from|deviation|departure|fidelity|faithful|contrast/i;
/** The plain text of a Wikipedia section: its paragraphs and list items, without reference marks. */
export function sectionText(html) {
  const doc = new DOMParser().parseFromString(html || '', 'text/html');
  doc.querySelectorAll('sup, .mw-editsection, table, style, .hatnote, figure').forEach((e) => e.remove());
  return [...doc.querySelectorAll('p, li')]
    .filter((e) => !e.querySelector('li'))
    .map((e) => e.textContent.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim())
    .filter((t) => t.length > 25)
    .slice(0, 14);
}
/** The film's "Differences from the novel" (or similar) on English Wikipedia, or null. Kept 30 days (none: 7). */
export async function bookVsFilm(imdb) {
  const kept = diffs.get()[imdb];
  if (kept && Date.now() - kept.at < (kept.d ? 30 : 7) * DAY) return kept.d;
  const save = (d) => (diffs.set((all) => ({ ...all, [imdb]: { at: Date.now(), d } })), d);
  const w = await wd(`SELECT ?article WHERE { ?film wdt:P345 "${imdb.replace(/[^a-z0-9]/gi, '')}". ?article schema:about ?film; schema:isPartOf <https://en.wikipedia.org/>. } LIMIT 1`, 15000).catch(() => null);
  const url = w?.results?.bindings?.[0]?.article?.value;
  if (!url) return w ? save(null) : null;
  const page = decodeURIComponent(url.split('/wiki/')[1] || '');
  const api = (extra) => 'https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'parse', page, format: 'json', origin: '*', redirects: '1', ...extra });
  const secs = await getJson(api({ prop: 'sections' }), { timeout: 15000 }).catch(() => null);
  if (!secs?.parse) return null;
  const sec = (secs.parse.sections || []).find((x) => DIFF.test(x.line || ''));
  if (!sec) return save(null);
  const body = await getJson(api({ prop: 'text', section: sec.index }), { timeout: 15000 }).catch(() => null);
  const items = sectionText(body?.parse?.text?.['*']);
  if (!items.length) return save(null);
  return save({ title: page.replace(/_/g, ' '), heading: String(sec.line || '').replace(/<[^>]+>/g, ''), url, items });
}

// ---- Watchroom: films of your books ----------------------------------------------------------------
/** Books you finished or are in the middle of (newest first), for "After your books". */
export function yourBooks(progress, max = 10) {
  return Object.values(progress || {})
    .filter((p) => p?.book?.title && p.book.author && (p.finished || (p.percent || 0) > 0.05))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, max)
    .map((p) => ({ book: p.book, finished: !!p.finished, kind: p.kind || p.book.kind }));
}
