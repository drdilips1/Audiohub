// Where the page stopped scrolling, per screen, for problem reports (owner, 28 Dec: pages that won't
// scroll to the end on the phone, not seen in the browser). Numbers only; a passive listener that
// does its work once scrolling settles.
const seen = new Map(); // screen → line
let t = 0;
let inner = '';
const px = (v) => Math.round(parseFloat(v) || 0);
let probe = null;
const envBottom = () => {
  if (!probe) {
    probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;visibility:hidden;pointer-events:none;height:env(safe-area-inset-bottom,0px)';
    document.body.appendChild(probe);
  }
  return probe.offsetHeight;
};

function screenName() {
  const s = [...document.querySelectorAll('.screen')].find((e) => e.offsetParent);
  return s ? s.className.split(' ').slice(1, 3).join(' ') || 'screen' : 'none';
}

function snap() {
  const d = document.documentElement;
  const fs = [...document.querySelectorAll('.footer-space')].find((e) => e.offsetParent);
  const tb = document.querySelector('.tabbar')?.getBoundingClientRect();
  const cs = getComputedStyle(d);
  const vv = window.visualViewport;
  const line = `y ${Math.round(scrollY)} + view ${innerHeight}${vv && Math.round(vv.height) !== innerHeight ? ` (visual ${Math.round(vv.height)})` : ''} of ${d.scrollHeight} · footer ${fs ? Math.round(fs.getBoundingClientRect().height) : 'none'} · tab bar ${tb ? `${Math.round(tb.top)}–${Math.round(tb.bottom)}` : 'none'} · inset env ${envBottom()} / injected ${px(cs.getPropertyValue('--safe-area-inset-bottom'))}${inner ? ` · inner scroll ${inner}` : ''}`;
  seen.delete(screenName());
  seen.set(screenName(), line);
  while (seen.size > 4) seen.delete(seen.keys().next().value);
}

export function startScrollProbe() {
  if (typeof window === 'undefined') return;
  window.addEventListener('scroll', () => (clearTimeout(t), (t = setTimeout(snap, 400))), { passive: true });
  // A finger that scrolled something other than the page (a box with its own scroll).
  window.addEventListener(
    'touchend',
    (e) => {
      for (let x = e.target; x && x !== document.body; x = x.parentElement) {
        if (x.scrollTop > 0 && x.scrollHeight > x.clientHeight + 2) {
          inner = `${(x.className || x.tagName).toString().slice(0, 30)} ${Math.round(x.scrollTop)}/${x.scrollHeight - x.clientHeight}`;
          clearTimeout(t);
          t = setTimeout(snap, 400);
          return;
        }
      }
    },
    { passive: true },
  );
}

export const scrollLines = () => (seen.size ? ['Scroll (last screens):', ...[...seen].map(([k, v]) => `  ${k}: ${v}`)] : []);
