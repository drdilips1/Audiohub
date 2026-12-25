import { render } from 'preact';
import { App } from './app.jsx';
import './styles.css';
import './premium.css';
import '@fontsource/dm-serif-display/latin-400.css';
import '@fontsource/dm-serif-display/latin-ext-400.css';
import '@fontsource-variable/manrope/wght.css';
import './journal.css';
import { settings, library, progress, cleanLibrary, cleanProgress } from './lib/store.js';
import { ttsCfg, nativeReader } from './lib/tts.js';
import './lib/keep.js';
import './lib/history.js';
import './lib/upnext.js';
import './lib/car.js';
import './lib/netlog.js'; // what's downloaded while the screen is off (problem report)
import './lib/motion.js';
import { metaNow } from './lib/meta.js';
import { setMetaSource } from './lib/booktext.js';

// Audiobooks without an author (debrid file names): their ebook is checked against the looked-up author.
setMetaSource(metaNow);

// Studio look (v4): everyone moves onto the orange-on-black/white Studio theme once;
// later choices (Settings → Appearance) stick.
try {
  if ((settings.get().themeV || 0) < 4) settings.set((s) => ({ ...s, accent: 'studio', palette: 'studio', themeV: 4 }));
  // Atelier look (v5): anyone still on the untouched Studio default moves to Atelier once.
  const s = settings.get();
  if ((s.themeV || 0) < 5) settings.set((x) => ({ ...x, ...(x.palette === 'studio' && x.accent === 'studio' ? { palette: 'atelier', accent: 'brass' } : {}), themeV: 5 }));
  // Paper & Ink (v6): the signature look, following the phone's light / dark setting.
  if ((settings.get().themeV || 0) < 6) settings.set((x) => ({ ...x, palette: 'paperink', mode: 'system', themeV: 6 }));
  // Ivory & Gold (v7): light, warm ivory with an antique-gold accent — the look from now on.
  const ivory = () => (settings.get().themeV || 0) < 7 && settings.set((x) => ({ ...x, palette: 'ivory', paletteLight: 'ivory', paletteDark: 'ivory', mode: 'light', themeV: 7 }));
  ivory();
  // Settings synced in from another device (saved before this look) don't bring the old one back.
  settings.subscribe(() => setTimeout(ivory, 0));
} catch {}

// A library-lending source was removed: forget its saved sign-in and library links.
try {
  ['inkwell:libby', 'inkwell:libbyAccount', 'inkwell:m4bChapters'].forEach((k) => localStorage.removeItem(k));
} catch {}

// Mistral (and the old single "model" setting) were dropped: clear them once. Gemini is a
// choice again — its key must stay (this used to delete it on every start).
try {
  const a = JSON.parse(localStorage.getItem('inkwell:ai') || 'null');
  if (a && ('model' in a || 'mistralKey' in a)) {
    delete a.mistralKey;
    delete a.model;
    localStorage.setItem('inkwell:ai', JSON.stringify(a));
  }
} catch {}

// Drop malformed entries (e.g. a null left by an old sync) that broke the Library screen.
try {
  const lib = library.get();
  const cleanLib = cleanLibrary(lib);
  if (Object.keys(cleanLib).length !== Object.keys(lib || {}).length) library.set(cleanLib);
  const prog = progress.get();
  const cleanProg = cleanProgress(prog);
  if (Object.keys(cleanProg).length !== Object.keys(prog || {}).length) progress.set(cleanProg);
} catch {}

// Reading aloud: switch to Microsoft's natural voices once (as in Paper to Audio);
// the offline voice stays as the fallback and can be chosen again in Settings.
try {
  if (!localStorage.getItem('inkwell:edgeDefault')) {
    localStorage.setItem('inkwell:edgeDefault', '1');
    if (nativeReader) ttsCfg.patch({ mode: 'edge' });
  }
} catch {}

render(<App />, document.getElementById('app'));

// iPhone: lighter drawing (no blurred glows on every card — slow in its web view).
import('@capacitor/core').then(({ Capacitor }) => Capacitor.getPlatform() === 'ios' && document.documentElement.classList.add('ios')).catch(() => {});

// iPhone / iPad: no "⌃ ⌄ Done" bar above the keyboard (Safari's form bar — a gap between the app
// and the keyboard that apps don't have). Android is left as it is.
import('@capacitor/core').then(({ Capacitor }) => {
  if (Capacitor.getPlatform() !== 'ios') return;
  import('@capacitor/keyboard')
    .then(({ Keyboard }) => Keyboard.setAccessoryBarVisible({ isVisible: false }))
    .catch(() => {});
});
