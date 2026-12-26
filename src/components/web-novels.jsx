// Discover search → "Web novels": Royal Road stories by title; "Get the book" makes an EPUB of its
// chapters on the phone (kept in Library → Ebooks) and opens it in the reader.
import { useEffect, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { toast } from './common.jsx';
import { nav } from '../lib/nav.js';
import { useStore } from '../lib/store.js';
import { savedEbooks } from '../lib/epub.js';
import { rrSearch, rrEpub } from '../sources/royalroad.js';
import { logError } from '../lib/report.js';
import { openExternal } from '../sources/summaries.js';

const cache = new Map();
export const rrBook = (s) => ({ uid: `rr:${s.id}`, source: 'rr', kind: 'text', title: s.title, author: s.author, cover: s.cover, ebookFormat: 'EPUB', link: s.link });

function Row({ s }) {
  const kept = useStore(savedEbooks)[`rr:${s.id}`];
  const [busy, setBusy] = useState('');
  const get = async () => {
    setBusy('Getting the chapter list…');
    try {
      const fic = await rrEpub(s.id, (done, total) => setBusy(`Chapter ${done} of ${total}…`));
      const book = rrBook({ ...s, title: fic.title || s.title, author: fic.author || s.author, cover: fic.cover || s.cover });
      const { keepBytes } = await import('../lib/epub.js');
      await keepBytes(book, fic.bytes, 'EPUB');
      if (fic.more > 0) toast(`The first chapters are in; ${fic.more} more are on Royal Road`);
      nav.push('reader', { book });
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy('');
    }
  };
  return (
    <div class="src-row free-row">
      {s.cover ? <img class="wn-cover" src={s.cover} alt="" loading="lazy" /> : <span class="wn-cover" />}
      <div class="free-open">
        <b>{s.title}</b>
        <small>{busy || [s.author, s.chapters && `${s.chapters} chapters`, 'Royal Road · free'].filter(Boolean).join(' · ')}</small>
      </div>
      {kept ? (
        <button class="pill small" onClick={() => nav.push('reader', { book: kept.book ? { ...rrBook(s), ...kept.book } : rrBook(s) })}>
          <Icon name="book" size={14} /> Read
        </button>
      ) : (
        <button class="pill small" disabled={!!busy} onClick={get}>
          {busy ? <span class="spinner small" /> : <Icon name="download" size={14} />} Get the book
        </button>
      )}
    </div>
  );
}

export function WebNovels({ term }) {
  const q = String(term || '').trim();
  const [hits, setHits] = useState(() => cache.get(q) || null);
  const [error, setError] = useState('');
  useEffect(() => {
    setError('');
    if (q.length < 3) return setHits(null);
    if (cache.has(q)) return setHits(cache.get(q));
    let alive = true;
    setHits(null);
    const t = setTimeout(
      () =>
        rrSearch(q).then(
          (r) => (cache.set(q, r.slice(0, 5)), alive && setHits(r.slice(0, 5))),
          (e) => (logError('Royal Road', e.message), alive && (setHits([]), setError(e.message || 'No answer'))),
        ),
      700,
    );
    return () => ((alive = false), clearTimeout(t));
  }, [q]);
  if (q.length < 3) return null;
  return (
    <section class="web-novels">
      <h3 class="section-label pad">Web novels</h3>
      {!hits && !error && <p class="muted small pad">Searching Royal Road…</p>}
      {/* Royal Road's human check (Cloudflare) isn't something the app gets past: the site itself, in your browser. */}
      {error && (/403|just a moment|human/i.test(error) ? (
        <p class="muted small pad">
          Royal Road asks for a human check, so the app can't search it.{' '}
          <button class="link-btn" onClick={() => openExternal(`https://www.royalroad.com/fictions/search?title=${encodeURIComponent(q)}`)}>
            Search on Royal Road ↗
          </button>
        </p>
      ) : (
        <p class="muted small pad">Royal Road didn’t answer: {error}</p>
      ))}
      {hits && !hits.length && !error && <p class="muted small pad">No web novels on Royal Road for “{q}”.</p>}
      {(hits || []).map((s) => (
        <Row key={s.id} s={s} />
      ))}
    </section>
  );
}
