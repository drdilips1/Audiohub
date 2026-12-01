import { describe, it, expect } from 'vitest';
import { langFits, bookLang } from '../src/lib/booklang.js';

describe('ebook language for an audiobook', () => {
  it('keeps English and unmarked results for an English book, drops other languages', () => {
    expect(langFits('English [en]', 'en')).toBe(true);
    expect(langFits('', 'en')).toBe(true);
    expect(langFits('Italian [it]', 'en')).toBe(false);
    expect(langFits('it', 'en')).toBe(false);
    expect(langFits('German', 'en')).toBe(false);
    expect(langFits('English, Spanish', 'en')).toBe(true);
  });
  it('Devanagari titles are Hindi', () => {
    expect(bookLang({ title: 'गोदान' })).toBe('hi');
    expect(bookLang({ title: 'Misbehaving' })).toBe('en');
  });
});
