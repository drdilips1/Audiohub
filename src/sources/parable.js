// Parable: a free audiobook site with its own JSON API (search, book with chapters, one audio file
// per book that seeks). Shown in a book's Sources → Free to stream like the WordPress sites. Its
// addresses change, so each is tried in turn. Its audio is Ogg, which iPhones don't play: Android
// and the web only.
import { Capacitor } from '@capacitor/core';
import { getJson } from '../lib/http.js';

export const NAME = import.meta.env.VITE_EDITION === 'store' ? '' : 'Parable';
// The store edition names no site.
const MIRRORS = import.meta.env.VITE_EDITION === 'store' ? [] : ['https://252537486.xyz', 'https://430117728.xyz', 'https://028426552.xyz', 'https://006947976.xyz'];
export const available = () => MIRRORS.length > 0 && Capacitor.getPlatform() !== 'ios';

let good = 0; // the mirror that answered last
async function api(path) {
  let last;
  for (let n = 0; n < MIRRORS.length; n++) {
    const i = (good + n) % MIRRORS.length;
    try {
      const data = await getJson(MIRRORS[i] + '/api/' + path, { timeout: 15000 });
      good = i;
      return { data, base: MIRRORS[i] };
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error(`${NAME} didn’t answer`);
}

const abs = (base, u) => (u ? (/^https?:/.test(u) ? u : base + u) : '');

/** One of Parable's books as an app book. */
export function toBook(b, base) {
  return {
    uid: `par:${b.id}`,
    source: 'par',
    kind: 'audio',
    title: String(b.title || '').replace(/\s*\((?:[^)]*\b\d+)\)\s*$/, '').trim() || String(b.title || ''),
    author: String(b.author || ''),
    narrator: String(b.narrator || ''),
    cover: abs(base, b.cover),
    description: String(b.description || ''),
    duration: Number(b.duration) || 0,
    link: `${base}/`,
    free: true,
  };
}

export const parable = {
  async search(term) {
    const q = String(term || '').trim();
    if (!available() || !q) return [];
    const { data, base } = await api(`search?${new URLSearchParams({ q, offset: '0', limit: '20' })}`);
    return (data?.books || []).map((b) => toBook(b, base));
  },
  async details(book) {
    const id = String(book.uid || '').replace(/^par:/, '');
    const { data, base } = await api(`book/${encodeURIComponent(id)}`);
    const b = data?.book;
    if (!b?.audio) throw new Error(`${NAME}: no audio for this book`);
    const chapters = (b.chapters || []).map((c) => ({ title: String(c.title || ''), start: Number(c.start) || 0, end: (Number(c.start) || 0) + (Number(c.duration) || 0) }));
    return {
      ...toBook(b, base),
      ...book,
      cover: book.cover || abs(base, b.cover),
      tracks: [{ title: b.title || 'Audiobook', url: abs(base, b.audio), index: 0, duration: Number(b.duration) || 0 }],
      chaptersMeta: chapters.length > 1 ? chapters : undefined,
    };
  },
};
