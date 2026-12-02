// What the app downloads while the screen is off (Settings → Report a problem: "Screen-off
// network"). A phone copy playing for 5 hours with the screen off still moved ~770,000 Wi-Fi
// packets on 2 Dec, with no clue from where — so: each address the page asked, how often and how
// much, and the app's whole traffic as Android counts it (native players, voices, downloads too),
// to tell the page's fetching from everything else.
import { Capacitor, registerPlugin } from '@capacitor/core';

const Native = registerPlugin('InkwellPlayer');
const canCount = Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('InkwellPlayer');
const away = () => typeof document !== 'undefined' && !!document.documentElement?.dataset?.away;

let cur = null; // the screen-off stretch going on now
let last = null; // the latest finished one
const traffic = () => (canCount ? Native.traffic().catch(() => null) : Promise.resolve(null));

async function begin() {
  cur = { at: Date.now(), hosts: {}, n: 0, bytes: 0, start: await traffic() };
}
async function end() {
  if (!cur) return;
  const done = cur;
  cur = null;
  done.until = Date.now();
  done.stop = await traffic();
  last = done;
}

/** One request the page made, counted while the screen is off. */
export function countRequest(url, bytes = 0) {
  if (!cur) return;
  let host = '?';
  try {
    host = new URL(url, location.href).host || 'this app';
  } catch {}
  const h = (cur.hosts[host] ||= { n: 0, bytes: 0 });
  h.n++;
  h.bytes += bytes;
  cur.n++;
  cur.bytes += bytes;
}

if (typeof document !== 'undefined' && document.documentElement && typeof PerformanceObserver !== 'undefined' && typeof MutationObserver !== 'undefined') {
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) countRequest(e.name, e.transferSize || e.encodedBodySize || 0);
      performance.clearResourceTimings(); // the browser keeps only ~250; counted here instead
    }).observe({ type: 'resource', buffered: false });
  } catch {}
  // The Android app sets html[data-away] when the screen goes off and clears it when it's back.
  new MutationObserver(() => (away() ? !cur && begin() : cur && end())).observe(document.documentElement, { attributes: true, attributeFilter: ['data-away'] });
  if (away()) begin();
}

const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
const dur = (ms) => `${Math.floor(ms / 3600e3)} h ${Math.round((ms % 3600e3) / 60e3)} m`;

/** Report lines for the latest screen-off stretch (or the one going on). */
export function netlogLines() {
  const s = cur ? { ...cur, until: Date.now() } : last;
  if (!s) return ['Screen-off network: no screen-off time since the app started'];
  const app = s.start && s.stop ? ` · whole app: ${mb(s.stop.rx - s.start.rx)} down, ${mb(s.stop.tx - s.start.tx)} up` : '';
  const top = Object.entries(s.hosts)
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, 8)
    .map(([h, v]) => `-   ${h}: ${v.n} requests${v.bytes ? `, ${mb(v.bytes)}` : ''}`);
  return [`Screen-off network (${dur(s.until - s.at)}${cur ? ', still off' : ''}): the page asked ${s.n} times${s.bytes ? `, ${mb(s.bytes)}` : ''}${app}`, ...top];
}
