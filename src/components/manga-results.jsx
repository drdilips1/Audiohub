// Discover search → "Manga": MangaDex series by title, read in the app's comic reader. Its own
// section (not folded among addon results), saying when MangaDex can't be reached.
import { useEffect, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { nav } from '../lib/nav.js';
import { seriesBook } from '../lib/comics.js';
import { logError } from '../lib/report.js';
import { mdSearch } from '../sources/mangadex.js';

const cache = new Map();

export function MangaResults({ term }) {
  const q = String(term || '').trim();
  const [state, setState] = useState(() => cache.get(q) || { busy: q.length >= 3, list: [], error: '' });
  useEffect(() => {
    if (q.length < 3) return setState({ busy: false, list: [], error: '' });
    if (cache.has(q)) return setState(cache.get(q));
    let alive = true;
    setState({ busy: true, list: [], error: '' });
    const t = setTimeout(
      () =>
        mdSearch(q).then(
          (list) => (cache.set(q, { busy: false, list, error: '' }), alive && setState({ busy: false, list, error: '' })),
          (e) => (logError('MangaDex', e.message), alive && setState({ busy: false, list: [], error: e.message || 'No answer' })),
        ),
      700,
    );
    return () => ((alive = false), clearTimeout(t));
  }, [q]);
  if (q.length < 3) return null;
  return (
    <section class="web-novels">
      <h3 class="section-label pad">Manga</h3>
      {state.busy && <p class="muted small pad">Searching MangaDex…</p>}
      {state.error && (
        <p class="muted small pad">
          MangaDex didn’t answer: {state.error}
          {/timed out|failed to fetch|network/i.test(state.error) && ' — some mobile networks block MangaDex; try Wi-Fi, or Private DNS dns.google in Android settings.'}
        </p>
      )}
      {!state.busy && !state.error && !state.list.length && <p class="muted small pad">No manga on MangaDex for “{q}”.</p>}
      {state.list.map((r) => (
        <div class="src-row free-row" key={r.key}>
          {r.cover ? <img class="wn-cover" src={r.cover} alt="" loading="lazy" /> : <span class="wn-cover" />}
          <div class="free-open">
            <b>{r.title}</b>
            <small>{[r.author, r.year, 'MangaDex · free'].filter(Boolean).join(' · ')}</small>
          </div>
          <button class="pill small" onClick={() => nav.push('reader', { book: seriesBook({ title: r.title, author: r.author, cover: r.cover, issuesUrl: r.issuesUrl, direction: r.direction }) })}>
            <Icon name="book" size={14} /> Read
          </button>
        </div>
      ))}
    </section>
  );
}
