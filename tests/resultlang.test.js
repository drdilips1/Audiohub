// The language chips above Sources: each result's language from what it says, its name or its script.
import { describe, it, expect } from 'vitest';
import { resultLang } from '../src/lib/booklang.js';

const l = (title, language) => resultLang({ title, language });
describe('resultLang', () => {
  it('reads what the source says', () => {
    expect(l('Dune', 'German')).toBe('de');
    expect(l('Dune', 'English [en]')).toBe('en');
  });
  it('reads words, bracket tags and scripts in the name', () => {
    expect(l('Der Schwarm Hörbuch ungekürzt')).toBe('de');
    expect(l('Dune [GER] m4b')).toBe('de');
    expect(l('Dune Livre audio')).toBe('fr');
    expect(l('Kirja äänikirja')).toBe('fi');
    expect(l('Мастер и Маргарита')).toBe('ru');
  });
  it('is English when nothing tells, and names are not codes', () => {
    expect(l('Dan Brown - Inferno')).toBe('en');
    expect(l('Frank Herbert - Dune')).toBe('en');
  });
});
