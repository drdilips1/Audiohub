// The app's look (Settings → Appearance → Look): Classic, or the Journal look (beta). Only the one
// picked is loaded at start (boot.js), so Classic stays as light as before. Kept on this phone only.
const KEY = 'inkwell:look';

export function lookNow() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '"classic"') === 'journal' ? 'journal' : 'classic';
  } catch {
    return 'classic';
  }
}

/** Switch look: saved, then the app starts again in it. */
export function setLook(look) {
  if (look === lookNow()) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(look === 'journal' ? 'journal' : 'classic'));
  } catch {}
  location.reload();
}
