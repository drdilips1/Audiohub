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

import { isOpds, opdsGuesses } from '../src/lib/opds.js';
describe('finding the catalog', () => {
  it("a web page isn't a catalog; a feed or OPDS 2 JSON is", () => {
    expect(isOpds('<!DOCTYPE html><html><head><title>calibre</title></head></html>')).toBe(false);
    expect(isOpds('<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>calibre</title></feed>')).toBe(true);
    expect(isOpds('{"metadata":{"title":"x"},"navigation":[]}')).toBe(true);
    expect(isOpds('{"hello":1}')).toBe(false);
  });
  it("tries Calibre's /opds when you give the server's web address", () => {
    const g = opdsGuesses('http://65.90.11.61:8080');
    expect(g[0]).toBe('http://65.90.11.61:8080/');
    expect(g).toContain('http://65.90.11.61:8080/opds');
    expect(opdsGuesses('65.90.11.61:8080/opds')[0]).toBe('http://65.90.11.61:8080/opds');
  });
});

describe("Calibre's own content server", () => {
  const feed = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>By Newest</title>
<entry><title>Annihilation</title><author><name>J.N. Chaney</name></author><id>urn:uuid:1</id>
<link type="application/epub+zip" href="/get/epub/12/calibre" rel="http://opds-spec.org/acquisition"/>
<link type="image/jpeg" href="/get/cover/12/calibre" rel="http://opds-spec.org/cover"/>
<link type="image/jpeg" href="/get/thumb/12/calibre" rel="http://opds-spec.org/thumbnail"/></entry></feed>`;
  it('finds its covers and the EPUB', () => {
    const [b] = parseOpds(feed, 'http://65.90.11.61:8080/opds/navcatalog/4f').entries;
    expect(b.cover).toBe('http://65.90.11.61:8080/get/cover/12/calibre');
    expect(b.file).toEqual({ url: 'http://65.90.11.61:8080/get/epub/12/calibre', format: 'EPUB' });
  });
});

import { isCloudEbook } from '../src/lib/epub.js';
describe('a catalog book opens as an ebook download', () => {
  it('is counted as a downloadable ebook (it used to open as a Gutenberg text: blank)', () => {
    expect(isCloudEbook({ uid: 'opds:abc', ebookUrl: 'http://x/get/epub/1/lib' })).toBe(true);
    expect(isCloudEbook({ uid: 'opds:abc' })).toBe(false);
    expect(isCloudEbook({ uid: 'gb:123' })).toBe(false);
  });
});
