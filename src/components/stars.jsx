// "★ 4.1" for journal lines (owner, 29 Dec: ratings were missing in many journal places — "just 4.1 or
// whatever star rating, clickable will do"). Tap: where it's from and how many ratings; tap again
// within a few seconds: the reviews page. And the format marks: 🎧 audiobook · 📖 free ebook.
import { useEffect, useState } from 'preact/hooks';
import { useTileRating } from '../lib/ratings.js';
import { formatsOf, formatsNow } from '../lib/toplists.js';
import { toast } from './common.jsx';
import { openExternal } from '../sources/summaries.js';

const fmtN = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n || 0));
let lastTap = { url: '', t: 0 };

export function StarsTap({ rt }) {
  if (!(rt?.rating > 0)) return null;
  const tap = (e) => {
    e.stopPropagation();
    const now = Date.now();
    if (rt.url && lastTap.url === rt.url && now - lastTap.t < 4000) {
      lastTap = { url: '', t: 0 };
      openExternal(rt.url);
      return;
    }
    lastTap = { url: rt.url || '', t: now };
    toast(`${rt.from || 'Rating'} ★ ${Number(rt.rating).toFixed(2)}${rt.count ? ` · ${fmtN(rt.count)} ratings` : ''}${rt.url ? ' — tap again for reviews' : ''}`, 3500);
  };
  return (
    <span class="stars-tap" role="button" aria-label={`Rated ${Number(rt.rating).toFixed(1)}`} onClick={tap}>
      ★ {Number(rt.rating).toFixed(1)}
    </span>
  );
}

/** The book's rating, looked up (cached), as a tappable "★ 4.1" — or nothing. */
export function Stars({ book }) {
  const rt = useTileRating(book) || (book?.source === 'au' && Number(book.rating) > 0 ? { rating: Number(book.rating), count: Number(book.ratings) || 0, url: book.link || '', from: 'Audible' } : null);
  return <StarsTap rt={rt} />;
}

/** 🎧 / 📖 once known (looked up when shown). */
export function useFormats(book, on = true) {
  const [f, setF] = useState(() => (book?.title ? formatsNow(book) : null));
  useEffect(() => {
    if (!on || !book?.title || f) return;
    let alive = true;
    formatsOf(book).then((v) => alive && v && setF(v));
    return () => (alive = false);
  }, [book?.uid, on]);
  return f;
}
export function Marks({ f }) {
  if (!f || (f.a !== 1 && f.e !== 1)) return null;
  return (
    <span class="fmt-marks">
      {f.a === 1 && <i title="Audiobook out there">🎧</i>}
      {f.e === 1 && <i title="Free ebook">📖</i>}
    </span>
  );
}
