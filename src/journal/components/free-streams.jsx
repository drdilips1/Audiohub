// A book's Sources → "Free to stream": the same book on LibriVox and the free sites (wpaudio.js SITES), searched
// once (title + author's surname), only exact matches; Play starts it, a tap opens its page.
import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../../components/icons.jsx';
import { toast } from './common.jsx';
import { nav } from '../lib/nav.js';
import * as player from '../lib/player.js';
import { getDetails } from '../sources/index.js';
import { SITES, fla, bab, gab, hab, aab, sameBook } from '../../sources/wpaudio.js';
import { mainTitle, surname } from '../../lib/match.js';
import { parable, available as parableHere, NAME as PARABLE } from '../../sources/parable.js';
import * as librivox from '../../sources/librivox.js';

// LibriVox (public-domain, volunteer-read) first; its search matches the start of the title.
const lv = { search: (q, title) => librivox.search(mainTitle(title)) };
const IMPL = { lv, fla, bab, gab, hab, aab, ...(parableHere() ? { par: parable } : {}) };
const NAMES = { lv: 'LibriVox', par: PARABLE, ...Object.fromEntries(Object.entries(SITES).map(([k, v]) => [k, v.name])) };
const siteOf = (h) => (h.via === 'lv' ? 'lv' : h.source);
const cache = new Map(); // query -> hits, for this session
// What the list found, shared with the book page's Ready for you card (no second search).
const found = new Map();
const foundSubs = new Set();
const keyOf = (title, author) => `${mainTitle(title)} ${surname(author || '')}`.trim();
/** The free copies FreeStreams found for this book (null until it has looked). */
export function useFreeHits(title, author) {
  const q = keyOf(title || '', author);
  const [h, setH] = useState(() => found.get(q) || cache.get(q) || null);
  useEffect(() => {
    const f = () => setH(found.get(q) || cache.get(q) || null);
    foundSubs.add(f);
    f();
    return () => foundSubs.delete(f);
  }, [q]);
  return h;
}
/** The site a free copy is on, by name (LibriVox, Parable…). */
export const freeSite = (h) => NAMES[siteOf(h)] || 'free';

/** The free copies of a book on LibriVox and the free sites (exact matches; kept for the session). Also
 *  used by the Home banner's LISTEN when you have no copy of your own (owner, 31 Dec). */
export function searchFree(title, author) {
  const q = keyOf(title || '', author);
  if (!q) return Promise.resolve([]);
  if (cache.has(q)) return Promise.resolve(cache.get(q));
  const failed = [];
  return Promise.all(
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
    found.set(q, all);
    foundSubs.forEach((f) => f());
    return all;
  });
}

export function FreeStreams({ title, author, compact = false }) {
  const q = `${mainTitle(title)} ${surname(author || '')}`.trim();
  const [hits, setHits] = useState(() => cache.get(q) || null);
  useEffect(() => {
    if (q && hits) (found.set(q, hits), foundSubs.forEach((f) => f()));
  }, [q, hits]);
  useEffect(() => {
    if (!q || cache.has(q)) return;
    let alive = true;
    searchFree(title, author).then((all) => alive && setHits(all));
    return () => (alive = false);
  }, [q]);
  // Shown only when it found the book (owner, 27 Dec): no "looking", "not on the free sites" or
  // site-error lines — a site that didn't answer is asked again next time.
  if (!q || !hits?.length) return null;
  return (
    <section class={'free-streams' + (compact ? ' cp' : '')}>
      <h3 class="section-label pad">{compact ? 'Free to stream · no account' : 'Free to stream'}</h3>
      {compact && (
        <div class="cp-grp">
          {hits.map((h) => (
            <div class="src-row cp" key={h.uid}>
              <div class="cp-row">
                <span class="src-fmt">{siteOf(h) === 'par' ? 'M4B' : 'MP3'}</span>
                <button class="cp-mid free-open" onClick={() => nav.push('book', { book: h })}>
                  <b class="cp-head">
                    {NAMES[siteOf(h)] || 'Free'} <span class="cp-free">Free</span>
                  </b>
                  <small class="cp-sub">
                    {h.author ? `${h.author} · ` : ''}
                    {siteOf(h) === 'lv' ? 'public domain, volunteers' : siteOf(h) === 'par' ? 'one file with chapters' : 'in parts'}
                  </small>
                </button>
                <button
                  class="cp-go on"
                  aria-label="Play"
                  onClick={() => {
                    toast('Getting its parts…');
                    player.openAndPlay(h, getDetails).catch((e) => toast(e.message));
                  }}
                >
                  <Icon name="play" size={16} class="tri" />
                </button>
                {/* The ⋯ slot the other rows have, kept empty so every ▶ lines up (owner, 28 Dec). */}
                <span class="cp-more" aria-hidden="true" />
              </div>
            </div>
          ))}
        </div>
      )}
      {!compact && hits.map((h) => (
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
