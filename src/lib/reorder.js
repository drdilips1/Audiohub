// Moving one item of a list to another place (the Up next queue, dragged by its handle).

/** The list with the item at `from` moved to `to` (both clamped); the same list if nothing moves. */
export function reorder(list, from, to) {
  const n = list.length;
  if (from < 0 || from >= n) return list;
  const t = Math.max(0, Math.min(n - 1, to));
  if (t === from) return list;
  const next = [...list];
  const [it] = next.splice(from, 1);
  next.splice(t, 0, it);
  return next;
}

/** Where a dragged row lands: its start place moved by how far it was dragged, in whole rows. */
export const dropIndex = (from, dy, rowHeight, count) => (rowHeight > 0 ? Math.max(0, Math.min(count - 1, from + Math.round(dy / rowHeight))) : from);
