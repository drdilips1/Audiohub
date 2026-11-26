// Download options for a release page (e.g. a GetComics post), as a source addon's server lists
// them (`download_links_url` on a result → its own endpoint). The answer's shape isn't fixed, so
// this reads the common ones and keeps only real web links — never pretending a release page or
// a file host's page is the comic file itself.

const FILE = /\.(cbz|cbr|cb7|cbt|pdf|epub|zip|rar|7z)(?:$|[?#])/i;
// Links on a release page that aren't downloads: its "How To Download" guide, the reader apps it
// recommends (YAC Reader, ComicRack, CDisplayEx, 7-Zip…), "Related Article" posts.
const NOT_DOWNLOADS = /how to download|related article|read online|yacreader|comicrack|cyolito|cdisplay|7-zip|7zip|rarlab|winrar|peazip|bandizip/i;
const firstOf = (o, keys) => keys.map((k) => o?.[k]).find((v) => typeof v === 'string' && v.trim());

/** The list inside an answer: an array, or { links | downloads | results | data | options: [...] }. */
function listOf(data) {
  if (Array.isArray(data)) return data;
  for (const k of ['links', 'downloads', 'download_links', 'results', 'data', 'options']) if (Array.isArray(data?.[k])) return data[k];
  return [];
}

/**
 * [{ url, label, host, type, direct }] — `direct` when the link itself looks like a comic / ebook
 * file (can be saved), otherwise it's a page (file host, mirror…) opened in the browser.
 */
export function downloadLinks(data, base = '') {
  const out = [];
  const seen = new Set();
  for (const item of listOf(data)) {
    const raw = typeof item === 'string' ? item : firstOf(item, ['url', 'link', 'href', 'download_url', 'downloadUrl']);
    if (!raw) continue;
    let url;
    try {
      url = new URL(raw, base || undefined);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol) || seen.has(url.href)) continue;
    seen.add(url.href);
    const host = (typeof item === 'object' && firstOf(item, ['host', 'provider', 'server'])) || url.hostname.replace(/^www\./, '');
    const type = String((typeof item === 'object' && firstOf(item, ['type', 'format', 'kind'])) || (FILE.exec(url.pathname) || [])[1] || '').toUpperCase();
    const label = (typeof item === 'object' && firstOf(item, ['label', 'name', 'title', 'text'])) || host;
    if (NOT_DOWNLOADS.test(`${label} ${host} ${url.href}`)) continue;
    out.push({ url: url.href, label: String(label).trim().slice(0, 80), host, type, direct: FILE.test(url.pathname) || (typeof item === 'object' && (item.direct === true || item.direct_file === true)) });
  }
  return out;
}
