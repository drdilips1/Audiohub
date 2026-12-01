import { describe, it, expect } from 'vitest';
import { parsePropfind, groupBooks } from '../src/lib/clouddrive-core.js';

const xml = `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">
<d:response><d:href>/remote.php/dav/files/me/Audiobooks/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
<d:response><d:href>/remote.php/dav/files/me/Audiobooks/Sapiens%20-%20Harari/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
<d:response><d:href>/remote.php/dav/files/me/Audiobooks/Dune.m4b</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>4096</d:getcontentlength></d:prop></d:propstat></d:response>
<d:response><d:href>/remote.php/dav/files/me/Audiobooks/.hidden</d:href><d:propstat><d:prop><d:resourcetype/></d:prop></d:propstat></d:response>
</d:multistatus>`;

describe('WebDAV folder listing', () => {
  it('lists folders and files, not the folder itself or hidden files', () => {
    const list = parsePropfind(xml, 'https://cloud.example.com/remote.php/dav/files/me/Audiobooks/');
    expect(list).toEqual([
      { url: 'https://cloud.example.com/remote.php/dav/files/me/Audiobooks/Sapiens%20-%20Harari/', name: 'Sapiens - Harari', dir: true, size: 0 },
      { url: 'https://cloud.example.com/remote.php/dav/files/me/Audiobooks/Dune.m4b', name: 'Dune.m4b', dir: false, size: 4096 },
    ]);
  });
});

describe('files into books', () => {
  it('a folder of parts is one book; disc folders join their parent; ebooks apart', () => {
    const books = groupBooks(
      [
        { id: 'a/2.mp3', name: '02.mp3', folder: 'a', folderName: 'Sapiens', size: 2 },
        { id: 'a/1.mp3', name: '01.mp3', folder: 'a', folderName: 'Sapiens', size: 1 },
        { id: 'b/cd1/1.mp3', name: '01.mp3', folder: 'b/cd1', folderName: 'CD 1', parent: 'b', parentName: 'Dune', size: 1 },
        { id: 'b/cd2/1.mp3', name: '01.mp3', folder: 'b/cd2', folderName: 'CD 2', parent: 'b', parentName: 'Dune', size: 1 },
        { id: 'c/x.epub', name: 'Educated.epub', folder: 'c', folderName: 'Books' },
        { id: 'c/cover.jpg', name: 'cover.jpg', folder: 'c', folderName: 'Books' },
      ],
      'wd'
    );
    expect(books.map((b) => `${b.kind}:${b.title}:${b.parts || ''}`)).toEqual(['audio:Dune:2', 'text:Educated:', 'audio:Sapiens:2']);
    expect(books.find((b) => b.title === 'Sapiens').files.map((f) => f.name)).toEqual(['01.mp3', '02.mp3']);
    expect(books.find((b) => b.title === 'Dune').files.map((f) => f.disc)).toEqual(['CD 1', 'CD 2']);
  });
});
