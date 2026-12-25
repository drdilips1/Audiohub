// Journal design: the cover's colours glowing softly behind the page (book page, player, the day's
// feature). One still layer of gradients; remembered per cover; the plain page if the cover can't
// be read. The last screen to ask wins; leaving it clears the glow (or gives the one below back).
import { useEffect } from 'preact/hooks';
import { settings, useStore } from './store.js';
import { loadImage } from './image.js';
import { halves, setGlow } from './glow.js';

const seen = new Map(); // cover → its halves (or null)
const stack = [];

const rgb = (v) => {
  const m = String(v).match(/\d+(\.\d+)?/g);
  if (m && m.length >= 3) return m.slice(0, 3).map(Number);
  const h = /#([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(v);
  return h ? [h[1], h[2], h[3]].map((x) => parseInt(x, 16)) : [128, 128, 128];
};
function page() {
  const cs = getComputedStyle(document.documentElement);
  const get = (k) => {
    // var() values can be colour names or color-mix: let the browser resolve them.
    const el = document.createElement('i');
    el.style.color = cs.getPropertyValue(k).trim() || '#808080';
    document.body.appendChild(el);
    const c = getComputedStyle(el).color;
    el.remove();
    return rgb(c);
  };
  return { light: document.documentElement.dataset.mode === 'light', bg: get('--bg'), text: get('--text'), muted: get('--muted'), accent: get('--accent') };
}

function read(url) {
  if (seen.has(url)) return Promise.resolve(seen.get(url));
  return loadImage(url)
    .then(
      (src) =>
        new Promise((ok) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            let h = null;
            try {
              h = halves(img);
            } catch {}
            ok(h);
          };
          img.onerror = () => ok(null);
          img.src = src;
        })
    )
    .catch(() => null)
    .then((h) => (seen.set(url, h), h));
}

function show() {
  const top = stack[stack.length - 1];
  if (!top) return setGlow(null);
  read(top.url).then((h) => stack[stack.length - 1] === top && (h ? setGlow(h, page()) : setGlow(null)));
}

/** Glow from this cover while the calling screen is shown (Journal design, Dynamic colour on). */
export function useCoverGlow(url) {
  const st = useStore(settings);
  const on = st.design === 'journal' && st.dynamicColor !== false && !!url;
  useEffect(() => {
    if (!on) return;
    const me = { url };
    stack.push(me);
    show();
    return () => {
      const i = stack.indexOf(me);
      if (i >= 0) stack.splice(i, 1);
      show();
    };
  }, [on, url, st.journalPalette, st.mode, st.palette, st.accent]);
}
