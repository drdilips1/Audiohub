// Book page, under About: the people (round photos — author, narrators, translator; a tap opens
// their page) and a "Book details" table from what the app already knows (rows with nothing
// known are left out). "By / Read by" in the hero stays.
import { useEffect } from 'preact/hooks';
import { nav } from '../lib/nav.js';
import { useStore } from '../lib/store.js';
import { fmtDuration, hashHue } from '../lib/format.js';
import { namesIn, personPhotos, photoOf, findPhoto } from '../lib/people.js';
import { fmtBytes } from '../lib/downloads.js';

const initials = (n) =>
  String(n)
    .split(/\s+/)
    .filter((w) => /^\p{L}/u.test(w))
    .map((w) => w[0].toUpperCase())
    .slice(0, 2)
    .join('') || '?';

export function peopleOf(book, narrator) {
  const out = [];
  const add = (field, role) => {
    for (const n of namesIn(field)) if (!out.some((p) => p.name.toLowerCase() === n.toLowerCase())) out.push({ name: n, role });
  };
  add(book.author, 'Author');
  add(narrator, 'Narrator');
  add(book.translator, 'Translator');
  return out.slice(0, 8);
}

export function PeopleRow({ book, narrator }) {
  useStore(personPhotos);
  const people = peopleOf(book, narrator);
  // No photo yet: look for one quietly (the first four; Wikipedia / Open Library, kept).
  useEffect(() => {
    for (const p of people.slice(0, 4)) if (!photoOf(p.name)) findPhoto(p.name, p.role === 'Narrator' ? 'narrator' : 'author').catch(() => {});
  }, [book.uid, narrator]);
  if (!people.length) return null;
  return (
    <section class="pad book-people-row">
      <h3 class="section-label">People</h3>
      <div class="pr-list">
        {people.map((p) => {
          const photo = photoOf(p.name);
          return (
            <button class="pr-person" onClick={() => nav.push('person', { name: p.name, role: p.role === 'Narrator' ? 'narrator' : 'author' })}>
              <span class="pr-photo" style={photo ? null : { background: `hsl(${hashHue(p.name)} 28% 58%)` }}>
                {photo ? <img src={photo} alt="" loading="lazy" /> : initials(p.name)}
              </span>
              <b>{p.name}</b>
              <small>{p.role}</small>
            </button>
          );
        })}
      </div>
    </section>
  );
}

const nameOf = (g) => (typeof g === 'string' ? g : g?.name || '');

/** The rows of the details table: [[label, value]] — only what's known. */
export function detailRows({ book, meta, facts = {}, tracks = [], where = [] }) {
  const m = meta || {};
  const series = book.series || m.series || '';
  const dur = Number(book.duration) || Number(m.runtime) || 0;
  const raw = `${book.title || ''} ${book.rawName || ''} ${book.subtitle || ''}`;
  const edition = [/\babridged\b/i.test(raw) && !/\bunabridged\b/i.test(raw) ? 'Abridged' : /\bunabridged\b/i.test(raw) ? 'Unabridged' : '', /full[- ]cast|dramati[sz]ed/i.test(`${raw} ${book.narrator || ''}`) ? 'Full cast' : ''].filter(Boolean).join(' · ');
  const genres = [...(book.genres || book.subjects || []), ...(m.genres || [])].map(nameOf).filter(Boolean);
  const ids = [book.isbn || m.isbn, book.asin || m.asin].filter(Boolean).join(' · ');
  const files = [book.format, book.size > 0 && fmtBytes(book.size), ...where].filter(Boolean).join(' · ');
  return [
    ['Series', series && String(series).replace(/\s*#\s*([\d.]+)\s*$/, ' · Book $1')],
    ['Length', [dur > 0 && fmtDuration(dur), tracks.length > 1 && `${tracks.length} parts`].filter(Boolean).join(' · ')],
    ['Published', book.releaseDate || m.releaseDate || book.year || m.year || ''],
    ['Publisher', facts.publisher || book.publisher || m.publisher || ''],
    ['Language', book.language || m.language || ''],
    ['Edition', edition],
    ['Genres', [...new Set(genres)].slice(0, 4).join(' · ')],
    ['ISBN / ASIN', ids],
    ['Files', files],
  ].filter(([, v]) => v && String(v).trim());
}

export function DetailsTable(props) {
  const rows = detailRows(props);
  if (rows.length < 2) return null;
  return (
    <section class="pad book-details">
      <h3 class="section-label">Book details</h3>
      <table class="bd-table">
        {rows.map(([k, v]) => (
          <tr>
            <td>{k}</td>
            <td>{v}</td>
          </tr>
        ))}
      </table>
    </section>
  );
}
