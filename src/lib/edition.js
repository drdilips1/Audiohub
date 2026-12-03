// Which AudioYam this is. "store": the build for public TestFlight and the App Store — the same app,
// but nothing that names a book site, no home server, tracker, Usenet or torrent-app hand-off, and
// add-ons and cloud accounts are only what you add yourself (none come with it). Everything else
// (the default) is AudioYam as it is. Set at build time: VITE_EDITION=store.
export const STORE = import.meta.env?.VITE_EDITION === 'store';

/**
 * A message shown on screen, with no service named in the store edition ("Looking in TorBox /
 * Real-Debrid…" → "Looking in your cloud service…"). The full edition gets it unchanged.
 */
export function neutral(t, store = STORE) {
  if (!store || typeof t !== 'string') return t;
  return t
    .replace(/TorBox\s*(\/|or|and)\s*Real-Debrid/g, 'your cloud service')
    .replace(/\b(TorBox|Real-Debrid|AllDebrid|Premiumize|Debrid-Link)\b/g, 'your cloud service')
    .replace(/\bdebrid service\b/gi, 'cloud service')
    .replace(/\b([Yy])our your\b/g, '$1our')
    .replace(/^your/, 'Your');
}
