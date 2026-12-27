import { describe, it, expect } from 'vitest';
import { bookPath, splitHeading, mediaUrl, sameBook } from '../src/sources/wpaudio.js';

const B = 'https://fulllengthaudiobooks.com';
describe('free audiobook sites', () => {
  it('book paths only on the site', () => {
    expect(bookPath('https://fulllengthaudiobooks.com/range-audiobook/', B)).toBe('/range-audiobook/');
    expect(bookPath('/range-audiobook', B)).toBe('/range-audiobook/');
    expect(bookPath('https://evil.com/range-audiobook/', B)).toBe('');
    expect(bookPath('https://fulllengthaudiobooks.com/a/b/', B)).toBe('');
    expect(bookPath('https://fulllengthaudiobooks.com/x/?s=1', B)).toBe('');
  });
  it('splits Author – Title and drops "Audiobook Free"', () => {
    expect(splitHeading('David Epstein – Range Audiobook Free')).toEqual({ title: 'Range', author: 'David Epstein' });
    expect(splitHeading('Dune Audiobook')).toEqual({ title: 'Dune', author: '' });
    expect(splitHeading('Heretics of Dune Audiobook by Frank Herbert')).toEqual({ title: 'Heretics of Dune', author: 'Frank Herbert' });
    expect(splitHeading('Brian Herbert – Dreamer of Dune Audiobook')).toEqual({ title: 'Dreamer of Dune', author: 'Brian Herbert' });
  });
  it('MP3 parts from the site or its audio hosts, https, player counter dropped', () => {
    expect(mediaUrl('https://ipaudio6.com/wp-content/uploads/BOOKAUDIO/Range/01.mp3?_=1', B + '/range/', B)).toBe('https://ipaudio6.com/wp-content/uploads/BOOKAUDIO/Range/01.mp3');
    expect(mediaUrl('/wp-content/a.mp3?_=2&x=1', B + '/range/', B)).toBe(B + '/wp-content/a.mp3?x=1');
    expect(mediaUrl('https://ipaudio.club/wp-content/uploads/GOLN/Dune%20Messiah/01.mp3?_=1', B + '/x/', B)).toBe('https://ipaudio.club/wp-content/uploads/GOLN/Dune%20Messiah/01.mp3');
    expect(mediaUrl('https://other.com/a.mp3', B + '/range/', B)).toBe('');
    expect(mediaUrl('http://ipaudio6.com/a.mp3', B + '/range/', B)).toBe('');
    expect(mediaUrl('https://ipaudio6.com/a.m4b', B + '/range/', B)).toBe('');
  });
  it('same book only', () => {
    expect(sameBook({ title: 'Range', author: 'David Epstein' }, 'Range: Why Generalists Triumph', 'David Epstein')).toBe(true);
    expect(sameBook({ title: 'Range Rover Manual', author: '' }, 'Range', 'David Epstein')).toBe(false);
    expect(sameBook({ title: 'Range', author: 'Someone Else' }, 'Range', 'David Epstein')).toBe(false);
  });
});
