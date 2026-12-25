import { useEffect, useMemo, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';

const REPO_URL = 'https://raw.githubusercontent.com/TrexxyMon/Cinder-Extensions/main/repo.json';
const REPO_PAGE = 'https://github.com/TrexxyMon/Cinder-Extensions';
const CATEGORIES = [
  ['all', 'All'],
  ['books', 'Ebooks'],
  ['audiobook', 'Audiobooks'],
  ['comics', 'Comics'],
  ['manga', 'Manga'],
  ['webnovel', 'Webnovels'],
  ['magazine', 'Magazines'],
];

function categoryOf(extension) {
  const values = [extension.contentType, ...(Array.isArray(extension.contentTypes) ? extension.contentTypes : [])].map((x) => String(x || '').toLowerCase());
  if (values.some((x) => /audio/.test(x))) return 'audiobook';
  if (values.some((x) => /ebook|book/.test(x))) return 'books';
  if (values.some((x) => /manga/.test(x))) return 'manga';
  if (values.some((x) => /comic/.test(x))) return 'comics';
  if (values.some((x) => /webnovel|webfiction/.test(x))) return 'webnovel';
  if (values.some((x) => /magazine/.test(x))) return 'magazine';
  return 'other';
}

function safeScriptUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ['raw.githubusercontent.com', 'cdn.jsdelivr.net'].includes(url.hostname) ? url.href : '';
  } catch {
    return '';
  }
}

/**
 * Read-only browser for the public Cinder extension repository.
 * Cinder scripts are deliberately not evaluated by Audiohub: they depend on Cinder's
 * privileged runtime and need explicit Audiohub adapters before they can be installed.
 */
export function CinderCatalog() {
  const [repo, setRepo] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [showAll, setShowAll] = useState(false);

  const load = async () => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(REPO_URL, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`Repository returned HTTP ${response.status}`);
      const data = await response.json();
      if (!data || !Array.isArray(data.extensions)) throw new Error('The repository manifest has an unexpected format');
      const unique = new Map();
      for (const item of data.extensions) {
        if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
        // Ebook-download extensions are left out entirely: several of them are sites AudioYam never lists.
        if (item.contentType === 'books' || (Array.isArray(item.contentTypes) && item.contentTypes.includes('ebook'))) continue;
        if (!unique.has(item.id)) unique.set(item.id, item);
      }
      setRepo({ ...data, extensions: [...unique.values()] });
    } catch (e) {
      setError(e?.message || 'Could not load the Cinder repository');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (repo?.extensions || []).filter((item) => {
      const matchesCategory = category === 'all' || categoryOf(item) === category;
      const text = [item.name, item.id, item.description, item.language, item.contentType, ...(Array.isArray(item.contentTypes) ? item.contentTypes : [])].join(' ').toLowerCase();
      return matchesCategory && (!q || text.includes(q));
    });
  }, [repo, query, category]);

  const visible = showAll ? filtered : filtered.slice(0, 30);

  return (
    <div class="cinder-catalog">
      <div class="set-row">
        <div>
          <b>{repo?.name || 'Cinder Extensions'}</b>
          <small>{repo ? `${repo.extensions.length} extensions in the repository` : 'Community extension catalogue'}</small>
        </div>
        <button class="pill small" onClick={load} disabled={busy}>{busy ? <span class="spinner small" /> : 'Refresh'}</button>
      </div>
      <p class="muted small">Browse the complete public repository. Cinder scripts are not run inside Audiohub; each source needs a compatible Audiohub adapter before it can be installed.</p>
      <input value={query} placeholder="Search extensions…" onInput={(e) => setQuery(e.currentTarget.value)} autocapitalize="off" autocorrect="off" />
      <div class="chips cinder-filters">
        {CATEGORIES.map(([key, label]) => (
          <button class={'pill small' + (category === key ? ' active' : '')} onClick={() => { setCategory(key); setShowAll(false); }}>{label}</button>
        ))}
      </div>
      {error && (
        <div class="raw-box">
          <p class="muted">{error}</p>
          <button class="pill small" onClick={load} disabled={busy}>Try again</button>
        </div>
      )}
      {repo && (
        <>
          <p class="muted small">{filtered.length} matching extension{filtered.length === 1 ? '' : 's'} · Source: <a href={REPO_PAGE} target="_blank" rel="noopener noreferrer">Cinder Extensions on GitHub</a></p>
          {visible.map((item) => {
            const script = safeScriptUrl(item.scriptUrl);
            const categoryName = categoryOf(item);
            return (
              <div class="set-row cinder-extension" key={item.id}>
                <span class="addon-logo"><Icon name="puzzle" size={18} /></span>
                <div>
                  <b>{item.name}</b>
                  <small>v{item.version || '—'} · {item.language || 'Unknown language'} · {categoryName === 'other' ? item.contentType || 'Other' : categoryName}</small>
                  {item.description && <small>{item.description}</small>}
                  <small class="muted">Cinder runtime required · not directly installable in Audiohub</small>
                  {item.isAdult && <small class="muted">Adult content extension</small>}
                </div>
                {script && <a class="pill small" href={script} target="_blank" rel="noopener noreferrer">Script</a>}
              </div>
            );
          })}
          {filtered.length > 30 && !showAll && <button class="btn ghost-wide" onClick={() => setShowAll(true)}>Show all {filtered.length} results</button>}
          {filtered.length === 0 && <p class="muted pad-s">No extensions match this search.</p>}
        </>
      )}
    </div>
  );
}
