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

const cine = (type, imdb) => getJson(`https://v3-cinemeta.strem.io/meta/${type}/${imdb}.json`, { timeout: 15000 }).then((j) => j?.meta || null, () => null);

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
    year: film.year || Number(String(m.releaseInfo || m.year || '').slice(0, 4)) || 0,
    videos: (m.videos || [])
      .filter((v) => v.season > 0 && v.episode > 0)
      .sort((a, b) => a.season - b.season || a.episode - b.episode)
      .map((v) => ({ id: v.id, season: v.season, episode: v.episode, name: v.name || v.title || `Episode ${v.episode}` })),
  };
}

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
export const filmPlaces = persisted('filmPlaces', {}, { delay: 500 }); // id -> { pos, dur, at }
let listening = false;
function listen() {
  if (listening || !native()) return;
  listening = true;
  Video.addListener('closed', (e) => {
    if (!e?.id) return;
    const done = e.duration > 0 && e.position > e.duration * 0.95;
    filmPlaces.set((all) => ({ ...all, [e.id]: { pos: done ? 0 : e.position || 0, dur: e.duration || 0, at: Date.now(), done } }));
    if (e.error) window.dispatchEvent(new CustomEvent('inkwell-toast', { detail: `That copy wouldn't play (${e.error}) — try another` }));
  });
}

/** Play a stream full screen. id: the film's IMDb ID or the episode's id (for the place). */
export async function watch(s, { id, title, sub }, onStatus) {
  listen();
  const url = await linkFor(s, title, onStatus);
  const place = filmPlaces.get()[id];
  const start = place && !place.done && place.pos > 30 ? place.pos - 5 : 0;
  const subtitles = (s.subtitles || []).filter((x) => x?.url).slice(0, 12).map((x) => ({ url: x.url, lang: x.lang || '', label: x.lang || 'Subtitles' }));
  const headers = s.behaviorHints?.proxyHeaders?.request || {};
  await Video.play({ url, title, sub, id, start, headers, subtitles });
}
