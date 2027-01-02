// Loose title matching: ignores punctuation, accents, case, small words and
// release noise, so "Rich Dad, Poor Dad" matches "Kiyosaki - Rich Dad Poor Dad (2017) [MP3]".
const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'to', 'in', 'on', 'for', 'by', 'with', 'le', 'la', 'de', 'der', 'die', 'das']);

export function words(s) {
  return String(s || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    // Letters of every script (Hindi, Russian, Greek, Arabic, Chinese…), with their vowel signs.
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((w) => w && !STOP.has(w));
}

// Main title only: drop subtitles ("Dune: Deluxe Edition") and series tags ("(Dune #1)").
export const mainTitle = (t) => String(t || '').replace(/\s*[:(\[].*$/, '').trim() || String(t || '');

/**
 * A title fit to search with, from a file or folder name: "The Selfish Gene Unabridged 2_005"
 * → "The Selfish Gene". Drops release words, part / disc numbers and numbered-file endings,
 * but keeps numbers that are the title ("Catch-22", "1984", "11.22.63").
 */
export function searchTitle(t) {
  const raw = String(t || '');
  const out = raw
    .replace(/\.(m4b|m4a|mp3|flac|aac|ogg|opus|epub|pdf|mobi|azw3?)$/i, '')
    .replace(/[\[{][^\]}]*[\]}]/g, ' ')
    .replace(/_/g, ' ')
    .replace(/\b(part|pt|disc|disk|cd|track|file)\s*\d+\b.*$/i, ' ')
    .replace(/\b(unabridged|abridged|audiobook|audio ?book|retail|\d{2,3} ?kbps|mp3|m4b|aac|flac)\b/gi, ' ')
    .replace(/(\s\d+)?\s0\d+\s*$/, ' ') // "… 2 005", "… 01"
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–]+|[\s\-–,]+$/g, '')
    .trim();
  return mainTitle(out || raw);
}

