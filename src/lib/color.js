import { hashHue } from './format.js';

const memo = new Map();

// Extract a vivid average colour from a cover image. Falls back to a title-derived hue
// when the image can't be read (no CORS, missing cover, ...).
export function coverColor(src, seed = '') {
  const fallback = `hsl(${hashHue(seed || src || '')} 70% 55%)`;
  if (!src) return Promise.resolve(fallback);
  if (memo.has(src)) return memo.get(src);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    const done = (c) => resolve(c || fallback);
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        const n = 24;
        c.width = c.height = n;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, n, n);
        const d = ctx.getImageData(0, 0, n, n).data;
        let r = 0, g = 0, b = 0, w = 0;
        for (let i = 0; i < d.length; i += 4) {
          const R = d[i], G = d[i + 1], B = d[i + 2];
          const max = Math.max(R, G, B), min = Math.min(R, G, B);
          const sat = max ? (max - min) / max : 0;
          const weight = 0.15 + sat * sat * 3 * (max > 40 && max < 245 ? 1 : 0.2);
          r += R * weight; g += G * weight; b += B * weight; w += weight;
        }
        done(vivid(r / w, g / w, b / w));
      } catch {
        done(null);
      }
    };
    img.onerror = () => done(null);
    setTimeout(() => done(null), 6000);
    img.src = src;
  });
  memo.set(src, p);
  return p;
}

function vivid(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0;
  const l = (max + min) / 2;
  const d = max - min;
  let s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  h = Math.round(h * 60 + 360) % 360;
  s = Math.min(1, Math.max(0.45, s * 1.4));
  const L = Math.min(0.62, Math.max(0.45, l));
  return `hsl(${h} ${Math.round(s * 100)}% ${Math.round(L * 100)}%)`;
}

const glowMemo = new Map();
const hsl = (h, s, l) => `hsl(${Math.round(h)} ${Math.round(s)}% ${Math.round(l)}%)`;

/**
 * Three colours from a cover for the flowing page glow (as in Dipash): its strongest hue and a second,
 * clearly different one (or a neighbour of the first when the cover has only one). Strong and clear,
 * never muddy. A tiny 24 px copy is read, so it costs almost nothing.
 */
export function coverGlow(src, seed = '') {
  const h0 = hashHue(seed || src || '');
  const fallback = { a: hsl(h0, 78, 52), b: hsl((h0 + 48) % 360, 78, 50), c: hsl((h0 + 320) % 360, 72, 48), fb: true };
  if (!src) return Promise.resolve(fallback);
  if (glowMemo.has(src)) return glowMemo.get(src);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    let settled = false;
    const done = (c) => !settled && ((settled = true), resolve(c || fallback));
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 24;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, 24, 24);
        const d = ctx.getImageData(0, 0, 24, 24).data;
        const bins = new Array(24).fill(0);
        const lum = new Array(24).fill(0);
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
          const max = Math.max(r, g, b), min = Math.min(r, g, b), dl = max - min;
          if (dl < 0.12 || max < 0.18) continue; // greys and near-blacks say nothing about the colour
          let h = max === r ? ((g - b) / dl) % 6 : max === g ? (b - r) / dl + 2 : (r - g) / dl + 4;
          h = (h * 60 + 360) % 360;
          // by how much of the cover has the colour (owner, 2 Jan: a blue cover glowed only green)
          const k = Math.floor(h / 15) % 24, w = dl * (0.3 + max);
          bins[k] += w;
          lum[k] += w * ((max + min) / 2);
        }
        const smooth = bins.map((v, i) => v + 0.5 * (bins[(i + 23) % 24] + bins[(i + 1) % 24]));
        const first = smooth.indexOf(Math.max(...smooth));
        if (smooth[first] <= 0) return done(null);
        let second = -1;
        smooth.forEach((v, i) => {
          const gap = Math.min(Math.abs(i - first), 24 - Math.abs(i - first));
          if (gap >= 4 && bins[i] > bins[first] * 0.03 && (second < 0 || v > smooth[second])) second = i; // a truly different colour (60°+)
        });
        let third = -1;
        smooth.forEach((v, i) => {
          const far = (j) => j < 0 || Math.min(Math.abs(i - j), 24 - Math.abs(i - j)) >= 4;
          if (far(first) && far(second) && second >= 0 && bins[i] > bins[first] * 0.02 && (third < 0 || v > smooth[third])) third = i;
        });
        const hueA = first * 15 + 7.5;
        const hueB = second < 0 ? (hueA + 40) % 360 : second * 15 + 7.5;
        const hueC = third < 0 ? (hueA + 320) % 360 : third * 15 + 7.5;
        const lA = Math.min(60, Math.max(46, (lum[first] / (bins[first] || 1)) * 100));
        done({ a: hsl(hueA, 85, lA), b: hsl(hueB, 80, second < 0 ? lA - 6 : 52), c: hsl(hueC, 78, 50) });
      } catch {
        done(null);
      }
    };
    img.onerror = () => done(null);
    setTimeout(() => done(null), 6000);
    img.src = src;
  });
  glowMemo.set(src, p);
  return p;
}
