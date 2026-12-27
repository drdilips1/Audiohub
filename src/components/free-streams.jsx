// A book's Sources → "Free to stream": the same book on LibriVox and the free sites (wpaudio.js SITES), searched
// once (title + author's surname), only exact matches; Play starts it, a tap opens its page.
import { useEffect, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { toast } from './common.jsx';
import { nav } from '../lib/nav.js';
import * as player from '../lib/player.js';
import { getDetails } from '../sources/index.js';
import { SITES, fla, bab, gab, hab, aab, sameBook } from '../sources/wpaudio.js';
import { mainTitle, surname } from '../lib/match.js';
import { parable, available as parableHere, NAME as PARABLE } from '../sources/parable.js';
import * as librivox from '../sources/librivox.js';

// LibriVox (public-domain, volunteer-read) first; its search matches the start of the title.
const lv = { search: (q, title) => librivox.search(mainTitle(title)) };
const IMPL = { lv, fla, bab, gab, hab, aab, ...(parableHere() ? { par: parable } : {}) };
const NAMES = { lv: 'LibriVox', par: PARABLE, ...Object.fromEntries(Object.entries(SITES).map(([k, v]) => [k, v.name])) };
const siteOf = (h) => (h.via === 'lv' ? 'lv' : h.source);
const cache = new Map(); // query -> hits, for this session

export function FreeStreams({ title, author }) {
  const q = `${mainTitle(title)} ${surname(author || '')}`.trim();
  const [hits, setHits] = useState(() => cache.get(q) || null);
  useEffect(() => {
    if (!q || cache.has(q)) return;
    let alive = true;
    const failed = [];
    Promise.all(
      Object.entries(IMPL).map(([key, impl]) =>
        impl
          .search(q, title)
          .catch(() => impl.search(mainTitle(title), title))
          .catch((e) => (failed.push(`${NAMES[key]}: ${e.message || 'no answer'}`), []))
          .then((list) => list.filter((h) => sameBook(h, title, author)).slice(0, 2)),
      ),
    ).then((lists) => {
      const all = Object.assign(lists.flat(), { failed });
      // A site that didn't answer is asked again next time (not kept as "not there").
      if (!failed.length) cache.set(q, all);
      if (alive) setHits(all);
    });
    return () => (alive = false);
  }, [q]);
  if (!q) return null;
  // Always there, with what it found or why not (it used to show nothing unless it found the book).
  return (
    <section class="free-streams">
      <h3 class="section-label pad">Free to stream</h3>
      {!hits && <p class="muted small pad">Looking on LibriVox and the free audiobook sites…</p>}
      {hits && !hits.length && !hits.failed?.length && <p class="muted small pad">Not on the free sites ({Object.values(NAMES).filter(Boolean).join(', ')}).</p>}
      {hits?.failed?.map((f) => (
        <p class="muted small pad" key={f}>
          {f}
        </p>
      ))}
      {(hits || []).map((h) => (
        <div class="src-row free-row" key={h.uid}>
          <button class="free-open" onClick={() => nav.push('book', { book: h })}>
            <b>{h.title}</b>
            <small>
              {NAMES[siteOf(h)] || 'Free'}
              {h.author ? ` · ${h.author}` : ''} · {siteOf(h) === 'lv' ? 'public domain, read by volunteers' : siteOf(h) === 'par' ? 'one file with chapters, no account' : 'MP3 parts, no account'}
            </small>
          </button>
          <button
            class="pill small"
            onClick={() => {
              toast('Getting its parts…');
              player.openAndPlay(h, getDetails).catch((e) => toast(e.message));
            }}
          >
            <Icon name="play" size={14} /> Play
          </button>
        </div>
      ))}
    </section>
  );
}
