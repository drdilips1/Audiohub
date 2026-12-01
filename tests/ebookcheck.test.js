// The downloaded ebook's own details (OPF) against the audiobook: reject only clear mismatches.
import { describe, it, expect } from 'vitest';
import { ebookFits, isbnsIn } from '../src/lib/ebookcheck.js';

const ab = { title: 'Atomic Habits (Unabridged)', author: 'James Clear' };
const fits = (meta, book = ab) => ebookFits(meta, book).ok;

describe('ebookFits', () => {
  it('takes the book itself, with or without a subtitle, any author form', () => {
    expect(fits({ title: 'Atomic Habits: An Easy & Proven Way to Build Good Habits', author: 'Clear, James' })).toBe(true);
    expect(fits({ title: 'Atomic Habits', creators: 'James Clear' })).toBe(true);
    expect(fits({ title: "Harry Potter and the Philosopher's Stone", author: 'J.K. Rowling' }, { title: "Harry Potter and the Philosopher's Stone, Book 1", author: 'J. K. Rowling' })).toBe(true);
  });
  it('turns down summaries, other books and other authors', () => {
    const r = ebookFits({ title: 'Summary of Atomic Habits', author: 'QuickRead' }, ab);
    expect(r.ok).toBe(false);
    expect(r.why).toMatch(/Summary of Atomic Habits/);
    expect(fits({ title: 'Dune Messiah', author: 'Frank Herbert' }, { title: 'Dune', author: 'Frank Herbert' })).toBe(false);
    expect(fits({ title: 'Atomic Habits', author: 'Someone Else' })).toBe(false);
  });
  it('never counts missing or junk details against it', () => {
    expect(fits({ title: '', author: '' })).toBe(true);
    expect(fits({ title: 'Unknown', author: 'James Clear' })).toBe(true);
    expect(fits({ title: 'Microsoft Word - final draft.docx' })).toBe(true);
    expect(fits(null)).toBe(true);
  });
  it('the same ISBN always fits (10 or 13 digits)', () => {
    expect(fits({ title: 'Habitudes atomiques', author: 'X', isbns: ['0735211299'] }, { ...ab, isbn: '978-0-7352-1129-2' })).toBe(true);
  });
});

describe('isbnsIn', () => {
  it('finds ISBNs in dc:identifier text', () => {
    expect(isbnsIn('urn:isbn:978-0-7352-1129-2 uuid:1234')).toEqual(['9780735211292']);
    expect(isbnsIn('ISBN 0735211299')).toEqual(['0735211299']);
    expect(isbnsIn('calibre:42')).toEqual([]);
  });
});

describe('series prefixes and short titles (1 Dec)', () => {
  const hp = { title: 'Harry Potter and the Goblet of Fire (Full-Cast Edition)', author: 'J.K. Rowling' };
  it('accepts the same book with a series number in front or a short title', () => {
    expect(ebookFits({ title: 'Harry Potter 4 - Harry Potter and the Goblet of Fire', author: 'J. K. Rowling' }, hp).ok).toBe(true);
    expect(ebookFits({ title: 'Goblet of Fire', author: 'Rowling J K' }, hp).ok).toBe(true);
  });
  it('still turns down other books', () => {
    expect(ebookFits({ title: 'Harry Potter and the Chamber of Secrets', author: 'J.K. Rowling' }, hp).ok).toBe(false);
    expect(ebookFits({ title: 'Dune', author: 'Frank Herbert' }, { title: 'Dune Messiah', author: 'Frank Herbert' }).ok).toBe(false);
  });
});
