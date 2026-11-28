export function fmtTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return (h ? h + ':' : '') + mm + ':' + String(s).padStart(2, '0');
}

export function fmtDuration(sec) {
  if (!sec || !isFinite(sec)) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

// "01:02:03", "02:03", "123.4" -> seconds
export function parseLength(v) {
  if (v == null) return 0;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  if (s.includes(':')) return s.split(':').reduce((acc, p) => acc * 60 + (parseFloat(p) || 0), 0);
  return parseFloat(s) || 0;
}

// Called for every book a catalogue returns: a light tag strip, and the browser's own
// entity decoding only when there is an entity (a full HTML parse per book was slow).
let decoder;
export function stripHtml(html) {
  if (!html) return '';
  if (Array.isArray(html)) html = html.join('\n');
  let s = String(html);
  if (s.includes('<'))
    s = s
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/<[^>]*>/g, '');
  if (s.includes('&')) {
    decoder ||= document.createElement('textarea');
    decoder.innerHTML = s; // a detached textarea only decodes entities; nothing runs
    s = decoder.value;
  }
  return s.replace(/\n{3,}/g, '\n\n').trim();
}

export function first(v) {
  return Array.isArray(v) ? v[0] : v;
}

export function hashHue(str = '') {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h) % 360;
}

/** First name for the greeting: the one you typed in Settings, else your sign-in's name or email. */
export function firstName(typed, account = {}) {
  const pick = (s) => String(s || '').trim().split(/\s+/)[0] || '';
  const t = String(typed || '').trim();
  // Something typed without letters (a lone "." or "-") means "no name": greet without one.
  if (t) return /\p{L}/u.test(t) ? t.slice(0, 24) : '';
  if (account.name) return pick(account.name);
  // sam.reader@… → Sam (only a plain word; skip addresses like x7f2k@…)
  const w = String(account.email || '').split('@')[0].split(/[._\-+\d]/)[0];
  return /^[a-z]{2,15}$/i.test(w) ? w[0].toUpperCase() + w.slice(1).toLowerCase() : '';
}

export function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Up late';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

/**
 * The largest version of a cover the host offers (Audible/Amazon, Apple,
 * Open Library, Google Books), so a big banner isn't a blown-up thumbnail.
 */
/** A sharp but not huge cover for cards and rows (400 px — a card is at most ~130 px wide, so 400
 * stays sharp on a 3× screen; 500–600 px pictures were about twice the bytes for nothing). */
// Covers from your own server carry the address and sign-in used when the book was saved:
// the server's code swaps in the address that answers now and the current sign-in.
let coverFix = (u) => u;
export const setCoverFix = (fn) => (coverFix = fn);
export function cardCover(url) {
  if (!url) return url;
  let u = coverFix(String(url));
  if (/media-amazon\.com|images-amazon\.com|ssl-images-amazon/.test(u)) u = u.replace(/\._[A-Z0-9_,]+_\.(jpg|jpeg|png)/i, '._SL400_.$1');
  else if (/mzstatic\.com/.test(u)) u = u.replace(/\/\d+x\d+(bb|cc)?(-\d+)?\.(jpg|png|webp)$/i, '/400x400bb.$3');
  else if (/covers\.openlibrary\.org/.test(u)) u = u.replace(/-S\.jpg/, '-M.jpg');
  else if (/books\.google|googleusercontent/.test(u)) u = u.replace(/&edge=curl/, '');
  return u;
}

export function hiResCover(url) {
  if (!url) return url;
  let u = String(url);
  if (/media-amazon\.com|images-amazon\.com|ssl-images-amazon/.test(u)) u = u.replace(/\._[A-Z0-9_,]+_\.(jpg|jpeg|png)/i, '._SL1200_.$1');
  else if (/mzstatic\.com/.test(u)) u = u.replace(/\/\d+x\d+(bb|cc)?(-\d+)?\.(jpg|png|webp)$/i, '/1200x1200bb.$3');
  else if (/covers\.openlibrary\.org/.test(u)) u = u.replace(/-(S|M)\.jpg/, '-L.jpg');
  else if (/books\.google|googleusercontent/.test(u)) u = u.replace(/([?&])zoom=\d/, '$1zoom=0').replace(/&edge=curl/, '');
  return u;
}
