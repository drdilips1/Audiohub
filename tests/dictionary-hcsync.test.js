import { describe, it, expect } from 'vitest';
import { cleanWord, readEntries } from '../src/lib/dictionary.js';
import { due, syncable } from '../src/lib/hcsync.js';

describe('dictionary', () => {
  it('cleans the selected word', () => {
    expect(cleanWord('“Serendipity,”')).toBe('Serendipity');
    expect(cleanWord('(ephemeral).')).toBe('ephemeral');
    expect(cleanWord("dog's")).toBe('dog');
    expect(cleanWord("Gatsby's")).toBe('Gatsby');
  });
  it('reads Wiktionary, wanted language first, HTML stripped', () => {
    const json = {
      fr: [{ partOfSpeech: 'Noun', language: 'French', definitions: [{ definition: 'chat' }] }],
      en: [
        { partOfSpeech: 'Adjective', language: 'English', definitions: [{ definition: 'Lasting a <b>short</b> time.', examples: ['an <i>ephemeral</i> joy'] }, { definition: '' }] },
      ],
    };
    const r = readEntries(json, 'en');
    expect(r[0]).toEqual({ language: 'English', pos: 'Adjective', defs: [{ text: 'Lasting a short time.', example: 'an ephemeral joy' }] });
    expect(r[1].language).toBe('French');
    expect(readEntries(json, 'fr')[0].language).toBe('French');
    expect(readEntries(null)).toEqual([]);
  });
});

describe('Hardcover sync', () => {
  const now = 1e12;
  it('sends a started book, then every 5 % at most each 10 minutes, and the finish once', () => {
    expect(due({ percent: 0.2 }, undefined, now)).toBe(true);
    expect(due({ percent: 0.005 }, undefined, now)).toBe(false);
    expect(due({ percent: 0.23 }, { pct: 0.2, at: now - 20 * 60e3 }, now)).toBe(false);
    expect(due({ percent: 0.26 }, { pct: 0.2, at: now - 5 * 60e3 }, now)).toBe(false);
    expect(due({ percent: 0.26 }, { pct: 0.2, at: now - 11 * 60e3 }, now)).toBe(true);
    expect(due({ finished: true }, { pct: 0.9, at: now }, now)).toBe(true);
    expect(due({ finished: true }, { pct: 1, finished: true, at: 0 }, now)).toBe(false);
  });
  it('books only', () => {
    expect(syncable('ab:1', { book: { title: 'Dune' }, kind: 'text' })).toBe(true);
    expect(syncable('pe:1', { book: { title: 'Episode' } })).toBe(false);
    expect(syncable('cx:1', { book: { title: 'Saga' }, kind: 'comic' })).toBe(false);
    expect(syncable('ab:2', { book: {} })).toBe(false);
  });
});

describe('dictionary pointers', () => {
  it('marks meanings that only point at another word', async () => {
    const { readEntries } = await import('../src/lib/dictionary.js');
    const [e] = readEntries({ en: [{ partOfSpeech: 'Noun', language: 'English', definitions: [{ definition: 'The state of being <a rel="mw:WikiLink" href="/wiki/interdependent" title="interdependent">interdependent</a>.' }, { definition: 'A <a href="/wiki/mutual">mutual</a> reliance between things.' }] }] });
    expect(e.defs[0].ref).toBe('interdependent');
    expect(e.defs[1].ref).toBeUndefined();
  });
});
