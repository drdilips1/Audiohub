// AI for comics, with your own key (Settings → AI): about the page on screen — translate, explain,
// who's who, or your own question — and a recap of a series up to where you are. Spoiler-safe:
// only the page and the story so far. The page goes to your AI service as a picture.
import { askAi, askAiImage, canSeeImages, aiReady, aiHint } from './ai.js';
import { getBytes } from '../../lib/http.js';
import { pagePrompt, recapPrompt } from '../../lib/comics.js';
import { persisted } from '../../lib/store.js';

/** Answers you got while reading, per comic (the recap uses them): uid -> [text, …]. */
export const comicNotes = persisted('comicNotes', {});

/** The page as a picture for the AI (data URL, JPEG, at most ~1400 px tall). */
async function pagePicture(src) {
  const bytes = /^blob:/.test(src) ? new Uint8Array(await (await fetch(src)).arrayBuffer()) : await getBytes(src, { timeout: 30000 });
  const url = URL.createObjectURL(new Blob([bytes]));
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("Couldn't read this page's picture"));
      i.src = url;
    });
    const scale = Math.min(1, 1400 / img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Ask about the page on screen: kind 'translate' | 'explain' | 'who', or your own question. */
export async function askPage({ kind, question = '', src, book, where }) {
  if (!canSeeImages()) throw new Error(aiReady() ? "Your AI service can't look at pictures — add a Gemini or Claude key in Settings → AI" : aiHint());
  const answer = String(await askAiImage(pagePrompt(kind, { title: book.title, where, question }), await pagePicture(src))).trim();
  // Kept (short) for the recap: what you learned while reading.
  if (answer && kind !== 'translate') comicNotes.set((all) => ({ ...all, [book.uid]: [...(all[book.uid] || []), `${where}: ${answer.slice(0, 200)}`].slice(-20) }));
  return answer;
}

/** "Previously, in …": the series up to the chapter you're on. */
export async function recapSoFar({ book, upTo }) {
  if (!aiReady()) throw new Error(aiHint());
  return String(await askAi(recapPrompt({ title: book.title, upTo, notes: comicNotes.get()[book.uid] || [] }))).trim();
}
