// Panel memories: pages or panels you saved while reading a comic — a favourite moment, a line,
// the artwork. Kept on the phone (a small picture of it) with the comic, chapter and page, and
// they open the comic at that page.
import { persisted, summarize } from './store.js';
import { getBytes } from './http.js';

/** id -> { id, book, chapter, chapterTitle, page, pic, note, at } (newest kept: 120). */
export const memories = persisted('panelMemories', {});

/**
 * A small JPEG of the page (or of what's on screen when zoomed in: `crop` = { x, y, w, h } as parts
 * of the picture), ~420 px wide. Pictures from another site are fetched by the app first (a web
 * page can't copy them); null when it can't be made.
 */
export async function snapshot(src, crop = null) {
  let url = src;
  let own = null;
  try {
    if (/^https?:/i.test(src) && !src.startsWith(location.origin)) {
      own = URL.createObjectURL(new Blob([await getBytes(src, { timeout: 30000 })]));
      url = own;
    }
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('no picture'));
      i.src = url;
    });
    const c = crop || { x: 0, y: 0, w: 1, h: 1 };
    const sw = img.naturalWidth * c.w;
    const sh = img.naturalHeight * c.h;
    const scale = Math.min(1, 420 / sw);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(sw * scale);
    canvas.height = Math.round(sh * scale);
    canvas.getContext('2d').drawImage(img, img.naturalWidth * c.x, img.naturalHeight * c.y, sw, sh, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } catch {
    return null;
  } finally {
    if (own) URL.revokeObjectURL(own);
  }
}

/** Save a memory. */
export function addMemory({ book, chapter = '', chapterTitle = '', page = 0, pic, note = '' }) {
  const id = `m${Date.now().toString(36)}`;
  memories.set((all) => {
    const kept = Object.values(all)
      .sort((a, b) => b.at - a.at)
      .slice(0, 119);
    return { ...Object.fromEntries(kept.map((m) => [m.id, m])), [id]: { id, book: summarize(book), chapter, chapterTitle, page, pic, note: String(note).slice(0, 140), at: Date.now() } };
  });
  return id;
}

export function removeMemory(id) {
  memories.set((all) => {
    const next = { ...all };
    delete next[id];
    return next;
  });
}
