// An OPDS catalog (Calibre-Web, Kavita, Komga, COPS, a library): its folders, its books, search,
// and a tap opens the book in the reader. Your catalogs are kept on this phone only (Settings →
// Your books → OPDS catalogs); a password never leaves it.
import { useEffect, useState } from 'preact/hooks';
import { useStore } from '../../lib/store.js';
import { TopBar, Empty, Cover, toast } from '../components/common.jsx';
import { Icon } from '../../components/icons.jsx';
import { nav } from '../lib/nav.js';
import { persisted } from '../../lib/store.js';
import { requestText } from '../../lib/http.js';
import { parseOpds, searchUrl, searchTemplate, authHeader } from '../../lib/opds.js';

/** Your catalogs: [{ id, name, url, user, pass }] — on this phone only (not synced). */
export const opdsCatalogs = persisted('opdsCatalogs', []);
export const catalogOf = (id) => opdsCatalogs.get().find((c) => c.id === id) || null;
/** How catalog books are shown: { sort: 'catalog' | 'title' | 'author', mode: 'list' | 'grid' }. */
const opdsView = persisted('opdsView', { sort: 'catalog', mode: 'list' });
const SORTS = [
  ['catalog', 'Catalog order'],
  ['title', 'Title A–Z'],
  ['author', 'Author A–Z'],
];
const lastFirst = (a) => {
  const s = String(a || '').split(/\s*(?:&|,(?=\s*\S+\s+\S)|\band\b)\s*/)[0].trim();
  return s.includes(',') ? s.toLowerCase() : s.split(/\s+/).reverse().join(' ').toLowerCase(); // first author by surname: "Aukes, Rachel & …" → "aukes", "J.N. Chaney" → "chaney j.n."
};

const hash = (s) => {
  let h = 0;
  for (const c of String(s)) h = (Math.imul(31, h) + c.charCodeAt(0)) | 0;
  return (h >>> 0).toString(36);
};
const fetchPage = (cat, url) => requestText(url, { headers: { Accept: 'application/atom+xml, application/opds+json, application/json;q=0.8, */*;q=0.5', ...(authHeader(cat) || {}) }, timeout: 20000 }).then((t) => parseOpds(t, url));

/** A book from a catalog, as the reader opens it (the file is fetched with the catalog's sign-in). */
export const opdsBook = (cat, e) => ({
  uid: 'opds:' + hash(cat.id + '|' + (e.id || e.file.url)),
  source: 'opds',
  kind: 'text',
  title: e.title,
  author: e.author || '',
  cover: e.cover || '',
  description: e.summary || '',
  ebookUrl: e.file.url,
  ebookFormat: e.file.format,
  ebookName: `${e.title}.${e.file.format.toLowerCase()}`,
  opdsCat: cat.id,
});

