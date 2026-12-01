// The Finished books page (Library → Finished): when each book was finished, how many days it
// took, the hours spent with it and your rating; grouped by year, with this year's totals.

const DAY = 86400e3;
const STARS = { love: 5, like: 4, ok: 3, dislike: 2 };

/** Seconds and first day per book from the listening / reading logs: uid -> { s, first (ms) }. */
export function timeByBook(...logs) {
  const out = {};
  for (const log of logs)
    for (const [day, d] of Object.entries(log?.days || {}))
      for (const [uid, s] of Object.entries(d?.b || {})) {
        if (!(s > 0)) continue;
        const o = (out[uid] ||= { s: 0, first: Infinity });
        o.s += s;
        o.first = Math.min(o.first, Date.parse(day + 'T12:00:00'));
      }
  return out;
}

/** Stars from a rating (yours: stars, or Loved / Liked / OK / Not for me). */
export const starsOf = (r) => (r?.stars > 0 ? Math.round(r.stars) : STARS[r?.verdict] || 0);

/**
 * One row per finished book, newest first: { book, at, days, hours, stars, kind }.
 * `prog`: progress; `times`: timeByBook(); `ratingOf(book)`: your rating or undefined.
 */
export function finishedRows(prog, times = {}, ratingOf = () => null) {
  const rows = [];
  for (const [uid, p] of Object.entries(prog || {})) {
    if (!p?.finished || !p.book) continue;
    const at = p.finishedAt || p.updatedAt || 0;
    const t = times[uid];
    const started = p.startedAt || (t && isFinite(t.first) ? t.first : 0);
    const days = started && at >= started ? Math.max(1, Math.round((at - started) / DAY)) : 0;
    const secs = t?.s || (p.kind !== 'text' ? p.total || 0 : 0);
    rows.push({ book: { ...p.book, uid: p.book.uid || uid }, at, days, hours: secs / 3600, stars: starsOf(ratingOf(p.book)), kind: p.kind === 'text' ? 'text' : 'audio' });
  }
  return rows.sort((a, b) => b.at - a.at);
}

/** Rows by year: [[year, rows]] newest year first (a row with no date goes under 0). */
export function byYear(rows) {
  const m = new Map();
  for (const r of rows) {
    const y = r.at ? new Date(r.at).getFullYear() : 0;
    if (!m.has(y)) m.set(y, []);
    m.get(y).push(r);
  }
  return [...m.entries()].sort((a, b) => b[0] - a[0]);
}

/** This year's totals: { count, hours, avgDays } (avgDays 0 when no book's start is known). */
export function yearTotals(rows, year = new Date().getFullYear()) {
  const mine = rows.filter((r) => r.at && new Date(r.at).getFullYear() === year);
  const timed = mine.filter((r) => r.days > 0);
  return {
    count: mine.length,
    hours: Math.round(mine.reduce((n, r) => n + r.hours, 0)),
    avgDays: timed.length ? Math.round(timed.reduce((n, r) => n + r.days, 0) / timed.length) : 0,
  };
}
