// Reading AudiobookBay's pages, the same way the sources worker does (workers/public-addons.js in
// Audiohub+), for when the phone searches it itself (sources/abbdirect.js). Pure: no network.

const TRACKERS = ['udp://tracker.opentrackr.org:1337/announce', 'udp://open.demonii.com:1337/announce', 'udp://tracker.torrent.eu.org:451/announce', 'udp://exodus.desync.com:6969/announce', 'udp://open.stealth.si:80/announce'];
export const magnetFor = (hash, name) => `magnet:?xt=urn:btih:${hash}&dn=${encodeURIComponent(name || '')}${TRACKERS.map((t) => `&tr=${encodeURIComponent(t)}`).join('')}`;

export const decode = (s) =>
  String(s || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function toBytes(num, unit) {
  const n = parseFloat(String(num).replace(',', '.'));
  if (!n) return 0;
  const u = String(unit || '').toUpperCase();
  const pow = u.startsWith('K') ? 1 : u.startsWith('M') ? 2 : u.startsWith('G') ? 3 : u.startsWith('T') ? 4 : 0;
  return Math.round(n * 1024 ** pow);
}

/** Is this AudiobookBay's own page (results or "nothing found"), not a bot check or a parked domain? */
export function abbAnswered(status, html) {
  if (status < 200 || status >= 300) return false;
  const t = String(html || '');
  if (/class="post"|postTitle|Nothing Found|No results/i.test(t)) return true;
  if (/cf-browser-verification|challenge-platform|Just a moment\.\.\.|domain (is )?for sale/i.test(t)) return false;
  return t.length > 1500 && /<html[\s>]/i.test(t) && /audiobook/i.test(t);
}

/** Its search page → [{ title, pageUrl, format, sizeBytes, date, language }]. */
export function abbParse(html, host) {
  return String(html || '')
    .split(/<div class="post"[^>]*>/)
    .slice(1)
    .map((p) => {
      const a = /class="postTitle"[\s\S]*?<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(p);
      if (!a) return null;
      const info = decode(p);
      const size = /File Size:\s*([\d.,]+)\s*([KMGT]?B)s?/i.exec(info);
      return {
        title: decode(a[2]),
        pageUrl: new URL(a[1], `https://${host}/`).href,
        format: (/Format:\s*([^\s/]+)/i.exec(info) || [])[1] || '',
        sizeBytes: size ? toBytes(size[1], size[2]) : 0,
        date: (/Posted:\s*([0-9]{1,2} [A-Za-z]{3} [0-9]{4})/i.exec(info) || [])[1] || '',
        language: (/Language:\s*([A-Z][a-z]+)/.exec(info) || [])[1] || '',
      };
    })
    .filter(Boolean);
}

/** A book's page → its torrent's info hash (lower case), or ''. */
export function abbHash(html) {
  const h = String(html || '');
  return ((/Info Hash:?\s*<\/td>\s*<td[^>]*>\s*([0-9a-f]{40})/i.exec(h) || /\b([0-9a-f]{40})\b/i.exec(h.split('Info Hash')[1] || '') || [])[1] || '').toLowerCase();
}
