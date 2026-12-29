// Motion: small, quiet animations (the cover breathing while it plays, play ⇄ pause, a ripple
// on skip, sparks on a like, the cover growing into the player, a moon for the sleep timer…).
// Settings → Appearance → Motion: Off / Gentle (default) / Full. Off — or the phone's own
// "reduce motion" with Gentle — keeps everything still. Only transform / opacity move (cheap),
// and the endless ones pause while the app is in the background.
import { settings } from './store.js';

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
// Effects (Settings → Appearance), each its own switch and all off unless you turn them on:
// glass blur, shadows and animations are the costly parts to draw — the UI lagged "no matter
// what I do" on a phone (r/Audiohubapp, 1 Dec), so the light look is the default.
/** Whether an effect is switched on: 'blur' | 'shadows'. */
export const effectOn = (k) => !!settings.get().effects?.[k];
/** 'off' | 'gentle' | 'full' — what the app does now. */
export function motionLevel() {
  // Animations are off unless switched on (then Gentle or Full).
  const m = settings.get().motion || 'off';
  if (m === 'off') return 'off';
  if (m === 'gentle' && reduced()) return 'off';
  return m;
}
const apply = () => {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  el.dataset.motion = motionLevel();
  for (const k of ['blur', 'shadows']) {
    if (effectOn(k)) el.dataset['fx' + k[0].toUpperCase() + k.slice(1)] = '1';
    else delete el.dataset['fx' + k[0].toUpperCase() + k.slice(1)];
  }
};
if (typeof document !== 'undefined') {
  apply();
  settings.subscribe(apply);
  try {
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', apply);
  } catch {}
  // Nothing animates while you can't see it.
  document.addEventListener('visibilitychange', () => {
    const hidden = document.visibilityState === 'hidden';
    document.documentElement.classList.toggle('app-hidden', hidden);
    // Back in view: nudge the page to draw again (a blank grey page until tapped, owner 29 Dec).
    if (!hidden) requestAnimationFrame(() => {
      const h = document.documentElement.style; // opacity, not transform: fixed bars stay put
      h.opacity = '0.999';
      requestAnimationFrame(() => (h.opacity = ''));
    });
  });
}
const on = () => motionLevel() !== 'off';

/** Two rings spreading out from a button (skip 15 / 30), and the icon gives a small turn. */
export function ripple(el) {
  if (!el || !on()) return;
  for (const delay of [0, 120]) {
    const r = document.createElement('span');
    r.className = 'mo-ripple';
    r.style.animationDelay = `${delay}ms`;
    el.appendChild(r);
    setTimeout(() => r.remove(), 800);
  }
  el.classList.remove('mo-turn');
  void el.offsetWidth;
  el.classList.add('mo-turn');
}

/** A quick squash-and-bounce (the play button). */
export function squash(el) {
  if (!el || !on()) return;
  el.classList.remove('mo-squash');
  void el.offsetWidth;
  el.classList.add('mo-squash');
}

/** A few sparks flying out of a button (a like, Read later). */
export function burst(el) {
  if (!el || !on()) return;
  const n = motionLevel() === 'full' ? 16 : 12;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.className = 'mo-spark' + (i % 2 ? ' alt' : '');
    s.style.setProperty('--a', `${(i * 360) / n}deg`);
    el.appendChild(s);
    setTimeout(() => s.remove(), 650);
  }
}
