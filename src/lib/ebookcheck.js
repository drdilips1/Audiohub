// Is a downloaded ebook really this audiobook's book? Its own details (the EPUB's OPF:
// title, authors, ISBNs) are compared with the audiobook's after the download, so a file
// named like the book but holding another one (a summary, a workbook, another book of the
// series, another author's book of the same name) is turned down before it is linked.
import { mainTitle, matches, otherBook, surname, words } from './match.js';

// Titles that say nothing about the book: unknown details, converter leftovers, file names.
const JUNK = /^(unknown|untitled|no title|title|book|ebook|document|microsoft word\b.*|.*\.(docx?|rtf|txt|html?|pdf|epub))$/i;
const meaningful = (t) => {
  const s = String(t || '').trim();
  return s && !JUNK.test(s) && words(s).some((w) => !/^\d+$/.test(w)) ? s : '';
};

/** The ISBNs (13 or 10 characters, digits only) in some text. */
export function isbnsIn(text) {
  const out = new Set();
  for (const m of String(text || '').matchAll(/(?:97[89][\s-]?)?\d(?:[\s-]?\d){8}[\s-]?[\dXx]/g)) {
    const d = m[0].replace(/[^\dXx]/g, '').toUpperCase();
    if (d.length === 13 || d.length === 10) out.add(d);
  }
  return [...out];
}

// ISBN-10 → ISBN-13, so either form of the same edition matches.
const to13 = (d) => {
  if (d.length !== 10) return d;
  const core = '978' + d.slice(0, 9);
  const sum = [...core].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0);
  return core + ((10 - (sum % 10)) % 10);
};

/**
 * { ok, why }: `meta` is the ebook's own { title, author, creators, isbns }, `book` the
 * audiobook. Turned down only on a clear mismatch — details the ebook doesn't have (or
 * that are junk) never count against it, and the same ISBN is always a match.
 */
export function ebookFits(meta, book) {
  if (!meta || !book) return { ok: true };
  const mine = isbnsIn([book.isbn, book.isbn13, ...(book.isbns || [])].filter(Boolean).join(' ')).map(to13);
  const theirs = (meta.isbns || []).map(to13);
  if (mine.length && theirs.some((d) => mine.includes(d))) return { ok: true };

  const want = mainTitle(book.title || '');
  // A series number in front ("Harry Potter 4 - Harry Potter and the Goblet of Fire",
  // "Discworld #3: Equal Rites") is left off — it's the same book (1 Dec, iPhone).
  const got = meaningful(String(meta.title || '').replace(/^.{2,40}?\s*(?:#|book\s*|vol\.?\s*|no\.?\s*)?\d+(?:\.\d+)?\s*[-–—:]\s+(?=\S.{3,})/i, '')) || meaningful(meta.title);
  // The ebook's title has the audiobook's ("Atomic Habits: An Easy & Proven Way…"), or the
  // other way round ("Book 1" left off the ebook) — but not another book borrowing the words
  // ("Summary of Atomic Habits", "Dune Messiah" for "Dune").
  const titleOk =
    !got ||
    !words(want).length ||
    (matches(want, got) && !otherBook(got, want, book.author)) ||
    (matches(mainTitle(got), book.title) && !otherBook(book.title, mainTitle(got), book.author));

  const theirAuthors = [meta.creators, meta.author].filter(Boolean).join(' ; ');
  const sn = surname(book.author);
  const authorOk = !sn || !theirAuthors.trim() || words(theirAuthors).includes(sn) || words(book.author).includes(surname(theirAuthors));

  // A short form of the title that ends the long one ("Goblet of Fire" for "Harry Potter and the
  // Goblet of Fire"), by the same author: the same book. ("Dune" for "Dune Messiah" starts it, and
  // "Summary of Atomic Habits" has another author: both still turned down.)
  const tail = (long, short) => {
    const L = words(mainTitle(long));
    const S = words(mainTitle(short));
    return S.length >= 2 && S.length < L.length && S.join(' ') === L.slice(L.length - S.length).join(' ');
  };
  const shortOk = !!got && !!sn && !!theirAuthors.trim() && authorOk && (tail(want, got) || tail(got, want));
  if ((titleOk || shortOk) && authorOk) return { ok: true };
  const said = `“${got || 'no title'}”${theirAuthors.trim() ? ` by ${String(meta.author || theirAuthors).trim()}` : ''}`;
  return { ok: false, why: `This ebook is ${said}, not “${want}”${book.author ? ` by ${book.author}` : ''}` };
}
