// The language an ebook result is in, against the audiobook's. "Follow the audio" and
// "Audiobook + ebook" linked an Italian "Misbehaving" to the
// English audiobook (29 Nov). A result that names another language is left out; one that
// names none is kept (most sources don't say).
const NAMES = { en: 'english', hi: 'hindi', de: 'german|deutsch', fr: 'french|français', es: 'spanish|español', it: 'italian|italiano' };

/** The book's language code: Hindi when its title is in Devanagari, else English. */
export const bookLang = (book) => (/[ऀ-ॿ]/.test(`${book?.title || ''}`) ? 'hi' : book?.language || 'en');

/** Whether a result's language (e.g. "English [en]", "it", "Italian") fits the wanted one. */
export function langFits(resultLang, want = 'en') {
  const l = String(resultLang || '').toLowerCase().trim();
  if (!l) return true;
  const code = /\[([a-z]{2,3})\]/.exec(l)?.[1] || (/^[a-z]{2,3}$/.test(l) ? l : '');
  if (code) return code === want || code.startsWith(want);
  return new RegExp(`\\b(${NAMES[want] || want})\\b`).test(l);
}
