// Freezes (owner, 28 Dec: the "Looking…" circle stopped and the whole app froze): when the page is
// blocked for over a second, the WebView's own long-frame report names the script that was running —
// it goes into Report a problem as [Freeze]. Costs nothing until a frame is that long (no timers).
import { logError } from './report.js';

const short = (u) => String(u || '').replace(/^.*\/assets\//, '').replace(/\?.*$/, '').slice(0, 40);

function what(e) {
  const s = (e.scripts || []).slice().sort((a, b) => b.duration - a.duration).slice(0, 3);
  if (!s.length) return 'no script named (layout / drawing)';
  return s.map((x) => `${x.sourceFunctionName || x.invoker || x.invokerType || '?'} (${short(x.sourceURL)}) ${Math.round(x.duration)} ms`).join(' · ');
}

if (typeof PerformanceObserver !== 'undefined') {
  const types = PerformanceObserver.supportedEntryTypes || [];
  try {
    if (types.includes('long-animation-frame'))
      new PerformanceObserver((list) => {
        for (const e of list.getEntries())
          if (e.duration >= 1000) logError('Freeze', `app blocked ${(e.duration / 1000).toFixed(1)} s on ${location.hash || 'home'} — ${what(e)}; layout ${Math.round(e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0)} ms`);
      }).observe({ type: 'long-animation-frame', buffered: true });
    else if (types.includes('longtask'))
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (e.duration >= 1000) logError('Freeze', `app blocked ${(e.duration / 1000).toFixed(1)} s on ${location.hash || 'home'}`);
      }).observe({ type: 'longtask', buffered: true });
  } catch {}
}
