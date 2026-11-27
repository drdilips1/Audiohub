import { describe, it, expect, vi } from 'vitest';
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'web', isPluginAvailable: () => false, convertFileSrc: (u) => u }, registerPlugin: () => ({}) }));
import { folderFor, fileName, mimeOf } from '../src/lib/sharedfiles.js';

describe('comics and ebooks in Downloads/Audiohub', () => {
  it('comics in Comics, the rest in Ebooks', () => {
    expect(folderFor('CBZ')).toBe('Audiohub/Comics');
    expect(folderFor('cbr')).toBe('Audiohub/Comics');
    expect(folderFor('EPUB')).toBe('Audiohub/Ebooks');
    expect(folderFor('PDF')).toBe('Audiohub/Ebooks');
  });
  it('names a person can find, safe for any phone', () => {
    expect(fileName({ title: 'Sapiens: A Brief History', author: 'Yuval Noah Harari' }, 'EPUB')).toBe('Sapiens A Brief History - Yuval Noah Harari.epub');
    expect(fileName({ title: 'Batman #12 (2026)', author: 'DC' }, 'CBZ')).toBe('Batman #12 (2026).cbz');
    expect(fileName({}, 'PDF')).toBe('Book.pdf');
    expect(mimeOf('cbr')).toBe('application/vnd.comicbook-rar');
  });
});
