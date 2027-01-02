import { useEffect, useState } from 'preact/hooks';
import { coverGlow } from '../lib/color.js';
import { loadImage, imagePixels } from '../lib/image.js';
import { settings, useStore } from '../lib/store.js';

/** The cover's three glow colours ({ a, b, c }), or null until ready / with cover colours off. */
export function useCoverGlow(book) {
  const st = useStore(settings);
  const [c, setC] = useState(null);
  useEffect(() => {
    if (!book?.cover || st.dynamicColor === false) return setC(null);
    let alive = true;
    loadImage(book.cover)
      .catch(() => '')
      .then((src) => coverGlow(src, book.title))
      .then((g) => (g?.fb ? imagePixels(book.cover).then((d) => (d ? coverGlow(d, book.title) : g)) : g))
      .then((g) => alive && setC(g));
    return () => (alive = false);
  }, [book?.cover, st.dynamicColor]);
  return c;
}

/**
 * The flowing page glow in the cover's colours (like Dipash): a wash with three soft pools drifting
 * slowly across. Only transforms move (the phone's compositor does it, no repainting); the drift
 * stops by itself after two minutes, and never moves with the system's animations off.
 */
export function Glow({ book, class: cls = '' }) {
  const g = useCoverGlow(book);
  return (
    <div class={'glow ' + cls + (g ? ' on' : '')} aria-hidden="true" style={g ? { '--g1': g.a, '--g2': g.b, '--g3': g.c || g.b } : null}>
      <i />
      <i />
      <i />
    </div>
  );
}
