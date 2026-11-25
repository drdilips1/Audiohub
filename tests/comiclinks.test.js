// Download options for a comic release (GetComics through a source addon's server).
import { describe, it, expect } from 'vitest';
import { downloadLinks } from '../src/lib/comiclinks.js';

describe('downloadLinks', () => {
  it('reads the Audiohub Comics worker answer (GetComics): links with label, host, url, direct_file', () => {
    const got = downloadLinks({ success: true, provider_name: 'GetComics', links: [
      { label: 'DOWNLOAD NOW', host: 'getcomics.org', url: 'https://getcomics.org/dlds/abc', direct_file: false },
      { label: 'MEGA', host: 'mega.nz', url: 'https://mega.nz/file/x', direct_file: false },
      { label: 'Main', host: 'dl.example.org', url: 'https://dl.example.org/get?id=1', direct_file: true },
    ] });
    expect(got.map((l) => [l.label, l.host, l.direct])).toEqual([['DOWNLOAD NOW', 'getcomics.org', false], ['MEGA', 'mega.nz', false], ['Main', 'dl.example.org', true]]);
  });
  it('reads { links: [...] } with labels and hosts, marks direct files', () => {
    const got = downloadLinks({ links: [
      { label: 'Main server', url: 'https://cdn.example.org/Batman%20001.cbz' },
      { name: 'Mediafire', link: 'https://www.mediafire.com/file/abc/Batman.cbr/file', host: 'Mediafire' },
    ] });
    expect(got).toEqual([
      { url: 'https://cdn.example.org/Batman%20001.cbz', label: 'Main server', host: 'cdn.example.org', type: 'CBZ', direct: true },
      { url: 'https://www.mediafire.com/file/abc/Batman.cbr/file', label: 'Mediafire', host: 'Mediafire', type: '', direct: false },
    ]);
  });
  it('a plain array of addresses, relative ones against the server, no duplicates', () => {
    const got = downloadLinks(['/dl/1.pdf', 'https://x.org/page', 'https://x.org/page'], 'https://worker.example.dev/api/getcomics/downloads');
    expect(got.map((l) => l.url)).toEqual(['https://worker.example.dev/dl/1.pdf', 'https://x.org/page']);
    expect(got[0].direct).toBe(true);
  });
  it('drops anything that is not a web link, and an answer with no list', () => {
    expect(downloadLinks({ downloads: [{ url: 'javascript:alert(1)' }, { url: 'magnet:?xt=1' }, {}, null] })).toEqual([]);
    expect(downloadLinks({ error: 'not found' })).toEqual([]);
    expect(downloadLinks(null)).toEqual([]);
  });
});
