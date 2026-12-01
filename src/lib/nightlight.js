// Night light for the reader: a warm, dimmer page (4 warmths), on by hand or by itself
// between two hours (default 10 pm – 6 am).

/** Hour `h` inside [from, to), across midnight too. */
export const inHours = (h, from, to) => (from === to ? false : from > to ? h >= from || h < to : h >= from && h < to);

/** On now? `st`: settings. A tap to turn it off while it's on by itself holds until the night ends (`nightLightSkip`). */
export function nightLightOn(st, now = new Date()) {
  if (st.nightLight) return true;
  if (!st.nightLightAuto) return false;
  if ((st.nightLightSkip || 0) > now.getTime()) return false;
  return inHours(now.getHours(), st.nightLightFrom ?? 22, st.nightLightTo ?? 6);
}

/** When tonight's window ends (ms), for "off until morning". */
export function nightEnds(st, now = new Date()) {
  const to = st.nightLightTo ?? 6;
  const end = new Date(now);
  end.setHours(to, 0, 0, 0);
  if (end <= now) end.setDate(end.getDate() + 1);
  return end.getTime();
}

/** The settings patch for the moon button: turn it off (until morning, when it came on by itself) or on. */
export function toggleNightLight(st, now = new Date()) {
  if (!nightLightOn(st, now)) return { nightLight: true };
  return st.nightLightAuto ? { nightLight: false, nightLightSkip: nightEnds(st, now) } : { nightLight: false };
}

export const hourLabel = (v) => `${v % 12 || 12} ${v >= 12 ? 'pm' : 'am'}`;
