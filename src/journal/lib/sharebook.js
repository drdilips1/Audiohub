// Share a book (owner, 29 Dec: "there is no option to share the title and its details anywhere"):
// the title, author, narrator, length, stars, a few lines about it and a public link — never a link
// to your own server or cloud.
import { tileRatingNow } from './ratings.js';
import { fmtDuration } from '../../lib/format.js';
import { metaNow } from './meta.js';
import { formatsNow } from './toplists.js';

const PUBLIC = /(^|\.)(goodreads\.com|audible\.[a-z.]+|openlibrary\.org|hardcover\.app|gutenberg\.org|standardebooks\.org|librivox\.org|archive\.org|books\.apple\.com|google\.com)$/i;
const isPublic = (u) => {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && PUBLIC.test(x.hostname);
  } catch {
    return false;
  }
};
const plain = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\*\*|__|^#+\s*/gm, '').replace(/\s+/g, ' ').trim();
function short(s, n = 280) {
  const t = plain(s);
  if (t.length <= n) return t;
  const cut = t.slice(0, n);
  return cut.slice(0, cut.lastIndexOf(' ') > n * 0.6 ? cut.lastIndexOf(' ') : n).replace(/[\s,;:.–—-]+$/, '') + '…';
}
const fmtN = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n));

/** The text that gets shared. */
export function shareText(raw, rt = tileRatingNow(raw)) {
  // What the page already looked up (narrator, length, year, the story) fills the gaps.
  const m = metaNow(raw) || {};
  const book = { ...raw, narrator: raw.narrator || m.narrator, duration: Number(raw.duration) || Number(m.runtime) || (formatsNow(raw)?.min || 0) * 60, year: raw.year || m.year, description: raw.description || m.description };
  const title = plain(book.title);
  const author = plain(book.author).split(',').slice(0, 2).join(',').trim();
  const reader = plain(book.narrator).split(',')[0].trim();
  const facts = [
    book.kind === 'text' ? 'Ebook' : book.duration > 0 ? 'Audiobook' : '',
    reader && reader !== author ? `read by ${reader}` : '',
    book.duration > 0 && book.kind !== 'text' ? fmtDuration(book.duration) : '',
    book.year || '',
  ].filter(Boolean);
  const stars = rt?.rating > 0 ? `★ ${Number(rt.rating).toFixed(1)}${rt.from ? ` on ${rt.from}` : ''}${rt.count ? ` (${fmtN(rt.count)} ratings)` : ''}` : '';
  const link = [rt?.url, book.link, book.url].find((u) => u && isPublic(u)) || `https://www.goodreads.com/search?q=${encodeURIComponent(`${title} ${author}`.trim())}`;
  return [
    `📚 ${title}${author ? ` by ${author}` : ''}`,
    facts.length ? facts.join(' · ') : '',
    stars,
    short(book.description),
    link,
    '— shared from AudioYam',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Open the phone's share sheet (or copy, where there's none). Returns 'copied' when copied. */
export async function shareBook(book, rt) {
  const text = shareText(book, rt);
  const { Capacitor, registerPlugin } = await import('@capacitor/core');
  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('InkwellWeb')) return registerPlugin('InkwellWeb').shareText({ text, title: 'Share book' });
  if (navigator.share) return navigator.share({ text }).catch(() => {});
  await navigator.clipboard?.writeText(text);
  return 'copied';
}
