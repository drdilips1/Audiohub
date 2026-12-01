// Rewind to a pause in speech (Batch 3, 30 Nov): after a pause the player steps back to the
// narrator's last breath before where it would start, so it never begins mid-word. The Android
// player measures the loudness (dB per 20 ms) of the stretch before the stop; this finds the quiet
// gaps in it. Pure, so it's tested without a phone.

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)))];

/** The quiet gaps in `levels` ({ start, step, db }): [{ from, to }] in seconds, at least `min` long. */
export function quietGaps({ start = 0, step = 0.02, db = [] } = {}, { min = 0.18 } = {}) {
  if (db.length < 25) return [];
  const sorted = [...db].sort((a, b) => a - b);
  const floor = pct(sorted, 0.02); // the quietest moments (breaths are a small share of the time)
  const peak = pct(sorted, 0.9);
  // No clear speech / silence difference (music, a noisy recording): nothing to go by.
  if (peak - floor < 10) return [];
  const limit = floor + Math.max(6, (peak - floor) * 0.3);
  const gaps = [];
  let run = -1;
  for (let i = 0; i <= db.length; i++) {
    const quiet = i < db.length && db[i] < limit;
    if (quiet && run < 0) run = i;
    if (!quiet && run >= 0) {
      if ((i - run) * step >= min) gaps.push({ from: start + run * step, to: start + i * step });
      run = -1;
    }
  }
  return gaps;
}

/**
 * Where to start instead of `target`: just before the speech after the last quiet gap that ends
 * at or before `target` (a little before the voice comes back), and at most `back` seconds
 * earlier. null when there's no such gap (start at `target` as before).
 */
export function pauseBefore(levels, target, { back = 4 } = {}) {
  const gaps = quietGaps(levels);
  for (let i = gaps.length - 1; i >= 0; i--) {
    const g = gaps[i];
    const at = Math.max(g.from, g.to - 0.08);
    // Already in a gap: its start.
    if (at > target + 0.05) {
      if (g.from <= target) return +g.from.toFixed(2);
      continue;
    }
    return at >= target - back ? +at.toFixed(2) : null;
  }
  return null;
}
