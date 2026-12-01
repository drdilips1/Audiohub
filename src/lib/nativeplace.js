// The iPhone player keeps your place itself (every 10 s while playing, and on pause), because
// with the screen locked iOS pauses the app's own code and nothing else saved it: the next
// day the book opened where the screen went off, an hour or more back (user's wife, 29 Nov).
// When the app opens, that kept place is taken over if it's newer than the app's own.

/**
 * The app's saved place for a book + the player's kept place → the place to save, or null to
 * keep the app's. `place` is { bookId, part, time, at } (at in ms).
 */
export function adoptPlace(saved, place) {
  if (!saved || !place || !(place.time > 1) || !(place.at > 0)) return null;
  // Older than (or as old as) what the app saved itself: the app's is right.
  if (place.at <= (saved.updatedAt || 0) + 1500) return null;
  const part = Math.max(0, Math.floor(place.part || 0));
  const time = place.time;
  // The whole-book point: exact within the same part; across parts, moved on by what was
  // heard in between isn't known here, so the part and time decide (resume uses those).
  const global = part === (saved.track || 0) ? Math.max(0, (saved.global || 0) + (time - (saved.time || 0))) : saved.global || 0;
  const total = saved.total || 0;
  return {
    ...saved,
    track: part,
    time,
    global,
    percent: total ? Math.min(1, global / total) : saved.percent || 0,
    updatedAt: place.at,
  };
}
