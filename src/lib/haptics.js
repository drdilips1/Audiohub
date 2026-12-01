// Taps you can feel (Settings → Appearance): play / pause, skips, bookmarks, long-press menus.
// Android: four strengths through the phone's vibrator; iPhone: its own light tap (on / off).
import { Capacitor, registerPlugin } from '@capacitor/core';
import { settings } from './store.js';

const Native = registerPlugin('InkwellPlayer');
const native = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('InkwellPlayer');
export const platform = Capacitor.getPlatform();
export const hasLevels = platform !== 'ios';

// [label, milliseconds, amplitude 1–255]
export const HAPTIC_LEVELS = [
  ['Faint', 8, 40],
  ['Light', 12, 90],
  ['Medium', 18, 160],
  ['Strong', 28, 255],
];

/** A tap you can feel (nothing when switched off). `level` tries one out (Settings). */
export function haptic(level) {
  const st = settings.get();
  if (level == null && st.haptics === false) return;
  const [, ms, amplitude] = HAPTIC_LEVELS[Math.max(0, Math.min(3, level ?? st.hapticLevel ?? 1))];
  if (native) Native.haptic({ ms, amplitude }).catch(() => navigator.vibrate?.(ms));
  else navigator.vibrate?.(ms);
}
