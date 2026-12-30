// "Free classics": public-domain audiobooks to browse — LibriVox's catalogue (on the Internet
// Archive) and Project Gutenberg's human-read audiobooks — in one list, each book once (the
// LibriVox copy first when both have it), labelled with where it plays from.
import { sameWork } from './works.js';

// [code, name shown, Internet Archive language words, Gutenberg code]. LibriVox and Gutenberg read
// books in many languages; a language with nothing yet just shows "Nothing here".
export const LANGS = [
  ['', 'Any language', '', ''],
  ['en', 'English', 'English OR eng', 'en'],
  ['hi', 'Hindi · हिंदी', 'Hindi OR hin', 'hi'],
  ['de', 'German · Deutsch', 'German OR deu OR ger', 'de'],
  ['fr', 'French · Français', 'French OR fre OR fra', 'fr'],
  ['es', 'Spanish · Español', 'Spanish OR spa', 'es'],
  ['it', 'Italian · Italiano', 'Italian OR ita', 'it'],
  ['pt', 'Portuguese · Português', 'Portuguese OR por', 'pt'],
  ['nl', 'Dutch · Nederlands', 'Dutch OR dut OR nld', 'nl'],
  ['ru', 'Russian · Русский', 'Russian OR rus', 'ru'],
  ['pl', 'Polish · Polski', 'Polish OR pol', 'pl'],
  ['uk', 'Ukrainian · Українська', 'Ukrainian OR ukr', 'uk'],
  ['el', 'Greek · Ελληνικά', 'Greek OR gre OR ell', 'el'],
  ['la', 'Latin', 'Latin OR lat', 'la'],
  ['sv', 'Swedish · Svenska', 'Swedish OR swe', 'sv'],
  ['da', 'Danish · Dansk', 'Danish OR dan', 'da'],
  ['fi', 'Finnish · Suomi', 'Finnish OR fin', 'fi'],
  ['hu', 'Hungarian · Magyar', 'Hungarian OR hun', 'hu'],
  ['cs', 'Czech · Čeština', 'Czech OR cze OR ces', 'cs'],
  ['he', 'Hebrew · עברית', 'Hebrew OR heb', 'he'],
  ['ar', 'Arabic · العربية', 'Arabic OR ara', 'ar'],
  ['ta', 'Tamil · தமிழ்', 'Tamil OR tam', 'ta'],
  ['bn', 'Bengali · বাংলা', 'Bengali OR ben', 'bn'],
  ['ur', 'Urdu · اردو', 'Urdu OR urd', 'ur'],
  ['zh', 'Chinese · 中文', 'Chinese OR chi OR zho', 'zh'],
  ['ja', 'Japanese · 日本語', 'Japanese OR jpn', 'ja'],
  ['tl', 'Tagalog', 'Tagalog OR tgl', 'tl'],
  ['eo', 'Esperanto', 'Esperanto OR epo', 'eo'],
];

/** The phone's language when Free classics has it (first visit), else English. */
export function deviceLang(nav = typeof navigator === 'undefined' ? null : navigator) {
  const want = String(nav?.language || 'en').slice(0, 2).toLowerCase();
  return LANGS.some((l) => l[0] === want) ? want : 'en';
}
export const GENRES = [
  ['', 'All'],
  ['mystery', 'Mystery'],
  ['adventure', 'Adventure'],
  ['romance', 'Romance'],
  ['science fiction', 'Sci-fi'],
  ['children', 'Children'],
  ['poetry', 'Poetry'],
  ['history', 'History'],
  ['philosophy', 'Philosophy'],
  ['short stories', 'Short stories'],
  ['humor', 'Humour'],
];

/** The Internet Archive search for the LibriVox catalogue with these filters. */
export function iaQuery(lang = '', genre = '') {
  const l = LANGS.find((x) => x[0] === lang)?.[2];
  return `collection:librivoxaudio${l ? ` AND language:(${l})` : ''}${genre ? ` AND subject:(${genre.replace(/[():"]/g, ' ')})` : ''}`;
}

/** Lists from several places → one list, each book once, the earlier list's copy kept. */
export function mergeFree(lists) {
  const out = [];
  for (const [label, books] of lists)
    for (const b of books || []) if (b?.title && !out.some((x) => sameWork(x, b))) out.push({ ...b, freeFrom: label });
  return out;
}
