import { describe, it, expect } from 'vitest';
import { mergeMeta, librivoxReaders } from '../src/lib/mergemeta.js';

const audible = { narrator: 'Joe Mantegna', runtime: 4320, year: '2006', publisher: 'Audible Studios', cover: 'a.jpg', description: 'All managers…', source: 'Audible' };

describe("a recording keeps its own details", () => {
  it("LibriVox doesn't take another edition's narrator, length, year or publisher", () => {
    const m = mergeMeta({ source: 'lv', title: 'The Art of War', author: 'Sun Tzu', duration: 5000, narrator: 'Moira Fogarty' }, audible);
    expect(m.narrator).toBe('Moira Fogarty');
    expect(m.duration).toBe(5000);
    expect(m.year).toBe('');
    expect(m.publisher).toBe('');
    expect(m.cover).toBe('a.jpg'); // the picture and description still help
  });
  it('an unknown LibriVox length stays unknown rather than borrowing Audible’s', () => {
    expect(mergeMeta({ source: 'lv', title: 'X' }, audible).duration).toBe(0);
    expect(mergeMeta({ source: 'lv', title: 'X' }, audible).narrator).toBe('');
  });
  it('a cloud or other copy still gets the looked-up details', () => {
    const m = mergeMeta({ source: 'tb', title: 'art of war m4b' }, { ...audible, title: 'The Art of War', author: 'Sun Tzu' });
    expect(m.narrator).toBe('Joe Mantegna');
    expect(m.title).toBe('The Art of War');
    expect(m.duration).toBe(4320);
  });
});

describe('LibriVox readers', () => {
  it('names one to three readers, else says volunteers', () => {
    expect(librivoxReaders([{ readers: [{ display_name: 'Moira Fogarty' }] }, { readers: [{ display_name: 'Moira Fogarty' }] }])).toBe('Moira Fogarty');
    expect(librivoxReaders([1, 2, 3, 4].map((i) => ({ readers: [{ display_name: 'R' + i }] })))).toBe('LibriVox volunteers');
    expect(librivoxReaders([])).toBe('');
  });
});
