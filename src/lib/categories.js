// Library categories (Batch 3, 30 Nov): a book's broad categories from the genres in its details
// (Audible ladders, Open Library subjects, your server's genres), named as in Discover → Genres —
// your own categories first. At most two per book, the ones most of its genres point to.
import { GENRES } from '../screens/genres.js';

const SCIFI = /science[\s-]*fiction|sci-?fi/gi;

/** The categories for a list of genre / tag strings: up to `max` names. */
export function categoriesFor(genres = [], max = 2) {
  const list = (Array.isArray(genres) ? genres : [genres]).map((g) => String(g || '')).filter(Boolean);
  if (!list.length) return [];
  const scored = [];
  GENRES.forEach((c, i) => {
    // "Science fiction" is a story, not science: only the Sci-Fi category counts it.
    const hits = list.filter((g) => c.match.test(/^sci.fi/i.test(c.name) ? g : g.replace(SCIFI, ' '))).length;
    if (hits) scored.push({ name: c.name, hits, i });
  });
  return scored.sort((a, b) => b.hits - a.hits || a.i - b.i).slice(0, max).map((x) => x.name);
}