export function Opds({ catId, url, title }) {
  const cat = catalogOf(catId);
  const [page, setPage] = useState(null);
  const [more, setMore] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const at = url || cat?.url;
  useEffect(() => {
    if (!cat) return;
    let alive = true;
    setPage(null);
    setMore([]);
    setError('');
    fetchPage(cat, at)
      .then((p) => alive && setPage(p))
      .catch((e) => alive && setError(e.message || String(e)));
    return () => (alive = false);
  }, [at]);
  if (!cat) return <Empty icon="library" title="Catalog not found">It may have been removed in Settings.</Empty>;
  const entries = page ? [...page.entries, ...more.flatMap((p) => p.entries)] : [];
  const nextUrl = more.length ? more[more.length - 1].next : page?.next;
  const loadMore = async () => {
    setBusy(true);
    try {
      setMore([...more, await fetchPage(cat, nextUrl)]);
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };
  const search = async () => {
    const term = q.trim();
    if (!term || !page?.search) return;
    try {
      let tpl = page.search.url;
      if (!/\{searchTerms/.test(tpl)) tpl = searchTemplate(await requestText(tpl, { headers: authHeader(cat) || {}, timeout: 15000 }), tpl);
      if (!tpl) return toast("This catalog doesn't offer search");
      nav.push('opds', { catId, url: searchUrl(tpl, term), title: `“${term}”` });
    } catch (e) {
      toast(e.message);
    }
  };
  const open = (e) => {
    if (!e.file) return toast(e.other?.length ? `Only ${e.other.join(' / ')} here — the reader opens EPUB and PDF` : 'No file to read for this one');
    nav.push('reader', { book: opdsBook(cat, e) });
  };
  const navs = entries.filter((e) => e.kind === 'nav' && e.url);
  const view = useStore(opdsView);
  const books = entries.filter((e) => e.kind === 'book');
  const coll = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
  if (view.sort === 'title') books.sort((a, b) => coll.compare(a.title || '', b.title || ''));
  else if (view.sort === 'author') books.sort((a, b) => coll.compare(lastFirst(a.author), lastFirst(b.author)) || coll.compare(a.title || '', b.title || ''));
  const fmt = (e) => (e.file ? e.file.format : e.other?.join(' / ') || 'No file');
  const cover = (e) => <Cover book={{ uid: 'opds-c:' + e.id, title: e.title, author: e.author, cover: e.cover, kind: 'text' }} />;
  return (
    <div class="screen opds">
      <TopBar title={title || page?.title || cat.name} />
      {page?.search && (
        <form class="search-box small" onSubmit={(ev) => (ev.preventDefault(), search())}>
          <Icon name="search" size={18} />
          <input value={q} placeholder={`Search ${cat.name}`} onInput={(ev) => setQ(ev.currentTarget.value)} enterkeyhint="search" />
        </form>
      )}
      {error ? (
        <p class="row-note bad pad">Couldn't open the catalog: {error}</p>
      ) : !page ? (
        <p class="muted pad">
          <span class="spinner small" /> Opening {cat.name}…
        </p>
      ) : (
        <>
          {navs.length > 0 && (
            <div class="opds-list">
              {navs.map((e) => (
                <button class="opds-nav" onClick={() => nav.push('opds', { catId, url: e.url, title: e.title })}>
                  <Icon name="library" size={18} />
                  <span>
                    <b>{e.title}</b>
                    {e.summary && <small>{e.summary}</small>}
                  </span>
                  <Icon name="chevron" size={16} />
                </button>
              ))}
            </div>
          )}
          {books.length > 1 && (
            <div class="lib-tools">
              <label class="lib-pick">
                <span>Sort</span>
                <select value={view.sort} onChange={(ev) => opdsView.set((v) => ({ ...v, sort: ev.currentTarget.value }))}>
                  {SORTS.map(([k, label]) => (
                    <option value={k}>{label}</option>
                  ))}
                </select>
              </label>
              <div class="lib-views" role="group" aria-label="Show as">
                {[
                  ['list', 'list', 'a list'],
                  ['grid', 'grid', 'covers'],
                ].map(([k, icon, label]) => (
                  <button class={'icon-btn' + (view.mode === k ? ' active' : '')} aria-label={`Show as ${label}`} aria-pressed={view.mode === k} onClick={() => opdsView.set((v) => ({ ...v, mode: k }))}>
                    <Icon name={icon} size={17} />
                  </button>
                ))}
              </div>
            </div>
          )}
          {books.length > 0 &&
            (view.mode === 'grid' ? (
              <div class="opds-grid">
                {books.map((e) => (
                  <button class="opds-tile" onClick={() => open(e)} aria-label={`${e.title}${e.author ? ', ' + e.author : ''}`}>
                    {cover(e)}
                    <b>{e.title}</b>
                    <small>{e.author || fmt(e)}</small>
                  </button>
                ))}
              </div>
            ) : (
              <div class="opds-list">
                {books.map((e) => (
                  <button class="opds-book" onClick={() => open(e)}>
                    {cover(e)}
                    <span>
                      <b>{e.title}</b>
                      {e.author && <small>{e.author}</small>}
                      <small class="opds-fmt">{fmt(e)}</small>
                    </span>
                  </button>
                ))}
              </div>
            ))}
          {!entries.length && <Empty icon="library" title="Nothing here">This part of the catalog is empty.</Empty>}
          {nextUrl && (
            <button class="btn ghost-wide" disabled={busy} onClick={loadMore}>
              {busy ? <span class="spinner small" /> : 'More'}
            </button>
          )}
        </>
      )}
      <div class="footer-space" />
    </div>
  );
}
