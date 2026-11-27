// Which AudioYam this is. "store": the build for public TestFlight and the App Store — the same app,
// but nothing that names a book site, no home server, tracker, Usenet or torrent-app hand-off, and
// add-ons and cloud accounts are only what you add yourself (none come with it). Everything else
// (the default) is AudioYam as it is. Set at build time: VITE_EDITION=store.
export const STORE = import.meta.env?.VITE_EDITION === 'store';