// Degrees, titles and suffixes that end an author's name but aren't it ("Bruce H. Lipton PhD").
const NOT_SURNAME = /^(phd|ph|d|md|m\.?d|dr|prof|professor|jr|sr|ii|iii|iv|mba|msc|bsc|dphil|psyd|edd|rn|esq|obe|cbe|frs|mrs|mr|ms)$/i;
/** An author's surname: the first author's last real name word (lower case), '' if none. */
// Degrees and titles around an author's name ("Brené Brown PhD LMSW", "Dr. Joe Dispenza"):
// not part of the name, so they never count as the surname.
const CREDENTIALS = /\b(dr|prof|ph\.?\s?d|m\.?d|lmsw|lcsw|lpc|lmft|mba|msc|bsc|dphil|psyd|edd|rn|esq|obe|cbe|frs|dsc|mph|jd|dds|cpa|cfa|faan)\b\.?/gi;
export const cleanAuthor = (a) =>
  String(a || '')
    .replace(CREDENTIALS, ' ')
    .replace(/\s+,/g, ',')
    .replace(/,\s*(?=,|$)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
export function surname(author) {
  const first = cleanAuthor(author).split(/,|&|;|\/|\band\b/)[0] || '';
  const w = first.replace(/[().]/g, ' ').split(/\s+/).filter(Boolean).filter((x) => !NOT_SURNAME.test(x.replace(/\.$/, '')));
  return (w[w.length - 1] || '').toLowerCase();
}

/** true when every significant word of `query` appears in `text`. */
export function matches(query, text) {
  const q = words(query);
  if (!q.length) return false;
  const hay = new Set(words(text));
  return q.every((w) => hay.has(w) || (w.length > 3 && [...hay].some((h) => h.startsWith(w))));
}

// Release details that say nothing about which book it is.
const NOISE = /^(\d+|\d+kbps|kbps|mp3|m4b|m4a|aac|flac|opus|epub|pdf|mobi|azw3|audiobook|audio|book|ebook|unabridged|abridged|retail|vbr|cbr|read|narrated|english|eng|web|dl|rip|cd|part|pt|vol|volume|edition|complete|series|full|cast)$/;

/**
 * Another book whose name contains this title ("The Greatest Secret" for "The Secret",
 * "Golden Son … Red Rising Trilogy" or "Morning Star (Red Rising #3)" for "Red Rising"):
 * the title's words aren't together, or other words come before them (besides the
 * author's name, a year or release details).
 */
export function otherBook(resultTitle, title, author) {
  const tw = new Set(words(mainTitle(title)));
  const authorWords = new Set(words(author));
  // Release details, numbers and the author's name don't count ("Harry Potter 6 - Half-Blood Prince").
  const tokens = words(resultTitle).filter((w) => !authorWords.has(w) && !NOISE.test(w) && !/^\d+$/.test(w));
  const want = [...tw].filter((w) => !NOISE.test(w) && !/^\d+$/.test(w));
  if (!want.length) return false;
  const same = (a, b) => a === b || (b.length > 3 && a.startsWith(b));
  for (let p = 0; p + want.length <= tokens.length; p++) {
    if (!want.every((w, k) => same(tokens[p + k], w))) continue;
    // Words before the title: another book, unless they're only the title's own words again — a
    // series name in front ("Harry Potter 1 Harry Potter and the Sorcerer's Stone").
    if (p > 0 && !tokens.slice(0, p).every((w) => want.some((x) => same(w, x)))) return true;
    // A short title followed straight on by another word ("Dune Messiah", "The Secret Daily
    // Teachings"): another book. A subtitle comes after ":", "-", "(" (or "by" the author).
    if (want.length <= 2) {
      const flat = String(resultTitle).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const m = new RegExp(want.map((w) => esc(w) + '[\\p{L}\\p{M}\\p{N}]*').join('(?:[^\\p{L}\\p{M}\\p{N}]+(?:the|a|an|of|and|to|in))*[^\\p{L}\\p{M}\\p{N}]+'), 'u').exec(flat);
      if (m) {
        const rest = flat.slice(m.index + m[0].length);
        const next = /^\s+([\p{L}\p{M}]+)/u.exec(rest)?.[1];
        if (next && !authorWords.has(next) && !NOISE.test(next) && !/^(by|read|narrated|written|unabridged|abridged|audiobook|audio|book|ebook|epub|mp3|m4b|the|a|an|of|and|to|in|on|for|with|from)$/.test(next)) return true;
      }
    }
    return false;
  }
  return true; // the words are there, but not together: another title
}


/**
 * A copy you have is this book: all the title's words are in its name and it isn't another
 * book borrowing them — "James Clear - Atomic Habits (2018) [MP3]" and "Atomic.Habits.MP3"
 * are "Atomic Habits"; "The Secret History" is not "The Secret". When both say an author,
 * the surname has to fit.
 */
export function sameBook(copy, title, author = '') {
  const t = mainTitle(title);
  const name = `${copy?.title || ''} ${copy?.rawName || ''}`;
  if (!words(t).length || !matches(t, name)) return false;
  const own = copy?.title || copy?.rawName || '';
  if (otherBook(own, t, author) && (!copy?.rawName || otherBook(copy.rawName, t, author))) return false;
  const sn = /^(anonymous|anon\.?|unknown|various|various authors|traditional)$/i.test(String(author).trim()) ? '' : surname(author); // no real author: the title decides
  return !sn || !copy?.author || words(`${copy.author} ${name}`).includes(sn);
}

/**
 * A phone book that is this book: its title (or folder name, after an author name in front)
 * starts with this book's main title — "12 Rules for Life An Antidote to Chaos" for
 * "12 Rules for Life", but not "Beyond Order: 12 More Rules for Life" — and the author fits.
 */
export function samePhoneBook(book, c) {
  const t = words(mainTitle(searchTitle(book.title)));
  if (!t.length) return false;
  const aw = new Set(words(`${book.author || ''} ${c.author || ''}`));
  const starts = (text) => {
    const x = words(searchTitle(text));
    while (x.length && aw.has(x[0]) && x[0] !== t[0]) x.shift();
    return t.every((w, i) => x[i] === w);
  };
  if (!starts(c.title) && !starts(c.rawName || '')) return false;
  const s = surname(book.author);
  return !s || !c.author || words(`${c.author} ${c.rawName || ''}`).includes(s);
}

/**
 * Unrated copycats ("12 Rules for Life In English" by someone else) go below the real, rated
 * book whose title they borrow. New releases without ratings keep their place.
 */
const normTitle = (t) => String(t || '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
export function sinkCopycats(list) {
  const rated = list.filter((b) => b.rating > 0).map((b) => ({ t: normTitle(b.title), a: String(b.author || '').toLowerCase() }));
  const copy = (b) => !(b.rating > 0) && rated.some((r) => r.t.length > 3 && ` ${normTitle(b.title)} `.includes(` ${r.t} `) && !String(b.author || '').toLowerCase().includes(r.a.split(',')[0].trim()));
  return [...list.filter((b) => !copy(b)), ...list.filter(copy)];
}

/**
 * This Audiobookshelf book is the same book as the one asked for (or the torrent): every word of
 * its title in the asked-for title / torrent name, plus the author's first or last name unless the
 * title is long. A server title is also tried one part at a time around a dash ("Right Thing, Right
 * Now - Justice in an Unjust World": a subtitle the book asked for doesn't have) — but never a part
 * that is only the author's name: "Vesper Flights - Helen Macdonald" is not "H is for Hawk" by
 * Helen Macdonald.
 */
export function sameServerBook(a, text, hay = new Set(words(text)), askedAuthor = '') {
  if (a.kind === 'text') return false;
  const whole = mainTitle(a.title);
  const people = new Set(words(`${a.author || ''} ${askedAuthor || ''}`));
  const justNames = (p) => words(p).every((w) => people.has(w));
  const t = [whole, ...whole.split(/\s+[-–—|]\s+/)].find((p) => words(p).length >= (p === whole ? 1 : 2) && !(p !== whole && justNames(p)) && matches(p, text));
  if (!t) return false;
  const names = String(a.author || '').split(/,|&|\band\b/).flatMap((n) => {
    const w = words(n).filter((x) => x.length >= 3);
    return w.length ? [w[0], w[w.length - 1]] : [];
  });
  return names.some((n) => hay.has(n)) || (!names.length && words(t).length >= 2) || words(t).length >= 3;
}
