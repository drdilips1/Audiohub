// A book from your server, cloud or phone, under its catalogue name. Its own title is the file's
// or the server's ("Misbehaving - The Making of Behavorial Economics", misspelt), so ratings,
// the description, the Ask buttons and source matches found nothing — while the same book
// opened from Discover had all of them (user, 29 Nov). The details lookup (Audible, Apple…)
// gives the clean title; it's used only when it is plainly the same book.
import { mainTitle, matches } from './match.js';

const OWN = new Set(['abs', 'tb', 'rd', 'loc', 'ad', 'pm', 'dl', 'my', 'addon']);

/** { ...book, title, author } with the catalogue's title, or the book itself. */
export function catalogIdentity(book, meta) {
  if (!book || !meta?.title || !OWN.has(book.source) || book.kind === 'text') return book;
  const main = mainTitle(meta.title);
  if (!main || !matches(main, `${book.title || ''} ${book.rawName || ''}`)) return book;
  // A phone folder named after the series ("The Secret / Hero") looks like the author: the found
  // book of that series is still this one, by its real author (user, 1 Dec).
  const series = mainTitle(String(meta.series || '').replace(/\s*#.*$/, ''));
  const authorIsSeries = !!(book.author && series && matches(series, book.author) && matches(book.author, series));
  if (book.author && meta.author && !authorIsSeries && !matches(String(meta.author).split(',')[0].split(' ').pop(), book.author)) return book;
  return { ...book, title: meta.title, author: authorIsSeries ? meta.author : book.author || meta.author || '' };
}
