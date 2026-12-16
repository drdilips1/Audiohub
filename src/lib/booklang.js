import { persisted } from './store.js';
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

// Words in a result's name that give its language away ("Hörbuch", "[GER]", "Livre audio" …).
const HINTS = [
  ['de', 'german|deutsch|hörbuch|horbuch|hoerbuch|ungekürzt|ungekurzt|gekürzt|gelesen von|sprecher'],
  ['fr', 'french|français|francais|livre audio|lu par'],
  ['es', 'spanish|español|espanol|castellano|audiolibro|narrado por'],
  ['it', 'italian|italiano|letto da'],
  ['pt', 'portuguese|português|portugues|audiolivro'],
  ['nl', 'dutch|nederlands|luisterboek|voorgelezen'],
  ['pl', 'polish|polski|czyta'],
  ['sv', 'swedish|svenska|ljudbok'],
  ['da', 'danish|dansk|lydbog'],
  ['fi', 'finnish|suomi|äänikirja'],
  ['hu', 'hungarian|magyar|hangoskönyv'],
  ['cs', 'czech|čeština|audiokniha'],
  ['ru', 'russian|русский'],
  ['en', 'english|unabridged|narrated by|read by'],
];
// Whole words only (\b doesn't see ä or Cyrillic letters as letters).
const WORDS = HINTS.map(([code, w]) => [code, new RegExp(`(?<![\\p{L}\\p{N}])(${w})(?![\\p{L}\\p{N}])`, 'u')]);
const SCRIPTS = [['hi', /[ऀ-ॿ]/], ['ru', /[а-яё]/i], ['el', /[α-ω]/i], ['he', /[א-ת]/], ['ar', /[؀-ۿ]/], ['ta', /[஀-௿]/], ['bn', /[ঀ-৿]/], ['ja', /[぀-ヿ]/], ['zh', /[一-鿿]/]];
const CODES = { english: 'en', german: 'de', deutsch: 'de', french: 'fr', français: 'fr', spanish: 'es', español: 'es', italian: 'it', italiano: 'it', portuguese: 'pt', dutch: 'nl', russian: 'ru', polish: 'pl', hindi: 'hi', swedish: 'sv', danish: 'da', finnish: 'fi', hungarian: 'hu', czech: 'cs', japanese: 'ja', chinese: 'zh', arabic: 'ar', hebrew: 'he', greek: 'el', tamil: 'ta', bengali: 'bn', urdu: 'ur', ukrainian: 'uk' };

const TAGS = { ger: 'de', deu: 'de', fre: 'fr', fra: 'fr', spa: 'es', esp: 'es', ita: 'it', por: 'pt', dut: 'nl', nld: 'nl', pol: 'pl', swe: 'sv', dan: 'da', fin: 'fi', hun: 'hu', cze: 'cs', rus: 'ru', eng: 'en' };

/** A source result's language code: what it says, else its name's words or script; English when nothing tells. */
export function resultLang(r) {
  const said = String(r?.language || '').toLowerCase().trim();
  if (said) {
    const code = /\[([a-z]{2})\]/.exec(said)?.[1] || (/^[a-z]{2}$/.test(said) ? said : CODES[said.split(/[\s,;/]+/)[0]]);
    if (code) return code;
  }
  const name = String(r?.title || '').toLowerCase().replace(/[._]+/g, ' ');
  for (const [code, re] of SCRIPTS) if (re.test(name)) return code;
  const tag = /[[(](ger|deu|fre|fra|spa|esp|ita|por|dut|nld|pol|swe|dan|fin|hun|cze|rus|eng|de|fr|es|it|nl|pl|ru|en)[\])]/.exec(name)?.[1];
  if (tag) return TAGS[tag] || tag;
  for (const [code, re] of WORDS) if (re.test(name)) return code;
  return 'en';
}

// The language source results open in (Settings → Addons): English unless the user picks another;
// '' = all. Only used when the results have it, so it never empties the list. A chip tapped above
// the results is for that book only.
export const langPick = persisted('resultsLanguage', 'en');
