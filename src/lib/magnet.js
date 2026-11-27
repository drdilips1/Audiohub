// Magnet links for torrent apps: the public trackers that help a bare link find people to
// download from, and when a result offers "Open in your torrent app" (issue #13: no TorBox
// or Real-Debrid set up, and no home server either).

// Well-known public trackers. A magnet with only an info-hash makes a torrent app hunt for
// peers through DHT alone, which often leaves it stuck at "Downloading metadata"; trackers
// let it find peers straight away.
export const TRACKERS = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://exodus.desync.com:6969/announce',
  'udp://open.demonii.com:1337/announce',
  'udp://explodie.org:6969/announce',
  'udp://tracker.dler.org:6969/announce',
  'udp://tracker.openbittorrent.com:6969/announce',
  'udp://tracker.tiny-vps.com:6969/announce',
  'https://tracker.tamersunion.org:443/announce',
  'http://tracker.opentrackr.org:1337/announce',
];
export function withTrackers(magnet) {
  const have = new Set([...String(magnet).matchAll(/[?&]tr=([^&]+)/g)].map((m) => decodeURIComponent(m[1])));
  const extra = TRACKERS.filter((t) => !have.has(t)).map((t) => '&tr=' + encodeURIComponent(t)).join('');
  return magnet + extra;
}

/**
 * The link a torrent app opens for a result: its own magnet, or one made from its info-hash
 * with the name ("Project Hail Mary") and trackers. '' when there's neither.
 */
export function appMagnet({ magnet = '', hash = '', name = '' } = {}) {
  if (/^magnet:\?/i.test(magnet)) return withTrackers(magnet);
  const h = String(hash || '').trim();
  if (!/^([a-f0-9]{40}|[a-z2-7]{32})$/i.test(h)) return '';
  return withTrackers(`magnet:?xt=urn:btih:${h.toLowerCase()}${name ? `&dn=${encodeURIComponent(name)}` : ''}`);
}

/**
 * Offer "Open in your torrent app" only when nothing else can fetch the torrent for you:
 * no TorBox / Real-Debrid (or other cloud) connected and no home server. With one of those
 * set up, they're the better way (no torrenting from the phone itself).
 */
export const offerTorrentApp = ({ hasMagnet = false, providers = [], home = false } = {}) => hasMagnet && !providers.length && !home;

/**
 * The book your torrent app finished, among the books in your phone folders: the same book
 * (title and author fit, as for phone copies — "Project Hail Mary" finds "Andy Weir - Project
 * Hail Mary (2021) [m4b]"), or the folder named like the torrent ("rawName"). An audiobook when
 * waiting to play one, an ebook (EPUB / PDF / comic) when waiting to read one. null until it's there.
 */
export function findDownloaded(entry, books, samePhoneBook) {
  const norm = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/\.[a-z0-9]{2,4}$/, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const raw = norm(entry.rawName);
  const want = { title: entry.bookTitle || entry.title, author: entry.author || '' };
  return (
    (books || []).find((b) => {
      if (!b || (entry.kind === 'text') !== (b.kind === 'text')) return false;
      if (raw && raw.length > 5 && [b.rawName, b.folderName, b.title, b.ebookName].some((n) => norm(n) === raw)) return true;
      return samePhoneBook(want, b);
    }) || null
  );
}

/**
 * How far a download in your torrent app has got, from the phone's look at its files
 * ({ complete, fraction } — the share of sampled blocks that have arrived), the files' size on the
 * phone and the size the search result gave. Never 100% until it's really complete (a sample can
 * miss a gap), and a copy smaller than the result said isn't complete.
 */
export function downloadProgress(look, haveSize = 0, wantSize = 0) {
  const short = wantSize > 0 && haveSize > 0 && haveSize < wantSize * 0.95;
  const pct = Math.max(0, Math.min(1, Number(look?.fraction) || 0)) * (short ? haveSize / wantSize : 1);
  const complete = !!look?.complete && !short;
  return { pct: complete ? 1 : Math.min(pct, 0.99), complete };
}
