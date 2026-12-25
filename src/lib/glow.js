// The cover's colours for the page behind it (Dipash's glowColors / shade / washTargets).
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const css = (c) => `rgb(${c.map(Math.round).join(' ')})`;

/** Average colour of the cover's upper and lower half, from a 24 px copy. Colourful pixels
    count more than grey ones; near-black and near-white are skipped. Null if there is none. */
export function halves(img) {
  const n = 24;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, n, n);
  const d = x.getImageData(0, 0, n, n).data; // throws if the image came without CORS
  const avg = (from, to) => {
    const s = [0, 0, 0];
    let w = 0;
    for (let i = from * n * 4; i < to * n * 4; i += 4) {
      const max = Math.max(d[i], d[i + 1], d[i + 2]);
      const min = Math.min(d[i], d[i + 1], d[i + 2]);
      if (max < 20 || min > 240) continue;
      const k = 0.15 + (max - min) / 255;
      for (let j = 0; j < 3; j++) s[j] += d[i + j] * k;
      w += k;
    }
    return w ? s.map((v) => v / w) : null;
  };
  const top = avg(0, n / 2) || avg(0, n);
  return top && { top, bottom: avg(n / 2, n) || top };
}

/** The same hue, with saturation and brightness kept inside a range that text reads well on. */
function shade(rgb, satMin, satMax, briMin, briMax) {
  const max = Math.max(...rgb), min = Math.min(...rgb), diff = max - min;
  const s = clamp((max ? diff / max : 0) * 1.25, satMin, satMax);
  const v = clamp((max / 255) * 0.7, briMin, briMax) * 255;
  return rgb.map((c) => v * (1 - s * (diff ? (max - c) / diff : 0)));
}

const lum = (c) => c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

/** The glow's three colours for a page: full strength, or softer when a bright cover would make
    the small text hard to read (4.5:1 against every colour the text can sit on). */
export function glowFor(g, { light, bg, text, muted, accent }) {
  const words = [text, mix(muted, text, 0.35), mix(accent, text, 0.35)]; // as in journal.css
  let out;
  for (let k = 1; k >= 0; k -= 0.04) {
    const soft = (c) => mix(bg, c, k);
    const top = soft(light ? g.top : mix(bg, shade(g.top, 0.5, 0.85, 0.3, 0.46), 0.8));
    const bottom = soft(light ? g.bottom : mix(bg, shade(g.bottom, 0.5, 0.85, 0.24, 0.38), 0.68));
    const glint = soft(shade(g.top, 0.4, 0.75, 0.5, 0.65));
    const under = light
      ? [mix(mix(mix(bg, top, 0.22), bottom, 0.22), top, 0.28), mix(mix(bg, bottom, 0.22), top, 0.28), mix(mix(bg, top, 0.22), top, 0.28)]
      : [mix(top, glint, 0.27), mix(mix(top, bottom, 0.42), glint, 0.27), mix(bottom, glint, 0.27)];
    out = { top, bottom, glint, k };
    if (under.every((u) => words.every((w) => contrast(w, u) >= 4.5))) break;
  }
  return out;
}

/** Puts the glow on the page; null clears it. page: { light, bg, text, muted, accent }, colours as [r, g, b]. */
export function setGlow(g, page) {
  const r = document.documentElement;
  if (!g) {
    delete r.dataset.glow;
    return;
  }
  const c = glowFor(g, page);
  r.style.setProperty('--g-top', css(c.top));
  r.style.setProperty('--g-bottom', css(c.bottom));
  r.style.setProperty('--g-light', css(c.glint));
  r.dataset.glow = page.light ? 'light' : 'dark';
}
