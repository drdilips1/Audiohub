// A book's Sources → "Free to stream": the same book on FullLengthAudioBooks / BookAudioBooks, searched
// once (title + author's surname), only exact matches; Play starts it, a tap opens its page.
import { useEffect, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { toast } from './common.jsx';
import { nav } from '../lib/nav.js';
import * as player from '../lib/player.js';
import { getDetails } from '../sources/index.js';
import { SITES, fla, bab, sameBook } from '../sources/wpaudio.js';
import { mainTitle, surname } from '../lib/match.js';

const IMPL = { fla, bab };
const cache = new Map(); // query -> hits, for this session

export function FreeStreams({ title, author }) {
  const q = `${mainTitle(title)} ${surname(author || '')}`.trim();
  const [hits, setHits] = useState(() => cache.get(q) || null);
  useEffect(() => {
    if (!q || cache.has(q)) return;
    let alive = true;
    Promise.all(
      Object.entries(IMPL).map(([, impl]) =>
        impl
          .search(q)
          .catch(() => impl.search(mainTitle(title)).catch(() => []))
          .then((list) => list.filter((h) => sameBook(h, title, author)).slice(0, 2)),
      ),
    ).then((lists) => {
      const all = lists.flat();
      cache.set(q, all);
      if (alive) setHits(all);
    });
    return () => (alive = false);
  }, [q]);
  if (!hits?.length) return null;
  return (
    <section class="free-streams">
      <h3 class="section-label pad">Free to stream</h3>
      {hits.map((h) => (
        <div class="src-row free-row" key={h.uid}>
          <button class="free-open" onClick={() => nav.push('book', { book: h })}>
            <b>{h.title}</b>
            <small>
              {SITES[h.source].name}
              {h.author ? ` · ${h.author}` : ''} · MP3 parts, no account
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
