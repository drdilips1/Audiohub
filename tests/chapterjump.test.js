// Jumping to another chapter (#16): the old part stops at once, and the new one starts where you
// tapped, with no "pick up the thread" rewind (that's for resuming after a break). The real player, a pretend engine.
import { describe, it, expect, vi } from 'vitest';

// Just enough of a page for the player to start.
const noop = () => {};
const el = () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop }, setAttribute: noop, appendChild: noop, addEventListener: noop, removeEventListener: noop, remove: noop, dataset: {} });
vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: noop, removeEventListener: noop, createElement: el, querySelector: () => null, querySelectorAll: () => [], body: el(), head: el(), documentElement: el(), hidden: false, title: '' });
vi.stubGlobal('window', globalThis);
globalThis.addEventListener ??= noop;
globalThis.removeEventListener ??= noop;
globalThis.dispatchEvent ??= noop;
globalThis.CustomEvent ??= class { constructor(t, o) { this.type = t; this.detail = o?.detail; } };
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (t) => clearTimeout(t);
globalThis.localStorage ??= { getItem: () => null, setItem: noop, removeItem: noop };

const mem = (v) => {
  let val = v;
  const subs = new Set();
  return { get: () => val, set: (x) => ((val = typeof x === 'function' ? x(val) : x), subs.forEach((f) => f(val))), patch: (p) => (val = { ...val, ...p }), subscribe: (f) => (subs.add(f), () => subs.delete(f)) };
};
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'web', isNativePlatform: () => false, isPluginAvailable: () => false }, registerPlugin: () => new Proxy({}, { get: () => async () => ({}) }) }));
// A pretend engine that keeps the player's handlers and counts seeks.
const eng = { h: null, seeks: [], pauses: 0 };
vi.mock('../src/lib/engine.js', () => ({
  createEngine: (h) => ((eng.h = h), new Proxy({}, { get: (t, k) => (k === 'duration' ? () => 3600 : k === 'seek' ? (s) => (eng.seeks.push(s), Promise.resolve()) : k === 'pause' ? () => (eng.pauses++, Promise.resolve()) : k === 'levels' ? undefined : () => Promise.resolve()) })),
}));
vi.mock('../src/lib/store.js', () => ({
  progress: mem({}), bookmarks: mem({}), settings: mem({ skipBack: 15, skipForward: 30, speed: 1, rewindShort: 5 }),
  summarize: (b) => ({ uid: b.uid, title: b.title, author: b.author, source: b.source, kind: b.kind }),
  persisted: (k, v) => mem(v), removeBookmark: () => {}, library: mem({}), useStore: () => ({}),
}));
vi.mock('../src/sources/audiobookshelf.js', () => ({ syncProgress: async () => {}, switchTracks: () => {}, closeSession: async () => {}, serverPlace: async () => null, mirrorPlace: () => {}, connected: () => false }));
vi.mock('../src/sources/debrid.js', () => ({
  fetchStatus: async () => null,
  preferredProvider: () => 'torbox',
  providerName: () => 'TorBox',
  prepareMagnet: async (p, r) => ({ uid: 'tb:t:fresh', source: 'tb', kind: 'audio', title: r.title }),
}));
vi.mock('../src/sources/sourceaddons.js', () => ({
  sourceAddons: () => [{ manifest: { name: 'Knaben' } }],
  // A source has the book, ready (cached) in TorBox.
  searchSources: async (q, cb) => cb('Knaben', [{ title: 'Dune', hash: 'abc', magnet: 'magnet:?xt=urn:btih:abc', cache: { torbox: true }, seeders: 40 }]),
}));
const dls = mem({});
vi.mock('../src/lib/downloads.js', () => ({
  downloads: dls,
  isDownloaded: (uid) => dls.get()[uid]?.status === 'done',
  applyLocal: (d) => ({ ...d, tracks: dls.get()[d.uid].tracks.map((t) => ({ url: t.uri, title: t.title, duration: 3600 })), offline: true }),
}));
vi.mock('../src/sources/local.js', () => ({ localCfg: mem({ books: [] }), localUrl: (u) => u }));
vi.mock('../src/lib/meta.js', () => ({ fixFor: () => null, coverNow: () => '' }));
vi.mock('../src/lib/stats.js', () => ({ start: () => {}, stop: () => {}, tick: () => {}, note: () => {} }));
vi.mock('../src/lib/report.js', () => ({ logError: () => {} }));

vi.mock('../src/sources/index.js', () => ({ getDetails: async (b) => b, findOwned: async () => ({ server: [], cloud: [] }), searchSources: async () => {}, localSrc: { localCfg: { get: () => ({ books: [] }) } }, cloud: { preferredProvider: () => null, tbConnected: () => false } }));
globalThis.fetch = async () => ({ ok: true, status: 206 });

const book = { uid: 'loc:1', source: 'loc', kind: 'audio', title: 'Dune', author: 'Frank Herbert', tracks: [1, 2, 3].map((n) => ({ url: `https://x/${n}.mp3`, title: `Part ${n}`, duration: 3600 })) };

describe('jumping to a chapter', () => {
  it('stops the old part at once and starts the new one where tapped, no rewind', async () => {
    const player = await import('../src/lib/player.js');
    await player.playBook(book, { index: 0, time: 120 });
    eng.h.playing(true);
    eng.h.time(125, 3600);
    const pausesBefore = eng.pauses;
    player.jumpTo(2, 30);
    expect(eng.pauses).toBe(pausesBefore + 1); // the old part hushed right away
    eng.h.playing(false); // it reports stopping while the new part loads
    await vi.waitFor(() => expect(player.getState().index).toBe(2));
    // The new link took a few seconds (long enough to count as a break, were it one).
    const later = Date.now() + 4000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    eng.seeks.length = 0;
    eng.h.time(30, 3600);
    eng.h.playing(true);
    eng.h.time(30.5, 3600);
    expect(eng.seeks).toEqual([]); // no "Back 5 s to pick up the thread"
    expect(player.getState().time).toBeGreaterThanOrEqual(30);
  });
});
