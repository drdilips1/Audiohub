import { describe, it, expect } from 'vitest';
import { parseOpds, searchUrl, searchTemplate, authHeader } from '../src/lib/opds.js';

const FEED = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:opds="http://opds-spec.org/2010/catalog">
  <title>Calibre-Web</title>
  <link rel="next" href="/opds/new?offset=30" type="application/atom+xml;profile=opds-catalog"/>
  <link rel="search" href="/opds/osd" type="application/opensearchdescription+xml"/>
  <entry>
    <title>Recently added</title><id>urn:new</id>
    <link rel="subsection" href="/opds/new" type="application/atom+xml;profile=opds-catalog;kind=acquisition"/>
  </entry>
  <entry>
    <title>Sapiens: A Brief History of Humankind</title><id>urn:uuid:1</id>
    <author><name>Yuval Noah Harari</name></author>
    <summary>From a renowned historian &amp; thinker.</summary>
    <link rel="http://opds-spec.org/image" href="/opds/cover/1"/>
    <link rel="http://opds-spec.org/acquisition" href="/opds/download/1/mobi" type="application/x-mobipocket-ebook"/>
    <link rel="http://opds-spec.org/acquisition" href="/opds/download/1/epub" type="application/epub+zip"/>
  </entry>
</feed>`;

describe('OPDS catalogs', () => {
  const page = parseOpds(FEED, 'http://192.168.1.5:8083/opds');
  it('reads folders and books, with links made absolute', () => {
    expect(page.title).toBe('Calibre-Web');
    expect(page.entries[0]).toMatchObject({ kind: 'nav', title: 'Recently added', url: 'http://192.168.1.5:8083/opds/new' });
    const b = page.entries[1];
    expect(b).toMatchObject({ kind: 'book', title: 'Sapiens: A Brief History of Humankind', author: 'Yuval Noah Harari', summary: 'From a renowned historian & thinker.', cover: 'http://192.168.1.5:8083/opds/cover/1' });
  });
  it('picks the EPUB to read, and names the other formats', () => {
    expect(page.entries[1].file).toEqual({ url: 'http://192.168.1.5:8083/opds/download/1/epub', format: 'EPUB' });
    expect(page.entries[1].other).toEqual(['MOBI']);
  });
  it('finds the next page and search', () => {
    expect(page.next).toBe('http://192.168.1.5:8083/opds/new?offset=30');
    expect(page.search.url).toBe('http://192.168.1.5:8083/opds/osd');
  });
  it('reads OPDS 2 (JSON) too', () => {
    const p = parseOpds(JSON.stringify({ metadata: { title: 'Komga' }, navigation: [{ title: 'Libraries', href: '/opds/v2/libraries' }], publications: [{ metadata: { title: 'Dune', author: [{ name: 'Frank Herbert' }] }, links: [{ rel: 'http://opds-spec.org/acquisition', href: '/b/1/file', type: 'application/epub+zip' }], images: [{ href: '/b/1/thumb' }] }] }), 'https://komga.home/opds/v2/catalog');
    expect(p.entries[0]).toMatchObject({ kind: 'nav', url: 'https://komga.home/opds/v2/libraries' });
    expect(p.entries[1]).toMatchObject({ kind: 'book', title: 'Dune', author: 'Frank Herbert', file: { url: 'https://komga.home/b/1/file', format: 'EPUB' } });
  });
  it('builds a search address', () => {
    expect(searchUrl('http://h/opds/search/{searchTerms}', 'dune messiah')).toBe('http://h/opds/search/dune%20messiah');
    expect(searchTemplate('<OpenSearchDescription><Url type="application/atom+xml" template="/opds/search?q={searchTerms}"/></OpenSearchDescription>', 'http://h/opds/osd')).toBe('http://h/opds/search?q={searchTerms}');
  });
  it('signs in with a user name when there is one', () => {
    expect(authHeader({ user: 'me', pass: 'pw' })).toEqual({ Authorization: 'Basic bWU6cHc=' });
    expect(authHeader({})).toBeUndefined();
  });
});
