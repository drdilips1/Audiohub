// How far back to start when you carry on after a break (seconds).
// Settings → Playback → "Back a little when you carry on" (resumeRewind), with the amounts you
// choose for a short pause (under 5 min), a longer one (under a day) and a day or more — as a
// Reddit user asked: 5 s / 15 s / 1 min. Before you choose: 5 s after a call or a notification
// paused the book, 30 s after a couple of hours or more, else nothing.
export function catchUpFor(p, now = Date.now(), cfg = {}) {
  if (!p || cfg.resumeRewind === false) return 0;
  const away = now - p.at;
  if (away < 1500) return 0;
  if (cfg.rewindShort != null || cfg.rewindDay != null || cfg.rewindLong != null) {
    if (away < 5 * 60e3) return cfg.rewindShort ?? 5;
    if (away < 24 * 3600e3) return cfg.rewindDay ?? 15;
    return cfg.rewindLong ?? 60;
  }
  if (away >= (cfg.resumeLongH || 2) * 3600e3) return 30;
  if (p.call) return 5;
  return 0;
}
