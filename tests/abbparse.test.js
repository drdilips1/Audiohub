import { describe, it, expect } from 'vitest';
import { abbAnswered, abbParse, abbHash, magnetFor } from '../src/lib/abbparse.js';

// The phone's own AudiobookBay search (when the worker can't reach it) reads its pages the same
// way the worker does.
const results = `<html><body>
<div class="post"><div class="postTitle"><h2><a href="/abss/dune-frank-herbert/" rel="bookmark">Dune &#8211; Frank Herbert</a></h2></div>
<div class="postContent"><p>Language: English</p><p>Posted: 17 Aug 2024 Format: M4B / Bitrate: 64 Kbps File Size: 1.02 GBs</p></div></div>
<div class="post"><div class="postTitle"><h2><a href="/abss/children-of-dune/">Children of Dune</a></h2></div>
<div class="postContent">Format: MP3 / File Size: 512.5 MBs</div></div>
</body></html>`;

describe('AudiobookBay from the phone', () => {
  it('reads the results page', () => {
    const list = abbParse(results, 'audiobookbay.lu');
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ title: 'Dune – Frank Herbert', pageUrl: 'https://audiobookbay.lu/abss/dune-frank-herbert/', format: 'M4B', language: 'English', date: '17 Aug 2024' });
    expect(list[0].sizeBytes).toBe(Math.round(1.02 * 1024 ** 3));
    expect(list[1].format).toBe('MP3');
  });
  it('knows its own page from a bot check', () => {
    expect(abbAnswered(200, results)).toBe(true);
    expect(abbAnswered(200, '<html><title>Just a moment...</title><div class="challenge-platform"></div></html>')).toBe(false);
    expect(abbAnswered(526, results)).toBe(false);
  });
  it('finds the info hash and makes a magnet', () => {
    const page = '<table><tr><td>Info Hash:</td><td>ABCDEF0123456789ABCDEF0123456789ABCDEF01</td></tr></table>';
    expect(abbHash(page)).toBe('abcdef0123456789abcdef0123456789abcdef01');
    expect(abbHash('<p>no hash here</p>')).toBe('');
    expect(magnetFor('abc', 'Dune')).toMatch(/^magnet:\?xt=urn:btih:abc&dn=Dune&tr=/);
  });
});
