// A podcast whose feed address is gone (HTTP 404 / 410): said plainly, and the show looked up again
// by name — open the new feed, or move your subscription to it in one tap.
import { useEffect, useState } from 'preact/hooks';
import * as pod from '../sources/podcasts.js';
import { nav } from '../lib/nav.js';
import { toast } from './common.jsx';

/** Is this load error a feed that's gone (not a network hiccup)? */
export const feedGone = (msg) => /\b(404|410)\b|not found|\bgone\b/i.test(String(msg || ''));

const words = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
/** Shows found by name, most alike first, without the dead feed itself. */
export function likelyMoves(show, results) {
  const want = new Set(words(show.title));
  const score = (r) => words(r.title).filter((w) => want.has(w)).length / Math.max(1, want.size);
  return results
    .filter((r) => r.feedUrl && r.feedUrl !== show.feedUrl)
    .map((r) => ({ r, s: score(r) }))
    .filter((x) => x.s >= 0.5)
    .sort((a, b) => b.s - a.s)
    .slice(0, 3)
    .map((x) => x.r);
}

export function FeedGone({ show, subscribed }) {
  const [found, setFound] = useState(null);
  useEffect(() => {
    let alive = true;
    if (!show.title) return setFound([]);
    pod
      .search(show.title)
      .then((r) => alive && setFound(likelyMoves(show, r)))
      .catch(() => alive && setFound([]));
    return () => (alive = false);
  }, [show.feedUrl]);
  const move = async (to) => {
    try {
      await pod.subscribe(to);
      pod.unsubscribe(show.feedUrl);
      toast(`Now following the new feed of ${to.title}`);
      nav.back();
      nav.push('podcast', { show: to });
    } catch (e) {
      toast(e.message);
    }
  };
  return (
    <div class="feed-gone">
      <p>
        <b>This podcast's feed has moved or ended.</b>
      </p>
      <p class="muted">Its address no longer answers (it may have moved to a new host, or the show was taken down).</p>
      {found === null ? (
        <p class="muted">
          <span class="spinner small" /> Looking for it again…
        </p>
      ) : found.length ? (
        <>
          <p class="set-group">Found under a new address</p>
          {found.map((r) => (
            <div class="set-row">
              <div>
                <b>{r.title}</b>
                <small>{r.author || ''}</small>
              </div>
              {subscribed ? (
                <button class="btn small primary" onClick={() => move(r)}>
                  Switch
                </button>
              ) : (
                <button class="btn small" onClick={() => nav.push('podcast', { show: r })}>
                  Open
                </button>
              )}
            </div>
          ))}
        </>
      ) : (
        <p class="muted">Not found in the podcast directories under this name.</p>
      )}
      {subscribed && (
        <button
          class="link-btn"
          onClick={() => {
            pod.unsubscribe(show.feedUrl);
            toast('Removed from your shows');
            nav.back();
          }}
        >
          Remove it from my shows
        </button>
      )}
    </div>
  );
}
