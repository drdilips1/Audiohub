// Chapters kept on the phone (a manga's chapters read in the comic reader): the page list and
// every picture go in the app's own storage, so a downloaded chapter opens without internet.
// Pictures are fetched by the phone app itself (the sites don't let a web page save them),
// so downloading works in the Android and iPhone apps.
import { Capacitor } from '@capacitor/core';
import { comicJson } from './comicjson.js';
import { getBytes } from '../../lib/http.js';
import { persisted } from '../../lib/store.js';
import { pageList } from '../../lib/comics.js';

const CACHE = 'audioyam-chapters';
const key = (u) => `https://audioyam.local/chapter/${encodeURIComponent(u)}`;

/** Which chapters are on the phone: pagesUrl -> { title, pages, at }. */
export const keptChapters = persisted('keptChapters', {});

/** Downloading chapters needs the phone app. */
export const canKeepChapters = () => Capacitor.isNativePlatform();

/** A chapter kept on the phone: its pages as pictures to show ({ comic, pages, urls }), or null. */
export async function keptChapter(pagesUrl) {
  if (!keptChapters.get()[pagesUrl]) return null;
  try {
    const cache = await caches.open(CACHE);
    const list = await cache.match(key(pagesUrl));
    if (!list) return null;
    const pages = await list.json();
    const urls = [];
    for (const p of pages) {
      const hit = await cache.match(key(p));
      if (!hit) return null; // half there: read it online instead
      urls.push(URL.createObjectURL(await hit.blob()));
    }
    return { comic: true, pages: urls, urls };
  } catch {
    return null;
  }
}

/** Download a chapter's pages to the phone. `onProgress(done, total)`. */
export async function keepChapter(pagesUrl, title, onProgress = () => {}) {
  const pages = pageList(await comicJson(pagesUrl, { timeout: 30000 }));
  if (!pages.length) throw new Error('No pages found for this chapter');
  const cache = await caches.open(CACHE);
  let done = 0;
  for (const p of pages) {
    if (!(await cache.match(key(p)))) {
      const bytes = await getBytes(p, { timeout: 60000 });
      const type = /\.png(\?|$)/i.test(p) ? 'image/png' : /\.webp(\?|$)/i.test(p) ? 'image/webp' : 'image/jpeg';
      await cache.put(key(p), new Response(bytes, { headers: { 'Content-Type': type } }));
    }
    onProgress(++done, pages.length);
  }
  await cache.put(key(pagesUrl), new Response(JSON.stringify(pages), { headers: { 'Content-Type': 'application/json' } }));
  keptChapters.set((all) => ({ ...all, [pagesUrl]: { title, pages: pages.length, at: Date.now() } }));
  navigator.storage?.persist?.().catch(() => {});
}

/** How much room a downloaded chapter's pictures take (Settings → Storage). */
export async function chapterBytes(pagesUrl) {
  try {
    const cache = await caches.open(CACHE);
    const list = await cache.match(key(pagesUrl));
    if (!list) return 0;
    let n = 0;
    for (const p of await list.json()) {
      const hit = await cache.match(key(p));
      if (hit) n += (await hit.blob()).size;
    }
    return n;
  } catch {
    return 0;
  }
}

/** Take a chapter off the phone. */
export async function forgetChapter(pagesUrl) {
  try {
    const cache = await caches.open(CACHE);
    const list = await cache.match(key(pagesUrl));
    if (list) for (const p of await list.json()) await cache.delete(key(p));
    await cache.delete(key(pagesUrl));
  } catch {}
  keptChapters.set((all) => {
    const next = { ...all };
    delete next[pagesUrl];
    return next;
  });
}

/** A series' chapter list, kept too, so a series with downloaded chapters opens offline. */
export async function seriesList(issuesUrl) {
  const cache = await caches.open(CACHE).catch(() => null);
  try {
    const data = await comicJson(issuesUrl, { timeout: 30000 });
    cache?.put(key(issuesUrl), new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } })).catch(() => {});
    return data;
  } catch (e) {
    const hit = await cache?.match(key(issuesUrl));
    if (hit) return hit.json();
    throw e;
  }
}
