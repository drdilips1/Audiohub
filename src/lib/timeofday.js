// Suggestions by time of day: the unfinished book you usually play at this time (mornings,
// afternoons, evenings, in bed), learned from your play history (history.js). Pure, for tests.

/** 'morning' 5–11, 'afternoon' 11–17, 'evening' 17–21, 'night' 21–5. */
export function slotOf(hour) {
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

const DAY = 864e5;
// A night slot runs past midnight: 1 am belongs to the evening before.
const dayKey = (t) => {
  const d = new Date(t);
  if (d.getHours() < 5) d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/**
 * The book to suggest now, or null: { uid, book, days, slot } — played in this slot on at least
 * 2 different days in the last 30, not finished, not the book Continue already shows (`skip`).
 * history: uid -> [{ t, type }]; prog: uid -> progress entry.
 */
export function pickForNow(history, prog, { now = Date.now(), skip = [], hidden = {} } = {}) {
  const slot = slotOf(new Date(now).getHours());
  const today = dayKey(now);
  let best = null;
  for (const [uid, events] of Object.entries(history || {})) {
    const p = prog?.[uid];
    if (!p?.book || p.finished || p.hidden || skip.includes(uid) || hidden[uid] === today) continue;
    const days = new Set();
    for (const e of events || []) if (e.type === 'play' && now - e.t < 30 * DAY && slotOf(new Date(e.t).getHours()) === slot) days.add(dayKey(e.t));
    if (days.size < 2) continue;
    if (!best || days.size > best.days || (days.size === best.days && (p.updatedAt || 0) > (best.at || 0))) best = { uid, book: p.book, days: days.size, slot, at: p.updatedAt || 0 };
  }
  return best && { uid: best.uid, book: best.book, days: best.days, slot };
}

export const slotWords = { morning: 'mornings', afternoon: 'afternoons', evening: 'evenings', night: 'nights' };
export const slotNow = { morning: 'this morning', afternoon: 'this afternoon', evening: 'this evening', night: 'tonight' };
export { dayKey };
