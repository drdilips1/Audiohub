// "Title by Author" file names (a TorBox copy named "Hero by Rhonda Byrne").
import { describe, it, expect } from 'vitest';
import { splitAuthor } from '../src/sources/debrid.js';
import { sameBook } from '../src/sources/sourceaddons.js';

describe('Title by Author', () => {
  it('splits the name', () => {
    expect(splitAuthor('Hero by Rhonda Byrne')).toEqual({ author: 'Rhonda Byrne', title: 'Hero' });
    expect(splitAuthor('Stand by me')).toEqual({ author: '', title: 'Stand by me' });
  });
  it('finds the right copy, not the other heroes', () => {
    const list = [{ title: 'Hero by Rhonda Byrne' }, { title: 'The Hero with a Thousand Faces - Joseph Campbell' }, { title: 'The Hero of Ages: Mistborn 3' }];
    const out = sameBook(list, 'Hero by Rhonda Byrne', 'Rhonda Byrne');
    expect(out.map((r) => !!r.loose)).toEqual([false, true, true]);
  });
});
