import { describe, it, expect } from 'vitest';
import { appMagnet, offerTorrentApp, withTrackers } from '../src/lib/magnet.js';

const HASH = 'c9e15763f722f23e98a29decdfae341b98d53056';

describe('Open in your torrent app (issue #13)', () => {
  it('shows only when nothing else can fetch the torrent', () => {
    expect(offerTorrentApp({ hasMagnet: true, providers: [], home: false })).toBe(true);
    expect(offerTorrentApp({ hasMagnet: true, providers: ['torbox'], home: false })).toBe(false);
    expect(offerTorrentApp({ hasMagnet: true, providers: [], home: true })).toBe(false);
    expect(offerTorrentApp({ hasMagnet: false, providers: [], home: false })).toBe(false);
  });
  it('uses the result’s magnet, or makes one from its hash with the name and trackers', () => {
    expect(appMagnet({ magnet: `magnet:?xt=urn:btih:${HASH}` })).toMatch(new RegExp(`^magnet:\\?xt=urn:btih:${HASH}&tr=`));
    const made = appMagnet({ hash: HASH.toUpperCase(), name: 'Project Hail Mary' });
    expect(made).toMatch(new RegExp(`^magnet:\\?xt=urn:btih:${HASH}&dn=Project%20Hail%20Mary&tr=`));
    expect(appMagnet({ hash: 'not-a-hash' })).toBe('');
    expect(appMagnet({ magnet: 'javascript:alert(1)' })).toBe('');
  });
  it('adds no tracker twice', () => {
    const once = withTrackers(`magnet:?xt=urn:btih:${HASH}`);
    expect(withTrackers(once)).toBe(once);
  });
});

import { findDownloaded } from '../src/lib/magnet.js';
import { samePhoneBook } from '../src/lib/match.js';

describe('finding what your torrent app downloaded', () => {
  const books = [
    { uid: 'loc:1', kind: 'audio', title: 'Beyond Order', author: 'Jordan B. Peterson', rawName: 'Jordan Peterson - Beyond Order 12 More Rules for Life' },
    { uid: 'loc:2', kind: 'text', title: 'Project Hail Mary', author: 'Andy Weir' },
    { uid: 'loc:3', kind: 'audio', title: 'Project Hail Mary', author: 'Andy Weir', rawName: 'Andy Weir - Project Hail Mary (2021) [m4b]' },
    { uid: 'loc:4', kind: 'audio', title: 'Harry Potter 1', author: '', rawName: 'HP1 Stephen Fry Full' },
  ];
  it('finds the same audiobook, not the ebook of it', () => {
    expect(findDownloaded({ bookTitle: 'Project Hail Mary', author: 'Andy Weir' }, books, samePhoneBook)?.uid).toBe('loc:3');
  });
  it('finds the ebook when you asked to read it', () => {
    expect(findDownloaded({ bookTitle: 'Project Hail Mary', author: 'Andy Weir', kind: 'text' }, books, samePhoneBook)?.uid).toBe('loc:2');
  });
  it('finds a folder named like the torrent', () => {
    expect(findDownloaded({ title: 'HP1 Stephen Fry Full', rawName: 'HP1 Stephen Fry Full' }, books, samePhoneBook)?.uid).toBe('loc:4');
  });
  it("doesn't take a different book with a similar title", () => {
    expect(findDownloaded({ bookTitle: '12 Rules for Life', author: 'Jordan B. Peterson' }, books, samePhoneBook)).toBe(null);
  });
});

import { downloadProgress } from '../src/lib/magnet.js';

describe('the download progress shown for your torrent app', () => {
  it('follows the share of the file that has arrived, 100% only when complete', () => {
    expect(downloadProgress({ fraction: 0.42 }).pct).toBeCloseTo(0.42);
    expect(downloadProgress({ fraction: 1, complete: false }).pct).toBe(0.99);
    expect(downloadProgress({ fraction: 1, complete: true })).toEqual({ pct: 1, complete: true });
  });
  it("isn't complete when the copy is smaller than the result said", () => {
    const p = downloadProgress({ fraction: 1, complete: true }, 100e6, 200e6);
    expect(p.complete).toBe(false);
    expect(p.pct).toBeCloseTo(0.5);
  });
});
