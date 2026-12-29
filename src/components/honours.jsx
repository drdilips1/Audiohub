// Laurel tags and honour chips (owner, 29 Dec, sample 2-A): a small glass tag on a cover for a prize
// winner or a TIME pick, and on the book page every prize and list the book is on, each opening its list.
import { useEffect, useState } from 'preact/hooks';
import { nav } from '../lib/nav.js';
import { honoursOf, readyHonours, onHonours, booksOf } from '../lib/toplists.js';

export function useHonours(book) {
  const [, bump] = useState(0);
  useEffect(() => {
    const off = onHonours(() => bump((x) => x + 1));
    readyHonours();
    return off;
  }, []);
  return honoursOf(book);
}

const Laurel = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <g fill="currentColor">
      <path d="M8.5 21C4.6 18.6 3 14.4 4.3 9.6M15.5 21c3.9-2.4 5.5-6.6 4.2-11.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      <ellipse cx="4.6" cy="16.2" rx="1.3" ry="2.6" transform="rotate(-50 4.6 16.2)" />
      <ellipse cx="3.4" cy="12.4" rx="1.2" ry="2.5" transform="rotate(-20 3.4 12.4)" />
      <ellipse cx="4" cy="8.4" rx="1.1" ry="2.3" transform="rotate(15 4 8.4)" />
      <ellipse cx="19.4" cy="16.2" rx="1.3" ry="2.6" transform="rotate(50 19.4 16.2)" />
      <ellipse cx="20.6" cy="12.4" rx="1.2" ry="2.5" transform="rotate(20 20.6 12.4)" />
      <ellipse cx="20" cy="8.4" rx="1.1" ry="2.3" transform="rotate(-15 20 8.4)" />
      <path d="M12 4.2l1.1 2.3 2.5.3-1.8 1.7.5 2.5L12 9.8l-2.3 1.2.5-2.5-1.8-1.7 2.5-.3z" />
    </g>
  </svg>
);

/** On a tile's cover: 'Booker 2024', 'Goodreads 2018', 'TIME 100'. Nothing when the book has no honour. */
export function LaurelTag({ book }) {
  const tag = useHonours(book).find((h) => h.tag)?.tag;
  return tag ? (
    <span class="laurel-tag">
      <Laurel />
      {tag}
    </span>
  ) : null;
}

/** On the book page: every honour, each a chip that opens its list. */
export function HonourChips({ book }) {
  const all = useHonours(book);
  const seen = new Set();
  const chips = all.filter((h) => !seen.has(h.chip) && seen.add(h.chip)).slice(0, 6);
  if (!chips.length) return null;
  return (
    <div class="honour-chips">
      {chips.map((h) => (
        <button key={h.chip} class="honour-chip" onClick={() => nav.push('toplist', { list: h.list, books: booksOf(h.list) })}>
          <Laurel />
          {h.chip}
        </button>
      ))}
    </div>
  );
}
