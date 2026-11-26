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
