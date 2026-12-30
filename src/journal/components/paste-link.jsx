// Paste any link in Discover's search box: a direct audio file (MP3, M4B…) plays and can be
// kept in your Library; an EPUB / PDF opens in the reader; an Internet Archive page opens
// that item; a podcast feed goes to Podcasts.
import { parseQuoteLink, openSharedQuote } from '../lib/quoteshare.js';
import { Icon } from '../../components/icons.jsx';
import { toast } from './common.jsx';
import { nav } from '../lib/nav.js';
import * as player from '../lib/player.js';
import { library, toggleLibrary, useStore } from '../../lib/store.js';
import { useEffect, useState } from 'preact/hooks';
import { fmtDuration } from '../../lib/format.js';
import { neutral } from '../../lib/edition.js';
import { bookFromFeed, keepFeedBook } from '../lib/madebooks.js';

export const isLink = (q) => /^https?:\/\/\S+$/i.test(String(q || '').trim());
const nameOf = (u) => {
  try {
    const last = decodeURIComponent(new URL(u).pathname.split('/').filter(Boolean).pop() || '');
    return last.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[._]+/g, ' ').trim() || new URL(u).hostname;
  } catch {
    return 'Link';
  }
};

/**
 * A feed: as a podcast, or as one audiobook (LibriVox, Audiobookshelf and private feeds give a
 * book as a feed) — its files in order, kept in your Library, streamed or downloaded.
 */
function FeedLink({ url }) {
  const [book, setBook] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    setBook(null);
    setErr('');
    import('../sources/podcasts.js')
      .then((m) => m.readFeed(url))
      .then((f) => alive && setBook(bookFromFeed(url, f)))
      .catch((e) => alive && setErr(e.message || "Couldn't read that feed"));
    return () => (alive = false);
  }, [url]);
  const add = () => {
    keepFeedBook(book);
    toast('Added to your Library as one audiobook');
    nav.push('book', { book });
  };
  return (
    <div class="paste-link pad">
      {book && (
        <div class="feed-book">
          {book.cover ? <img src={book.cover} alt="" /> : <span class="feed-cover" />}
          <div>
            <b>{book.title}</b>
            <small>
              {[book.author, `${book.tracks.length} ${book.tracks.length === 1 ? 'file' : 'chapters'}`, book.duration > 0 && fmtDuration(book.duration)].filter(Boolean).join(' · ')}
            </small>
          </div>
        </div>
      )}
      {!book && !err && <p class="muted small">Reading the feed…</p>}
      {err && <p class="muted small">{neutral(err)}</p>}
      <div class="paste-btns">
        {book && (
          <button class="btn primary" onClick={add}>
            <Icon name="plus" size={16} /> Add as one audiobook
          </button>
        )}
        <button class={'btn ' + (book ? 'secondary' : 'primary')} onClick={() => nav.push('podcast', { show: { feedUrl: url, title: '' } })}>
          <Icon name="mic" size={16} /> Open as a podcast
        </button>
      </div>
      {book && (
        <ol class="feed-chapters">
          {book.tracks.slice(0, 5).map((t) => (
            <li>
              <span>{t.title}</span>
              {t.duration > 0 && <i>{fmtDuration(t.duration)}</i>}
            </li>
          ))}
          {book.tracks.length > 5 && <li class="muted">…and {book.tracks.length - 5} more</li>}
        </ol>
      )}
    </div>
  );
}

export function PasteLink({ q }) {
  const lib = useStore(library);
  const url = q.trim();
  const shared = parseQuoteLink(url);
  if (shared)
    return (
      <div class="paste-link pad">
        <button class="btn primary" onClick={() => openSharedQuote(shared)}>
          <Icon name="book" size={16} /> Open this shared quote
        </button>
      </div>
    );
  const ia = url.match(/archive\.org\/(?:details|download)\/([^/?#]+)/i);
  const ebook = /\.(epub|pdf)(\?|#|$)/i.exec(url);
  // Feeds: ….rss / ….xml, …/feed, …/rss/123 (LibriVox), …/feed/slug (Audiobookshelf), ?format=rss.
  const feed = /\.(rss|xml)(\?|#|$)|\/(rss|feeds?)(\/|\?|$)|[?&](format|type)=rss/i.test(url);
  const title = nameOf(url);
  const book = { uid: 'url:' + encodeURIComponent(url), source: 'url', kind: 'audio', title, author: new URL(url).hostname.replace(/^www\./, ''), cover: '' };
  if (ia)
    return (
      <div class="paste-link pad">
        <button class="btn primary" onClick={() => nav.push('book', { book: { uid: 'ia:' + ia[1], source: 'ia', title: ia[1] } })}>
          <Icon name="book" size={16} /> Open this Internet Archive item
        </button>
      </div>
    );
  if (feed) return <FeedLink url={url} />;
  if (ebook) {
    const fmt = ebook[1].toUpperCase();
    return (
      <div class="paste-link pad">
        <button class="btn primary" onClick={() => nav.push('reader', { book: { uid: 'url:' + encodeURIComponent(url) + '#ebook', source: 'url', kind: 'text', title, ebookUrl: url, ebookName: title + '.' + ebook[1].toLowerCase(), ebookFormat: fmt } })}>
          <Icon name="book" size={16} /> Read this {fmt}
        </button>
      </div>
    );
  }
  const saved = !!lib[book.uid];
  return (
    <div class="paste-link pad">
      <p class="muted small">A link to an audio file (MP3, M4B, M4A…): play it here, and keep it in your Library to come back to.</p>
      <div class="paste-btns">
        <button
          class="btn primary"
          onClick={async () => {
            const { getDetails } = await import('../sources/index.js');
            nav.openOverlay('player');
            player.playBook(await getDetails(book)).catch?.((e) => toast(e.message));
          }}
        >
          <Icon name="play" size={16} /> Play this link
        </button>
        <button class="btn secondary" onClick={() => (toggleLibrary(book), toast(saved ? 'Removed from Library' : 'Saved to Library'))}>
          <Icon name={saved ? 'check' : 'plus'} size={16} /> {saved ? 'Saved' : 'Save'}
        </button>
      </div>
    </div>
  );
}
