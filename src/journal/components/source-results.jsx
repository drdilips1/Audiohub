import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../../components/icons.jsx';
import { toast } from './common.jsx';
import { searchSources, sourceAddons, fmtSize, sourceLabel } from '../sources/sourceaddons.js';
import { cloud, getDetails } from '../sources/index.js';
import { settings, useStore, useStoreKey, debrid, library, toggleLibrary, progress, persisted } from '../../lib/store.js';
import { resultLang } from '../../lib/booklang.js';
import { LANGS } from '../lib/freeclassics.js';
import { nav } from '../lib/nav.js';
import * as player from '../lib/player.js';
import { waitlist, wait, cancel } from '../lib/waitlist.js';
import { canDownload, downloadBook } from '../lib/downloads.js';
import { translit } from '../../lib/translit.js';
import { translatedTitle } from '../../lib/translations.js';
import { booksIn, MARKETS } from '../../sources/catalogs.js';
import * as qb from '../sources/qbit.js';
import { cleanTitle, providerName } from '../sources/debrid.js';
import { mainTitle, searchTitle, surname } from '../../lib/match.js';
import { FreeStreams } from './free-streams.jsx';
import { comicJson } from '../lib/comicjson.js';

// Search words for your tracker: the book's main title and the author's surname (what a
// tracker's search matches best). Without a book (Discover search), the torrent's own
// name, cut down to its title part.
const trackerWords = (name, book) => {
  if (book?.title) {
    return `${searchTitle(book.title)} ${surname(book.author)}`.trim();
  }
  const clean = cleanTitle(name).replace(/\b(19|20)\d{2}\b/g, ' ');
  const parts = clean.split(/\s[-–]\s/).map((x) => x.trim()).filter(Boolean);
  // "Author - Title" or "Title - Author": keep both short parts, drop anything after.
  return mainTitle(parts.slice(0, 2).join(' ')).split(/\s+/).slice(0, 8).join(' ');
};
import { openExternal, openInApp, openReaderScreen } from '../sources/summaries.js';
import { directEbookFile, directReaderBook, loadCloudEbook, savedEbooks, cloudReaderBook, probeEbook } from '../lib/epub.js';
import { Capacitor, registerPlugin } from '@capacitor/core';

const WebPlugin = registerPlugin('InkwellWeb');
const canSaveFiles = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('InkwellWeb');
const MIMES = { CBZ: 'application/vnd.comicbook+zip', CBR: 'application/vnd.comicbook-rar', EPUB: 'application/epub+zip', PDF: 'application/pdf', MOBI: 'application/x-mobipocket-ebook', AZW3: 'application/vnd.amazon.ebook', DJVU: 'image/vnd.djvu' };
// iPhone / iPad: files go to the app's folder in the Files app (On My iPhone → AudioYam → AudioYam downloads).
const IosDownloads = registerPlugin('InkwellDownloads');
const iosFiles = Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('InkwellDownloads');
const filesFolder = (format) => (/^CB[ZR7T]?$/i.test(format || '') ? 'Comics' : 'Ebooks');
async function saveToIosFiles(link, name, format) {
  const folder = filesFolder(format);
  toast(`Saving “${name}”…`);
  await IosDownloads.download({ url: link, name, folder, job: `save-${Date.now()}` });
  toast(`Saved — Files app → On My ${/iPad/.test(navigator.userAgent) || navigator.maxTouchPoints > 1 ? 'iPad' : 'iPhone'} → AudioYam → AudioYam downloads → ${folder}`);
}

/** Any ebook file into the phone's Downloads folder (open it with any reader app). */
async function saveToDownloads(link, name, format) {
  if (iosFiles) return saveToIosFiles(link, name, format);
  if (!canSaveFiles) return window.open(link, '_blank');
  await WebPlugin.saveToDownloads({ url: link, name, mime: MIMES[format] || 'application/octet-stream' });
  toast(`Saving “${name}” to Downloads — see the notification`);
}
import { shareEbook } from '../lib/kindle.js';
import { downloadLinks, releaseDetails } from '../../lib/comiclinks.js';
import { accessInfo, webSearches, issueList, seriesBook, comicPage } from '../../lib/comics.js';
import { startComicDownload, canDownloadInBackground } from '../lib/comicdl.js';
import { getJson } from '../../lib/http.js';
import { appMagnet, offerTorrentApp } from '../../lib/magnet.js';
import { sharedOk } from '../../lib/sharedfiles.js';
import { STORE } from '../../lib/edition.js';
import { appWaits, playViaApp, cancelAppWait, torrentAppReady, torrentApp as torrentAppOf } from '../lib/appwait.js';
import { foreground } from '../../lib/foreground.js';

/**
 * A series' issues (from the addon's own server), newest first. Each opens in the site's own
 * reader inside the app; an issue with real download options lists them too.
 */
function IssueList({ url, title, note, series = {}, unit = 'issue' }) {
  const [state, setState] = useState({ busy: true, list: [], error: '' });
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState('');
  const load = () => {
    setState({ busy: true, list: [], error: '' });
    comicJson(url, { fresh: true, timeout: 30000 })
      .then((d) => setState({ busy: false, list: issueList(d, url), error: '' }))
      .catch((e) => setState({ busy: false, list: [], error: e?.message || 'No answer' }));
  };
  useEffect(load, [url]);
  const shown = all ? state.list : state.list.slice(0, 12);
  return (
    <div class="dl-options issue-list">
      {state.busy ? (
        <p class="muted small">
          <span class="spinner small" /> Getting the issues…
        </p>
      ) : state.error ? (
        <p class="muted small">
          Couldn't get the issues ({state.error}).{' '}
          <button class="link-btn" onClick={load}>
            Try again
          </button>
        </p>
      ) : !state.list.length ? (
        <p class="muted small">
          No {unit}s listed for {title || 'this series'} yet.
        </p>
      ) : (
        <>
          <p class="muted small">
            {state.list.length} {unit}
            {state.list.length === 1 ? '' : 's'}, newest first{note ? ` · ${note}` : ''}
          </p>
          <ul class="dl-option-list">
            {shown.map((i) => (
              <li key={i.key}>
                <span>
                  <b>{i.title}</b>
                  <small>
                    {accessInfo(i.access)?.label || ''}
                    {i.date ? `${accessInfo(i.access) ? ' · ' : ''}${String(i.date).slice(0, 10)}` : ''}
                  </small>
                </span>
                {i.downloadsUrl && (
                  <button class="pill small ghost" onClick={() => setOpen(open === i.key ? '' : i.key)}>
                    <Icon name="download" size={14} />
                  </button>
                )}
                <button class="pill small" onClick={() => (i.pagesUrl ? nav.push('reader', { book: seriesBook(series), startChapter: i.pagesUrl }) : openInApp(i.url))} aria-label={`Read ${i.title}`}>
                  <Icon name="book" size={14} /> Read
                </button>
                {open === i.key && <DownloadOptions url={i.downloadsUrl} page={i.url} title={i.title} comic />}
              </li>
            ))}
          </ul>
          {state.list.length > 12 && (
            <button class="link-btn" onClick={() => setAll(!all)}>
              {all ? 'Show fewer' : `Show all ${state.list.length}`}
            </button>
          )}
        </>
      )}
    </div>
  );
}

// A series result as the details for its one book.
const seriesOf = (r) => ({ title: r.title, author: r.author, cover: r.cover, issuesUrl: r.issuesUrl, direction: r.direction });
// "Read", or "Continue · Chapter 13" when you've started it.
const readLabel = (mark) => (mark?.comicChapterTitle ? `Continue · ${String(mark.comicChapterTitle).split(' · ').pop()}` : 'Read');

/**
 * Searches an addon offers to open on the site itself (manifest.webSearch) — sites that can't be
 * searched by a server, e.g. GlobalComix, or your library's Comics Plus. Their own sign-in,
 * subscriptions and library checks apply there.
 */
function WebSearchLinks({ addonName, title }) {
  const addon = sourceAddons().find((a) => a.manifest.name === addonName);
  const links = webSearches(addon?.manifest, addon?.config, title).filter((l) => l.searches);
  if (!links.length) return null;
  return (
    <div class="src-web-searches">
      <span class="muted small">Also look on</span>
      {links.map((l) =>
        l.url ? (
          <button key={l.name} class="pill small ghost" onClick={() => (l.inApp ? openReaderScreen(l.url, l.name) : openInApp(l.url))} title={l.note}>
            {l.name} <Icon name="external" size={12} />
          </button>
        ) : (
          <button key={l.name} class="pill small ghost dim" onClick={() => toast(`${l.name}: add your link in Settings → Addons → ${addonName}`)} title={l.note}>
            {l.name} · add your link
          </button>
        )
      )}
    </div>
  );
}

/**
 * A release page's download options (from the addon's own server), listed inside the app.
 * Direct files can be saved with the app's usual Save to Downloads; anything else (file hosts,
 * mirrors) opens in the browser. The release page itself is always one tap away.
 */
function DownloadOptions({ url, page, title, comic = false }) {
  // A comic or ebook file the app's readers open: read it here (it's kept on the phone too).
  // The file's size (from the link, else the release's — "Size : 127 MB" on its page): progress shows "of 127 MB".
  const sizeOf = (l) => l.size || state.details?.sizeBytes || 0;
  const read = (l) =>
    nav.push('reader', { book: directReaderBook({ link: l.url, title, contentType: comic ? 'comic' : '' }, { name: safeName(l), format: l.type, size: sizeOf(l), resolve: async () => l.url }, null) });
  const [state, setState] = useState({ busy: true, links: [], error: '' });
  const [showPages, setShowPages] = useState(false);
  const load = () => {
    setState({ busy: true, links: [], error: '' });
    getJson(url, { fresh: true, timeout: 30000 })
      .then((d) => setState({ busy: false, links: downloadLinks(d, url), details: releaseDetails(d), error: '' }))
      .catch((e) => setState({ busy: false, links: [], error: e?.message || 'No answer' }));
  };
  useEffect(load, [url]);
  const safeName = (l) => `${String(title || 'Comic').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 90)}${l.type ? `.${l.type.toLowerCase()}` : ''}`;
  // Save: a comic goes to Downloads in the background and onto Library → Comics by itself (Android).
  const save = async (l) => {
    try {
      if (comic && /^CB[ZR]$/.test(l.type) && canDownloadInBackground()) {
        await startComicDownload({ url: l.url, name: safeName(l), title, size: sizeOf(l) });
        toast(`Downloading “${title}” — it goes on Library → Comics (and in Downloads) when it's done`);
      } else await saveToDownloads(l.url, safeName(l), l.type);
    } catch (e) {
      toast(e.message);
    }
  };
  const files = state.links.filter((l) => l.direct);
  const pages = state.links.filter((l) => !l.direct);
  const row = (l) => (
    <li key={l.url}>
      <span>
        <b>{l.label}</b>
        <small>
          {l.host}
          {l.type ? ` · ${l.type}` : ''}
          {l.direct ? '' : ' · opens in the browser'}
        </small>
      </span>
      {l.direct && /^(CBZ|CBR|PDF|EPUB)$/.test(l.type) && (
        <button class="pill small" onClick={() => read(l)} aria-label={`Read ${l.label} in the app`}>
          <Icon name="book" size={14} /> Read
        </button>
      )}
      {l.direct && (
        <button class="pill small ghost" onClick={() => save(l)}>
          <Icon name="download" size={14} /> Save
        </button>
      )}
      <button class="pill small ghost" onClick={() => openExternal(l.url)} aria-label={`Open ${l.label} in the browser`}>
        <Icon name="external" size={14} />
      </button>
    </li>
  );
  return (
    <div class="dl-options">
      {state.busy ? (
        <p class="muted small">
          <span class="spinner small" /> Getting the download options…
        </p>
      ) : state.error ? (
        <p class="muted small">
          Couldn't get the download options ({state.error}).{' '}
          <button class="link-btn" onClick={load}>
            Try again
          </button>
          {' · '}
          <button class="link-btn" onClick={() => openExternal(page)}>
            Open the release page
          </button>
        </p>
      ) : !state.links.length ? (
        <p class="muted small">
          No download links for this release.{' '}
          <button class="link-btn" onClick={() => openExternal(page)}>
            Open the release page
          </button>
        </p>
      ) : (
        <>
          {/* What the release is, as its page says: "CBR · 127 MB · English · 2026". */}
          {(state.details?.line || files[0]?.type) && <p class="dl-details">{[files[0]?.type, state.details?.line].filter(Boolean).join(' · ')}</p>}
          {/* Files that open here first; mirror pages (open in the browser) folded away. */}
          {files.length > 0 && <ul class="dl-option-list">{files.map(row)}</ul>}
          {!files.length && <p class="muted small">No file the app can open — these open in the browser:</p>}
          {pages.length > 0 &&
            (files.length && !showPages ? (
              <button class="link-btn" onClick={() => setShowPages(true)}>
                Other mirrors ({pages.length}) — open in the browser
              </button>
            ) : (
              <ul class="dl-option-list">{pages.map(row)}</ul>
            ))}
        </>
      )}
    </div>
  );
}

// Every service by name; the store edition shows the name you gave it.
const LABEL = new Proxy({}, { get: (_, p) => providerName(p) });

// ---- what's ready right now, for the book page's "Available" row --------------
// Results that play at once (cached in your debrid, or ready in your account) and
// direct ebook links that open in the reader, per book.
let quickNow = {};
const quickSubs = new Set();
function publishQuick(uid, value) {
  quickNow = { ...quickNow, [uid]: value };
  quickSubs.forEach((f) => f());
}
export function useQuickSources(uid) {
  const [v, setV] = useState(quickNow[uid] || null);
  useEffect(() => {
    const f = () => setV(quickNow[uid] || null);
    quickSubs.add(f);
    f();
    return () => quickSubs.delete(f);
  }, [uid]);
  return v;
}

// Torrents that turned out to hold only an ebook (no audio): never offered as "Play now" again.
const NOT_AUDIO_KEY = 'audiohub_not_audio';
const notAudio = new Set((() => {
  try {
    return JSON.parse(localStorage.getItem(NOT_AUDIO_KEY) || '[]');
  } catch {
    return [];
  }
})());
const hashOf = (r) => String(r?.hash || /btih:([a-z0-9]+)/i.exec(r?.magnet || '')?.[1] || '').toLowerCase();
const isNotAudio = (r) => !!hashOf(r) && notAudio.has(hashOf(r));
function markNotAudio(r, uid) {
  const h = hashOf(r);
  if (!h) return;
  notAudio.add(h);
  try {
    localStorage.setItem(NOT_AUDIO_KEY, JSON.stringify([...notAudio].slice(-300)));
  } catch {}
  const q = uid && quickNow[uid];
  if (q) publishQuick(uid, { ...q, instant: (q.instant || []).filter((x) => hashOf(x.r) !== h), fetch: (q.fetch || []).filter((x) => hashOf(x.r) !== h) });
}

/** Play a source result straight away (from the Available row). */
export async function quickPlay(r, via, book, onStatus) {
  let stub;
  try {
    stub = await cloud.prepareMagnet(via, r, (text) => onStatus?.(text));
  } catch (e) {
    if (!/ebook, not an audiobook/.test(e.message || '')) throw e;
    // The release name looked like an audiobook but it's only the ebook: drop it from Play now.
    markNotAudio(r, book?.uid);
    throw new Error('That copy is only the ebook, not the audiobook — removed it from Play now');
  }
  const details = await getDetails({ ...stub, title: book?.title || stub.title, author: book?.author || r.author || stub.author, cover: book?.cover || stub.cover });
  nav.openOverlay('player');
  player.playBook(details, { exact: true }); // the copy you tapped, not the phone's
}
export const readerBookFor = (r, book) => {
  const f = directEbookFile(r);
  return f ? directReaderBook(r, f, book) : null;
};
const SHORT = new Proxy({}, { get: (_, p) => (!STORE && p === 'realdebrid' ? 'RD' : providerName(p)) });

// A readable name for a release: "A.Tale.of.Two.Cities.Charles.Dickens.Audiobook.MP3-JD07"
// becomes "A Tale of Two Cities Charles Dickens" (the full name stays in small type below).
const prettyName = (t) => {
  const raw = String(t || '');
  let s = cleanTitle(raw);
  if (!/\s/.test(raw)) s = s.replace(/\s-\s?[A-Za-z0-9]{2,10}$/, '');
  return s.replace(/\b\d{2,3} ?kb(ps)?\b/gi, ' ').replace(/\s+/g, ' ').trim() || raw;
};
const FORMAT = /\b(m4b|m4a|mp3|flac|aac|opus|ogg|epub|pdf|mobi|azw3?|cbz)\b/i;
const formatOf = (r) => (String(r.format || '').match(FORMAT) || String(r.title || '').replace(/[._]+/g, ' ').match(FORMAT) || [])[1]?.toUpperCase() || '';
// Comics sources (contentType 'comic') are reading, not listening: shown with the ebooks.
const isEbookResult = (r) => r.contentType === 'ebook' || r.contentType === 'comic' || sourceLabel(r.addon) === 'Ebook' || /^(EPUB|PDF|MOBI|AZW3?|CBZ)$/.test(formatOf(r)) || qb.isEbookName(`${r.title} ${r.format || ''}`);
// Rows shown per section before "Show more".
const TOP = 3;

// The language chosen above the results ('' = all); kept for the next book.
const langPick = persisted('resultLang', '');
const langName = (c) => (LANGS.find((l) => l[0] === c)?.[1] || c.toUpperCase()).split(' · ').pop();

/** Results from installed source addons, with Add-to-debrid and Play actions. */
export function SourceResults({ title: rawTitle = '', author: rawAuthor = '', query: rawQuery = '', book = null, heading = true, onCounts, kindExtra = null, compact = false }) {
  // Source sites list Hindi books in Latin letters.
  const title = translit(rawTitle);
  const author = translit(rawAuthor);
  const query = translit(rawQuery);
  const st = useStore(settings);
  const pick = useStore(langPick);
  useStore(debrid);
  const [groups, setGroups] = useState({});
  const [pending, setPending] = useState(false);
  const [account, setAccount] = useState(new Map());
  const [showDead, setShowDead] = useState(false);
  const [showMobi, setShowMobi] = useState(false);
  const [showLoose, setShowLoose] = useState(false);
  // "Search German releases": the book's title in Discover's "Books in" language, searched only
  // when tapped (one search per source, nothing in the background).
  const inLang = useStore(booksIn);
  const market = MARKETS[inLang];
  const [other, setOther] = useState({ state: '', title: '', results: {} });
  const [moreAudio, setMoreAudio] = useState(false);
  const [moreEbooks, setMoreEbooks] = useState(false);
  // Audio or Ebook: one list at a time (user, 28 Nov — the page was a long column of big cards).
  const [kind, setKind] = useState('');
  // Already on your Audiobookshelf server? Say so before anything is added or downloaded again.
  const [onServer, setOnServer] = useState(null);
  useEffect(() => {
    setOnServer(null);
    if (!title || book?.source === 'abs') return;
    qb.onServer({ title, author }).then(setOnServer).catch(() => {});
  }, [title, author]);
  const refreshAccount = () => cloud.accountStatus().then(setAccount).catch(() => {});
  const count = sourceAddons().length;
  const provider = cloud.preferredProvider(st.debridPreferred);
  // Every connected service, preferred one first.
  const providers = cloud.connectedProviders(st.debridPreferred);

  const lastQuery = useRef(query);
  const mounted = useRef(true);
  useEffect(() => () => (mounted.current = false), []);
  const search = (only = null) => {
    setPending(true);
    const q = lastQuery.current;
    return foreground(searchSources(
      // The book's whole title too: comic sources search by it (sourceaddons.js runOnce).
      { title, author, query, fullTitle: translit(String(book?.title || rawTitle).replace(/[\[(][^\])]*[\])]/g, ' ').replace(/\s+/g, ' ').trim()) },
      (name, results, error, slow) => {
        if (mounted.current && lastQuery.current === q) setGroups((g) => ({ ...g, [name]: { results, error, slow } }));
        // Seeders the source didn't give: asked from TorBox, filled in when they come.
        const unknown = (results || []).filter((r) => r.seeders == null && r.hash);
        if (unknown.length)
          cloud.torrentSeeds(unknown.map((r) => r.hash)).then((seeds) => {
            if (!Object.keys(seeds).length || !mounted.current || lastQuery.current !== q) return;
            setGroups((g) => {
              const cur = g[name];
              if (!cur) return g;
              const fill = (r) => (r.seeders == null && seeds[r.hash] != null ? { ...r, seeders: seeds[r.hash] } : r);
              return { ...g, [name]: { ...cur, results: cur.results.map(fill) } };
            });
          });
      },
      only
    )).then(() => mounted.current && lastQuery.current === q && setPending(false));
  };
  useEffect(() => {
    if (!count || !(title || query)) return;
    // A refined title (details loaded) keeps what's already shown until new results arrive;
    // a new search (typed query) starts clean.
    if (lastQuery.current !== query) (setGroups({}), setOther({ state: '', title: '', results: {} }));
    lastQuery.current = query;
    setPending(true);
    // Wait until typing settles so half-typed words don't use up the addon's search allowance.
    const t = setTimeout(() => {
      search();
      refreshAccount();
    }, query && !title ? 900 : 0);
    return () => clearTimeout(t);
  }, [title, author, query, count]);

  // Your tracker (Settings → Tracker): open a search for this book there.
  const trackerSite = qb.available && qb.tracker.get().url ? qb.trackerName() : '';
  const trackerFilter = trackerSite ? qb.trackerFilterLabel() : '';
  const searchOther = async () => {
    const q = lastQuery.current;
    setOther({ state: 'looking', title: '', results: {} });
    const t = translit(await translatedTitle(title, author, inLang));
    if (!mounted.current || lastQuery.current !== q) return;
    if (!t) return setOther({ state: 'none', title: '', results: {} });
    setOther({ state: 'searching', title: t, results: {} });
    const named = market[1].replace(/^./, (c) => c.toUpperCase());
    await searchSources({ title: t, author, query: '' }, (name, results) => {
      if (!results?.length || !mounted.current || lastQuery.current !== q) return;
      // Found by that language's title: in that language unless the release says otherwise.
      setOther((o) => ({ ...o, results: { ...o.results, [name]: results.map((r) => (r.language ? r : { ...r, language: named })) } }));
    });
    if (mounted.current && lastQuery.current === q) setOther((o) => ({ ...o, state: 'done' }));
  };
  // Each source's results, with what the other-language search found added (no repeats).
  const entries = [...new Set([...Object.keys(groups), ...Object.keys(other.results)])].map((name) => {
    const g = groups[name] || { results: [] };
    const extra = other.results[name];
    if (!extra) return [name, g];
    const seen = new Set((g.results || []).map((r) => r.hash || r.title));
    return [name, { ...g, results: [...(g.results || []), ...extra.filter((r) => !seen.has(r.hash || r.title))] }];
  });
  const otherFound = Object.values(other.results).reduce((n, l) => n + l.length, 0);
  const total = entries.reduce((a, [, g]) => a + g.results.filter((r) => !r.loose).length, 0);
  // Results nobody is seeding can't be downloaded unless the service already has them.
  // Audiobook sources (torrents your debrid / home server can fetch) first; plain
  // download links (e.g. ebook sites) after. Order within each kind is kept.
  // Results that may be a different book (see sameBook in sourceaddons.js) wait behind a button.
  const everything = entries.flatMap(([, g]) => g.results);
  // Loose matches are counted and shown in their own tab (audio ones under Audio, ebooks under Ebook).
  const looseEbook = (r) => (!(r.magnet || r.hash) && !!(directEbookFile(r) || qb.isEbookName(`${r.title} ${r.format || ''} ${r.link || ''}`))) || isEbookResult(r);
  const looseAll = everything.filter((r) => r.loose);
  const looseCount = looseAll.length;
  const allLangs = everything.filter((r) => showLoose || !r.loose).sort((a, b) => Number(!(a.magnet || a.hash)) - Number(!(b.magnet || b.hash)));
  // Languages among the results, most first; a chip row shows when there's more than one.
  const langCounts = {};
  for (const r of allLangs) langCounts[resultLang(r)] = (langCounts[resultLang(r)] || 0) + 1;
  const langs = Object.keys(langCounts).sort((a, b) => langCounts[b] - langCounts[a]);
  const langOn = langs.length > 1 && langCounts[pick] ? pick : '';
  const all = langOn ? allLangs.filter((r) => resultLang(r) === langOn) : allLangs;
  const alive = (r) => r.seeders > 0 || r.seeders == null || !(r.magnet || r.hash) || r.cache?.any || account.has(r.hash);
  // MOBI / AZW3: the app's reader can't open them and Amazon no longer takes them by
  // e-mail — kept out of the way unless you ask (other reader apps do open them).
  const kindleOnly = (r) => /^(MOBI|AZW3?)$/.test(formatOf(r) || directEbookFile(r)?.format || '');
  const hiddenMobi = all.filter((r) => kindleOnly(r) && (showDead || alive(r))).length;
  const visible = (showDead ? all : all.filter(alive)).filter((r) => showMobi || !kindleOnly(r));
  const hiddenDead = all.length - all.filter(alive).length;
  // Torrents (audiobooks) first; plain download links (mostly ebooks) fold away under a button.
  // Only real ebooks fold away; an audiobook page link (no magnet) stays in the main list with an Open button.
  const ebookLink = (r) => !(r.magnet || r.hash) && !!(directEbookFile(r) || qb.isEbookName(`${r.title} ${r.format || ''} ${r.link || ''}`));
  const isLink = (g) => g.items.every(ebookLink);
  const allGroups = groupResults(visible);
  const linkGroups = allGroups.filter(isLink);
  const shownGroups = allGroups.filter((g) => !isLink(g));
  // On screen: audiobooks first, then ebooks (torrents and direct links alike), top few of each as full cards.
  const ebookGroups = allGroups.filter((g) => g.items.every((r) => ebookLink(r) || isEbookResult(r)));
  const readyNow = (r) =>
    (r.magnet || r.hash) && providers.find((p) => r.cache?.[p] || (p === 'realdebrid' && r.cache?.any && !r.cache?.torbox) || account.get(r.hash)?.ready);
  // Across all sources: ready to play first, then the best-seeded.
  const best = (a, b) =>
    Number(!!readyNow(b.items[0])) - Number(!!readyNow(a.items[0])) || Math.max(...b.items.map((r) => r.seeders || 0)) - Math.max(...a.items.map((r) => r.seeders || 0));
  ebookGroups.sort(best);
  const audioGroups = allGroups.filter((g) => !ebookGroups.includes(g)).sort(best);
  const item = (g) =>
    g.items.length > 1 && !g.key.startsWith('h:') ? (
      <SourceFolder key={g.key} g={g} provider={provider} providers={providers} book={book} account={account} onChanged={refreshAccount} />
    ) : (
      <SourceRow key={g.items[0].key} r={withAlso(g)} provider={provider} providers={providers} book={book} inAccount={account.get(g.items[0].hash)} onChanged={refreshAccount} first={g === audioGroups[0]} compact={compact} />
    );
  // Folded: the best three from EACH source, so one busy source can't hide another (owner, 28 Dec).
  const topEach = (groups) => {
    const keep = new Set(bySource(groups).flatMap(([, gs]) => gs.slice(0, TOP)));
    return groups.filter((g) => keep.has(g));
  };
  const section = (name, groups, more, setMore, top = topEach(groups)) =>
    groups.length > 0 && (
      <div class="src-sec">
        <div class="src-sec-head">
          <span>{compact ? 'Through your services' : name}</span>
          {!compact && <small>{groups.length}</small>}
        </div>
        {/* Folded: the best three of each source as one list, the first marked Best (the source is
            named on each row). Open: a heading per source (AudiobookBay, Knaben…), its results under it. */}
        {!more && <div class="src-list src-best">{top.map(item)}</div>}
        {more && bySource(groups).map(([src, gs]) => (
          <div class="src-group" key={src}>
            <div class="src-group-head">
              <span>{sourceLabel(src) || 'Other'}</span>
              <small>{gs.length} {gs.length === 1 ? 'result' : 'results'}</small>
            </div>
            <WebSearchLinks addonName={src} title={book?.title || title || query} />
            <div class="src-list">{gs.map(item)}</div>
          </div>
        ))}
        {groups.length > top.length && (
          <button class="src-more" onClick={() => setMore(!more)}>
            {more ? (
              'Show fewer'
            ) : (
              <span class="src-more-text">
                <b>
                  Show all {groups.length} {name.toLowerCase()}
                </b>
                <small>{moreFrom(groups.filter((g) => !top.includes(g)))}</small>
              </span>
            )}
            <Icon name={more ? 'up' : 'down'} size={14} />
          </button>
        )}
      </div>
    );

  // Tell the Available row what plays at once and which ebook links open in the reader.
  const readyVia = (r) =>
    providers.find((p) => r.cache?.[p] || (p === 'realdebrid' && r.cache?.any && !r.cache?.torbox) || account.get(r.hash)?.ready);
  const instant = shownGroups
    .map((g) => g.items[0])
    .filter((r) => (r.magnet || r.hash) && readyVia(r) && r.contentType !== 'ebook' && !isNotAudio(r) && !qb.isEbookName(`${r.title} ${r.format || ''}`))
    .map((r) => ({ r, via: readyVia(r) }));
  const readable = linkGroups
    .flatMap((g) => g.items)
    .filter((r) => /^(EPUB|PDF)$/.test(directEbookFile(r)?.format || ''));
  // Audiobooks with seeders that aren't ready yet: your debrid service fetches them first.
  const fetchable = provider
    ? shownGroups
        .map((g) => g.items[0])
        
        .filter((r) => (r.magnet || r.hash) && !readyVia(r) && (r.seeders == null || r.seeders > 0) && r.contentType !== 'ebook' && !isNotAudio(r) && !qb.isEbookName(`${r.title} ${r.format || ''}`))
        .map((r) => ({ r, via: provider }))
    : [];
  const quickKey = `${instant.map((x) => x.r.key + x.via).join()}|${readable.map((r) => r.key).join()}|${fetchable.map((x) => x.r.key).join()}`;
  useEffect(() => {
    if (book?.uid) publishQuick(book.uid, { instant: instant.slice(0, 3), readable: readable.slice(0, 2), fetch: instant.length ? [] : fetchable.slice(0, 2), pending });
  }, [quickKey, pending, book?.uid]);

  // The list shown: the one you picked; else audio (an audiobook app), or ebooks when that's all
  // there is — or when the book is an ebook.
  const ebookFirst = ebookGroups.length > 0 && (!audioGroups.length || book?.kind === 'text');
  const showKind = kind || (ebookFirst ? 'ebook' : 'audio');
  const looseHere = looseAll.filter((r) => (showKind === 'ebook') === looseEbook(r)).length;

  // Free to stream shows for an audiobook even when the addons found only ebooks or nothing at all
  // (it sat in the Audio tab, which isn't there then; owner, 28 Dec).
  const freeHere = !STORE && !!title && !book?.comic && book?.kind !== 'text';
  const freeOwn = freeHere && !audioGroups.length;
  if (!count)
    return freeOwn && !pending ? (
      <section class="source-results">
        {onCounts && <Counts n="nothing found" on={onCounts} />}
        <FreeStreams title={title} author={author} compact={compact} />
      </section>
    ) : null;

  return (
    <section class={'source-results' + (compact ? ' cp' : '')}>
      {onCounts && <Counts n={[audioGroups.length && `${audioGroups.length} audio`, ebookGroups.length && `${ebookGroups.length} ebook`].filter(Boolean).join(' · ') || (pending ? '' : 'nothing found')} on={onCounts} />}
      {(heading || trackerSite) && (
        <div class="src-head">
          {heading ? (
            <h3 class="section-label">
              Sources
              {audioGroups.length + ebookGroups.length > 0 && (
                <small class="src-counts">
                  {[audioGroups.length && `${audioGroups.length} audio`, ebookGroups.length && `${ebookGroups.length} ebook`].filter(Boolean).join(' · ')}
                </small>
              )}
            </h3>
          ) : (
            <span />
          )}
          {trackerSite && (title || query) && <TrackerMini site={trackerSite} filter={trackerFilter} words={title ? trackerWords('', { title, author }) : query} ebook={qb.isEbookName(query)} />}
        </div>
      )}
      {langs.length > 1 && (
        <div class="src-chips src-langs" role="group" aria-label="Language">
          {['', ...langs].map((c) => (
            <button key={c} class={'chip' + (langOn === c ? ' on' : '')} aria-pressed={langOn === c} onClick={() => langPick.set(c)}>
              {c ? `${langName(c)} ${langCounts[c]}` : 'All'}
            </button>
          ))}
        </div>
      )}
      {onServer && (
        <button class="on-server" onClick={() => nav.push('book', { book: onServer })}>
          <Icon name="check" size={16} />
          <span>
            <b>Already on your Audiobookshelf</b>
            <small>{onServer.title} — open it there instead of adding it again</small>
          </span>
        </button>
      )}
      {((audioGroups.length > 0 && ebookGroups.length > 0) || kindExtra) && (
        <div class="src-kind" role="tablist">
          {audioGroups.length > 0 && ebookGroups.length > 0 && (
            <>
              <button class={showKind === 'audio' ? 'on' : ''} onClick={() => setKind('audio')}>
                Audio {audioGroups.length}
              </button>
              <button class={showKind === 'ebook' ? 'on' : ''} onClick={() => setKind('ebook')}>
                Ebook {ebookGroups.length}
              </button>
            </>
          )}
          {/* e.g. the book's StoryShots summary, beside the tabs (owner, 28 Dec). */}
          {kindExtra}
        </div>
      )}
      {/* Only when there's something a debrid service could fetch (torrents) — not for link-only results like comics. */}
      {!provider && !torrentAppReady() && visible.some((r) => r.magnet || r.hash) && (
        <button class="btn ghost-wide" onClick={() => nav.tab('settings')}>
          <Icon name="link" size={16} /> {STORE ? 'Connect your cloud service (Settings) to play these' : 'Connect TorBox or Real-Debrid to play these'}
        </button>
      )}
      {pending && !total && !looseCount && (
        <p class="muted pad-s">
          <span class="spinner small" />{' '}
          {(() => {
            // Only the sources still searching, shrinking as each answers (the full list stayed up the whole time).
            const all = sourceAddons().map((a) => a.manifest.name);
            const left = all.filter((n) => !groups[n] || (groups[n].slow && !groups[n].results?.length && !groups[n].error));
            const answered = all.length - left.length;
            if (!all.length) return 'Searching your addons…';
            return `${answered ? 'Still searching' : 'Searching'} ${left.join(', ')}…${answered ? ` · ${answered} of ${all.length} answered` : ''}`;
          })()}
        </p>
      )}
      {entries.some(([, g]) => g.slow) && (
        <p class="src-errors">
          <span class="spinner small" />{' '}
          {entries
            .filter(([, g]) => g.slow)
            .map(([name]) => sourceLabel(name))
            .filter((n, i, all) => all.indexOf(n) === i)
            .join(', ')}{' '}
          slow to answer — still trying…
        </p>
      )}
      {entries.some(([, g]) => g.error) && (
        <p class="src-errors">
          {entries
            .filter(([, g]) => g.error)
            .map(([name, g]) => {
              // Some messages already start with the source's name ("X isn't answering"): not twice.
              const msg = friendlyError(g.error);
              return String(msg).startsWith(sourceLabel(name)) ? msg : `${sourceLabel(name)} ${msg}`;
            })
            .join(' · ')}{' '}
          <button
            class="link-btn src-retry"
            onClick={() => {
              const failed = entries.filter(([, g]) => g.error).map(([name]) => name);
              setGroups((g) => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, failed.includes(k) ? { results: [], error: null } : v])));
              search(failed);
            }}
          >
            Try again
          </button>
        </p>
      )}
      {!pending && !total && entries.length > 0 && <p class="muted pad-s">{looseCount ? 'No results that are clearly this book.' : 'No source results.'}</p>}
      {showKind === 'audio' && section('Audiobooks', audioGroups, moreAudio, setMoreAudio)}
      {freeHere && (showKind === 'audio' || freeOwn) && <FreeStreams title={title} author={author} compact={compact} />}
      {showKind === 'ebook' && section('Ebooks', ebookGroups, moreEbooks, setMoreEbooks)}
      {market && title && author && !book?.comic && !pending && (
        <button class="btn ghost-wide src-other" disabled={!!other.state} onClick={searchOther}>
          {other.state === 'looking' ? (
            <><span class="spinner" /> Finding its {market[2]} title…</>
          ) : other.state === 'searching' ? (
            <><span class="spinner" /> Searching “{other.title}”…</>
          ) : other.state === 'none' ? (
            `No ${market[2]} title found for this book`
          ) : other.state === 'done' ? (
            otherFound ? `${otherFound} ${market[2]} release${otherFound === 1 ? '' : 's'} added above` : `No ${market[2]} releases for “${other.title}”`
          ) : (
            <><Icon name="search" size={16} /> Search {market[2]} releases</>
          )}
        </button>
      )}
      {looseHere > 0 && (
        <button class="btn ghost-wide" onClick={() => setShowLoose(!showLoose)}>
          {showLoose ? 'Hide' : 'Show'} {looseHere} loose {showKind === 'ebook' ? 'ebook' : 'audiobook'} match{looseHere === 1 ? '' : 'es'} (may be other books)
        </button>
      )}
      {hiddenMobi > 0 && (
        <button class="btn ghost-wide" onClick={() => setShowMobi(!showMobi)}>
          {showMobi ? 'Hide' : 'Show'} {hiddenMobi} MOBI / AZW3 ebook{hiddenMobi === 1 ? '' : 's'} (only other reader apps open these)
        </button>
      )}
      {hiddenDead > 0 && (
        <button class="btn ghost-wide" onClick={() => setShowDead(!showDead)}>
          {showDead ? 'Hide' : 'Show'} {hiddenDead} result{hiddenDead === 1 ? '' : 's'} with no seeders
        </button>
      )}
    </section>
  );
}

function seedClass(n) {
  return n >= 10 ? 'good' : n > 0 ? 'low' : 'none';
}

const warmedCopies = new Map(); // `${hash}|${provider}` -> { at, details }: the BEST copy, ready to play

function SourceRow({ r, provider, providers = [], book, inAccount, onChanged, first = false, compact = false }) {
  const [extra, setExtra] = useState(false); // RD, links and tracker search, behind ⋯
  const [busy, setBusy] = useState(null); // 'add:<provider>' | 'play'
  const [status, setStatus] = useState(null); // { text, pct (0..1) | null }
  const [links, setLinks] = useState(null); // { provider, name, files: [{ name, size, url?, err? }], zip, zipUrl? }
  const waiting = useStore(waitlist).find((w) => w.hash === r.hash);
  useStore(qb.qbitSent);
  useStore(qb.qbit);
  const acc = (p) => inAccount?.both?.[p] || (inAccount?.provider === p ? inAccount : null);
  const cachedOn = (p) => !!(r.cache?.[p] || (p === 'realdebrid' && r.cache?.any && !r.cache?.torbox));
  const readyOn = (p) => cachedOn(p) || !!acc(p)?.ready;
  // Play through whichever service already has it; otherwise the preferred one.
  const playVia = providers.find(readyOn) || provider;
  const ready = providers.some(readyOn);
  const dead = !ready && !inAccount && r.seeders === 0 && !!(r.magnet || r.hash);
  const downloading = providers.map((p) => [p, acc(p)]).find(([, a]) => a && !a.ready);
  // The BEST copy, already ready in your account: got ready to play a few seconds after the page settles (owner,
  // 2 Jan: first plays took 4–17 s) — its file list, audio link and a warm-up of the file. Nothing is added to the account.
  const accReady = !!acc(playVia)?.ready;
  useEffect(() => {
    if (!first || !accReady || !r.hash || !playVia) return;
    const key = `${r.hash}|${playVia}`;
    if (warmedCopies.has(key)) return;
    const t = setTimeout(() => {
      warmedCopies.set(key, { at: Date.now(), details: null });
      cloud
        .prepareMagnet(playVia, r, () => {})
        .then((stub) => getDetails({ ...stub, title: book?.title || stub.title, author: book?.author || r.author || stub.author, cover: book?.cover || stub.cover }))
        .then((d) => player.prepare(d))
        .then((d) => {
          const w = warmedCopies.get(key);
          if (w && d?.tracks?.length) w.details = d;
        })
        .catch(() => warmedCopies.delete(key));
    }, 2500);
    return () => clearTimeout(t);
  }, [first, accReady, r.hash, playVia]);

  const need = () => {
    if (provider) return true;
    toast('Connect TorBox or Real-Debrid in Settings first');
    nav.tab('settings');
    return false;
  };

  // Auto-send (Settings > Home server): what you add here goes to qBittorrent too.
  const autoSend = () =>
    book?.source !== 'abs' && // this book page is your Audiobookshelf's own copy: it's there already
    qb
      .autoSendAdded({ hash: cloud.infoHash(r.magnet, r.hash), magnet: r.magnet, title: book?.title || r.title, author: book?.author || r.author || '', rawName: r.title, format: r.format })
      .then((m) => m && toast(m));

  const add = async (p) => {
    if (!need()) return;
    setBusy('add:' + p);
    setStatus({ text: `Adding to ${LABEL[p]}…`, pct: null });
    try {
      toast(await cloud.addMagnetOnly(p, r));
      autoSend(); // auto-send to the home server, if that's on
      cloud.forget();
      setTimeout(onChanged, 1500);
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(null);
      setStatus(null);
    }
  };

  // An ebook torrent: fetch it through TorBox / Real-Debrid and open it in the reader
  // (or keep it on the phone with Save).
  const readTorrent = async (via, keep = false) => {
    // No cloud service, your torrent app set up: it downloads the ebook, which opens here when done.
    if (viaApp) {
      setBusy('play');
      try {
        await playViaApp(r, book, 'text');
      } catch (e) {
        toast(e.message);
      } finally {
        setBusy(null);
      }
      return;
    }
    if (!need()) return;
    setBusy(keep === 'kindle' ? 'kindle' : keep ? 'save' : via === playVia ? 'play' : 'play:' + via);
    setStatus({ text: readyOn(via) ? `Getting it from your ${LABEL[via]}…` : 'Contacting ' + LABEL[via] + '…', pct: null });
    try {
      const stub = await cloud.prepareMagnet(via, r, (text, pct) => setStatus({ text, pct }), { ebook: true });
      autoSend();
      const details = await getDetails({ ...stub, title: book?.title || stub.title, author: book?.author || r.author || stub.author, cover: book?.cover || stub.cover });
      const files = details.ebooks || [];
      if (keep === 'kindle') {
        // Send to Kindle / another app: EPUB first (Amazon takes it by e-mail), then PDF, then anything.
        const any = files.find((f) => f.format === 'EPUB') || files.find((f) => f.format === 'PDF') || files[0];
        if (!any) throw new Error('No ebook files in this one');
        setStatus({ text: 'Downloading the ebook…', pct: null });
        await shareEbook(any, { title: book?.title || details.title || r.title });
        setStatus(null);
        return;
      }
      const file = files.find((f) => f.format === 'EPUB') || files.find((f) => f.format === 'PDF');
      if (!file) throw new Error(files.length ? `Only ${[...new Set(files.map((f) => f.format))].join(' / ')} in this one — the reader opens EPUB and PDF` : 'No ebook files in this one');
      const rb = cloudReaderBook(details, file);
      if (keep) {
        setStatus({ text: 'Saving to this phone…', pct: null });
        await loadCloudEbook(rb);
        toast('Saved — Library → Ebooks');
      } else nav.push('reader', { book: rb });
      setStatus(null);
    } catch (e) {
      setStatus(null);
      toast(e.pending ? `${e.message} — tap Read again once it's ready` : e.message);
      onChanged();
    } finally {
      setBusy(null);
    }
  };

  const play = async (chosen) => {
    // No cloud service, your torrent app set up: it downloads, the book plays when it's in your folder.
    if (viaApp && !ebookTorrent) {
      setBusy('play');
      try {
        await playViaApp(r, book);
      } catch (e) {
        toast(e.message);
      } finally {
        setBusy(null);
      }
      return;
    }
    if (!need()) return;
    const via = typeof chosen === 'string' ? chosen : playVia;
    setBusy(via === playVia ? 'play' : 'play:' + via);
    setStatus({ text: readyOn(via) ? `Getting it from your ${LABEL[via]}…` : 'Contacting ' + LABEL[via] + '…', pct: null });
    try {
      // Got ready on this page already (the BEST copy): straight to the player.
      const w = warmedCopies.get(`${r.hash}|${via}`);
      let details = w?.details && Date.now() - w.at < 15 * 60e3 ? w.details : null;
      if (details) warmedCopies.delete(`${r.hash}|${via}`);
      else {
        const stub = await cloud.prepareMagnet(via, r, (text, pct) => setStatus({ text, pct }));
        autoSend();
        setStatus({ text: 'Opening the player…', pct: 1 });
        details = await getDetails({
          ...stub,
          title: book?.title || stub.title,
          author: book?.author || r.author || stub.author,
          cover: book?.cover || stub.cover,
        });
      }
      nav.openOverlay('player');
      player.playBook(details, { exact: true });
      setStatus(null);
    } catch (e) {
      setStatus(null);
      if (e.pending) {
        wait({
          ...e.pending,
          magnet: r.magnet,
          title: r.title,
          bookTitle: book?.title || '',
          author: book?.author || r.author || '',
          cover: book?.cover || '',
        });
        toast(`${e.message} — it will start playing automatically when it's ready`);
      } else toast(e.message);
      onChanged();
    } finally {
      setBusy(null);
    }
  };

  // Save to this phone straight from the result: get it through TorBox / Real-Debrid,
  // keep it in the library, and download every part (plays offline afterwards).
  const save = async () => {
    if (!need()) return;
    const via = playVia;
    setBusy('save');
    setStatus({ text: readyOn(via) ? `Getting it from your ${LABEL[via]}…` : 'Contacting ' + LABEL[via] + '…', pct: null });
    try {
      const stub = await cloud.prepareMagnet(via, r, (text, pct) => setStatus({ text, pct }));
      autoSend();
      const details = await getDetails({
        ...stub,
        title: book?.title || stub.title,
        author: book?.author || r.author || stub.author,
        cover: book?.cover || stub.cover,
      });
      setStatus(null);
      if (!library.get()[details.uid]) toggleLibrary(details);
      toast('Saving to this phone — see the book page for progress');
      downloadBook(details)
        .then(() => toast(`Downloaded: ${details.title} — plays offline now`))
        .catch((e) => e.message !== 'cancelled' && toast(e.message));
    } catch (e) {
      setStatus(null);
      toast(e.pending ? `${e.message} — tap Save again once it's ready` : e.message);
      onChanged();
    } finally {
      setBusy(null);
    }
  };

  // Direct download links from TorBox / Real-Debrid for every file.
  const getLinks = async (via) => {
    if (!need()) return;
    setBusy('links');
    setLinks(null);
    setStatus({ text: `Getting links from ${LABEL[via]}…`, pct: null });
    try {
      const res = await cloud.downloadLinks(via, r, (text, pct) => setStatus({ text, pct }));
      autoSend();
      if (!res.files.length) throw new Error(`${LABEL[via]} lists no files for this one`);
      const files = res.files.map((f) => ({ ...f }));
      setLinks({ ...res, files });
      setStatus({ text: 'Preparing links…', pct: 0 });
      // Links are fetched up front (a few at a time) so Copy works with one tap.
      let done = 0;
      const queue = files.slice(0, 60).map((f, i) => [f, i]);
      const worker = async () => {
        while (queue.length) {
          const [f, i] = queue.shift();
          try {
            f.url = await f.resolve();
          } catch (e) {
            f.err = e.message;
          }
          done++;
          setStatus({ text: 'Preparing links…', pct: done / Math.min(files.length, 60) });
          setLinks((l) => l && { ...l, files: l.files.map((x, k) => (k === i ? { ...f } : x)) });
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      if (res.zip) {
        const zipUrl = await res.zip().catch(() => '');
        setLinks((l) => l && { ...l, zipUrl });
      }
      cloud.forget();
      onChanged();
    } catch (e) {
      toast(e.message);
    } finally {
      setStatus(null);
      setBusy(null);
    }
  };

  // While it's downloading in an account, keep the progress bar moving.
  useEffect(() => {
    if (!downloading) return;
    const t = setInterval(() => {
      cloud.forget();
      onChanged();
    }, 6000);
    return () => clearInterval(t);
  }, [!!downloading]);

  const hasMagnet = !!(r.magnet || r.hash);
  const [issues, setIssues] = useState(false); // a series' issues, shown inside the app
  // A series read as one book: where you are in it (the button says Continue · Chapter 13).
  const seriesMark = useStoreKey(progress, r.reader === 'app' && r.issuesUrl ? seriesBook(seriesOf(r)).uid : '');
  const [options, setOptions] = useState(false); // a release's download options, shown inside the app
  const ebookTorrent = hasMagnet && (r.contentType === 'ebook' || qb.isEbookName(`${r.title} ${r.format || ''}`));
  // Direct ebook links (no torrent): EPUB opens in the reader; any ebook can be saved to another app.
  const ebook = hasMagnet ? null : directEbookFile(r);
  const readable = /^(EPUB|PDF|CBZ|CBR)$/.test(ebook?.format || ''); // opens in the app's readers
  const shareDirect = async () => {
    setBusy('share');
    setStatus({ text: 'Downloading the ebook…', pct: null });
    try {
      await shareEbook(ebook, { title: book?.title || r.title });
    } catch (e) {
      toast(e.message);
    } finally {
      setStatus(null);
      setBusy(null);
    }
  };
  // Save an EPUB / PDF on the phone (read offline any time: Library → Ebooks → Downloaded).
  const rb = readable ? directReaderBook(r, ebook, book) : null;
  const kept = useStore(savedEbooks);
  const saved = !!(rb && kept[rb.uid]);
  // A file whose type the source didn't give: fetch it and see what it is. EPUB / PDF
  // open in the reader (or are kept in the app); anything else goes to Downloads.
  const unknownEbook = !hasMagnet && !ebook && /^https?:/i.test(r.link || '') && isEbookResult(r);
  const probe = async (then) => {
    setBusy(then);
    setStatus({ text: 'Looking at the file…', pct: null });
    try {
      const file = await probeEbook(r);
      const fmt = file?.format || '';
      const name = file?.name || `${String(r.title || 'Book').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 90)}`;
      if (fmt === 'EPUB' || fmt === 'PDF') {
        const rb2 = directReaderBook(r, file, book);
        if (then === 'probe-read') return nav.push('reader', { book: rb2 });
        await loadCloudEbook(rb2);
        return toast(`It's ${fmt === 'EPUB' ? 'an EPUB' : 'a PDF'} — saved on this phone (Library → Ebooks → Downloaded)`);
      }
      if (then === 'probe-read') toast(fmt ? `It's a ${fmt} file — the app can't read those, so it's going to Downloads` : "Couldn't tell what file this is — it's going to Downloads");
      await saveToDownloads(r.link, name, fmt);
    } catch (e) {
      toast(e.message);
    } finally {
      setStatus(null);
      setBusy(null);
    }
  };
  const saveEbook = async () => {
    setBusy('save-ebook');
    setStatus({ text: 'Downloading the ebook…', pct: null });
    try {
      await loadCloudEbook(rb);
      const shelf = /^CB[ZR]$/.test(rb.ebookFormat || '') ? 'Comics' : 'Ebooks';
      // Android: the one copy is in the phone's storage, Downloads/Audiohub/Comics or …/Ebooks.
      toast(`Saved on this phone — Library → ${shelf} → Downloaded${sharedOk ? ` (and in Downloads/Audiohub/${shelf})` : ''}`);
      // iPhone / iPad: a copy in the Files app too, to open with other apps.
      if (iosFiles) saveToIosFiles(r.link, ebook?.name || `${r.title}.epub`, ebook?.format).catch(() => {});
    } catch (e) {
      toast(e.message);
    } finally {
      setStatus(null);
      setBusy(null);
    }
  };
  const home = hasMagnet && qb.available && qb.configured();
  const trackerSite = qb.available && qb.tracker.get().url ? qb.trackerName() : '';
  const trackerFilter = trackerSite ? qb.trackerFilterLabel() : '';
  const homeHash = home ? cloud.infoHash(r.magnet, r.hash) : '';
  const sentHome = !!homeHash && qb.wasSent(homeHash);
  const sendHome = async () => {
    // This book page is your Audiobookshelf's own copy: it's there already.
    if (book?.source === 'abs' && !confirm(`“${book.title}” is already on your Audiobookshelf. Send it home again anyway?`)) return;
    const have = book?.source === 'abs' ? null : await qb.onServer({ title: book?.title || r.title, author: book?.author || r.author || '', rawName: r.title }).catch(() => 'down');
    if (have === 'down' && !confirm("Couldn't reach your Audiobookshelf to check whether you already have this. Send it home anyway?")) return;
    if (have && have !== 'down' && !confirm(`Your Audiobookshelf already has “${have.title}”. Send it home again anyway?`)) return;
    setBusy('home');
    try {
      toast(await qb.send({ hash: homeHash, magnet: r.magnet, title: book?.title || r.title, author: book?.author || r.author || '', rawName: r.title }));
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(null);
    }
  };

  // No TorBox / Real-Debrid and no home server: hand the torrent to a torrent app on the phone
  // (LibreTorrent, Flud…). Android shows its "Open with" list; iPhone can't, so the link is copied.
  const torrentApp = !STORE && offerTorrentApp({ hasMagnet, providers, home });
  // Your torrent app is chosen (Settings → Torrent app): the normal Play button uses it.
  const viaApp = torrentApp && torrentAppReady();
  const appName = torrentAppOf().name || 'your torrent app';
  const appWait = useStore(appWaits).find((w) => w.hash === String(r.hash || /btih:([a-z0-9]+)/i.exec(r.magnet || '')?.[1] || r.title).toLowerCase());
  const openTorrentApp = async () => {
    const link = appMagnet({ magnet: r.magnet, hash: r.hash, name: r.title });
    if (!link) return toast('This result has no magnet link to open');
    const copy = (msg) =>
      (navigator.clipboard?.writeText(link) || Promise.reject()).then(
        () => toast(msg),
        () => toast("Couldn't copy the magnet link")
      );
    if (Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('InkwellWeb')) {
      try {
        await WebPlugin.openExternal({ url: link });
      } catch {
        copy('No torrent app on this phone — the magnet link is copied. Install one (e.g. LibreTorrent) and paste it there.');
      }
      return;
    }
    if (Capacitor.isNativePlatform()) return copy('Magnet link copied — paste it into your torrent app');
    // Web: the browser offers the torrent app that handles magnet links (if there is one); copied too.
    copy('Opening your torrent app — the magnet link is copied too, in case nothing opens');
    window.location.href = link;
  };

  // The book page's compact row (owner, 28 Dec): only what differs between copies (size, language,
  // site), each service's state as one line of dots (tap one to add it there), one round button
  // (play, or fetch and play when it isn't ready), the rest behind ⋮.
  const cp = compact && hasMagnet && !viaApp;
  const cpTop = cp && (
    <div class="cp-row">
      <span class="src-fmt">{formatOf(r) || <Icon name={ebookTorrent ? 'book' : 'headphones'} size={18} />}</span>
      <div class="cp-mid">
        <b class="cp-head src-title">
          {[r.size > 0 && fmtSize(r.size), r.language].filter(Boolean).join(' · ') || prettyName(r.title)}
        </b>
        <small class="cp-sub">
          {[sourceLabel(r.addon), !STORE && r.seeders != null && `${r.seeders} seed${r.seeders === 1 ? '' : 's'}`, prettyName(r.title)].filter(Boolean).join(' · ')}
        </small>
        {(providers.length > 0 || home) && (
          <span class="cp-st">
            {providers.map((p) => {
              const a = acc(p);
              const label = a ? (a.ready ? 'in account' : `${Math.round((a.progress || 0) * 100)}%`) : cachedOn(p) ? 'instant' : 'not cached';
              return (
                <button class={readyOn(p) ? 'ok' : ''} disabled={!!busy || !!a} onClick={() => add(p)} aria-label={a ? `In your ${LABEL[p]} · ${label}` : `Add to ${LABEL[p]} (${label})`}>
                  {/* + where a tap adds it there (owner, 28 Dec); a dot where it's already there or plays now. */}
                  {busy === 'add:' + p ? <span class="spinner small" /> : a || readyOn(p) ? <i /> : <b class="cp-plus">+</b>}
                  {SHORT[p]} {label}
                </button>
              );
            })}
            {home && (
              <button class={sentHome || book?.source === 'abs' ? 'ok' : ''} disabled={!!busy} onClick={sendHome} aria-label="Send to your home server">
                {busy === 'home' ? <span class="spinner small" /> : sentHome || book?.source === 'abs' ? <i /> : <b class="cp-plus">+</b>}
                Home {sentHome ? 'sent' : book?.source === 'abs' ? 'on server' : ''}
              </button>
            )}
          </span>
        )}
      </div>
      {/* ▶ on every audio copy (owner, 28 Dec: "where is the play button?"): not ready → fetched to your
          service first, then plays; the gold ring marks the ones that play at once. */}
      <button class={'cp-go' + (ready ? ' on' : '')} disabled={!!busy} onClick={() => (ebookTorrent ? readTorrent(playVia) : play(playVia))} aria-label={(ebookTorrent ? 'Read' : ready ? 'Play' : 'Fetch and play') + (playVia ? ` through ${LABEL[playVia]}` : '')}>
        {busy === 'play' ? <span class="spinner small" /> : <Icon name={ebookTorrent ? 'book' : 'play'} size={16} class={ebookTorrent ? '' : 'tri'} />}
      </button>
      <button class={'cp-more' + (extra ? ' on' : '')} onClick={() => setExtra(!extra)} aria-label="More options">
        <Icon name={extra ? 'close' : 'more'} size={16} />
      </button>
    </div>
  );

  return (
    <div class={'src-row' + (cp ? ' cp' : '') + (ready ? ' is-ready' : '') + (dead ? ' is-dead' : '') + (isEbookResult(r) || ebook ? ' is-ebook' : '')}>
      {cpTop}
      {!cp && <div class="src-top">
        {r.cover ? (
          // A comic's cover (from its source), in place of the format badge.
          <img
            class="src-cover"
            src={r.cover}
            alt=""
            loading="lazy"
            referrerpolicy="no-referrer"
            onError={(e) => (e.currentTarget.style.visibility = 'hidden')}
            onClick={r.contentType === 'comic' ? () => nav.push('book', { book: comicPage(r) }) : undefined}
          />
        ) : (
          <span class="src-fmt">{formatOf(r) || <Icon name={r.contentType === 'comic' ? 'comic' : isEbookResult(r) || ebook ? 'book' : 'headphones'} size={18} />}</span>
        )}
        <div class="src-names">
          {/* Comics keep their brackets: "One Piece (Color)" and "One Piece" are different series. */}
          {r.contentType === 'comic' ? (
            // A comic's own page (cover, details, where to get it): tap its title or cover.
            <button class="src-title link-title" onClick={() => nav.push('book', { book: comicPage(r) })}>
              {r.title}
            </button>
          ) : (
            <div class="src-title">{prettyName(r.title)}</div>
          )}
          {(r.author || r.narrator || r.publisher) && (
            <div class="src-sub">
              {r.author || r.publisher}
              {r.narrator ? ` · read by ${r.narrator}` : ''}
            </div>
          )}
          <div class="src-meta">
            {r.size > 0 && <span>{fmtSize(r.size)}</span>}
            {/* Unknown seeds (AudiobookBay doesn't list them; TorBox fills them in when it can): nothing shown, not a '?'. */}
            {hasMagnet && r.seeders != null && !STORE && <span class={'seeds ' + seedClass(r.seeders)}>{r.seeders} seed{r.seeders === 1 ? '' : 's'}</span>}
            {r.language && <span>{r.language}</span>}
            {/* The site a result came from when one addon searches several (GetComics, …). */}
            {r.provider && <span class="src-provider">{r.provider}</span>}
            {accessInfo(r.access) && <span class={'src-access is-' + r.access}>{accessInfo(r.access).label}</span>}
            {r.year && <span>{r.year}</span>}
            {r.issueCount > 0 && <span>{r.issueCount} issues</span>}
            {(!r.provider || r.provider !== sourceLabel(r.addon)) && <span>{sourceLabel(r.addon)}</span>}
            {r.downloads?.length > 0 && (
              <span>
                {r.downloads.length} link{r.downloads.length === 1 ? '' : 's'} · {[...new Set(r.downloads.map((d) => d.host.replace(/\.(net|com|to|my)$/, '')))].slice(0, 3).join(', ')}
              </span>
            )}
          </div>
          {/* A comic's blurb (its source's description), two lines. */}
          {r.blurb && <p class="src-blurb">{r.blurb}</p>}
        </div>
      </div>}
      {!cp && hasMagnet && (providers.length > 0 || home) && (
        // One row: each service with its state (a green dot: instant / ready) — tap to add.
        <div class="src-services svc-row">
          {providers.map((p) => {
            const a = acc(p);
            const label = a ? (a.ready ? 'ready' : `${Math.round((a.progress || 0) * 100)}%`) : cachedOn(p) ? 'instant' : 'not cached';
            return (
              <button class={'svc-chip' + (readyOn(p) ? ' ok' : '') + (a ? ' in' : '')} disabled={!!busy || !!a} onClick={() => add(p)} aria-label={a ? `In your ${LABEL[p]} · ${label}` : `Add to ${LABEL[p]} (${label})`}>
                <i class="svc-dot" />
                <span>
                  <b>{SHORT[p]}</b>
                  <small>{a ? `in account · ${label}` : label}</small>
                </span>
                {!a && (busy === 'add:' + p ? <span class="spinner small" /> : <Icon name="plus" size={15} />)}
              </button>
            );
          })}
          {home && (
            <button class={'svc-chip' + (sentHome || book?.source === 'abs' ? ' ok' : '')} disabled={!!busy} onClick={sendHome} aria-label="Send to your home server">
              <i class="svc-dot" />
              <span>
                <b>Home</b>
                <small>{sentHome ? 'sent' : book?.source === 'abs' ? 'on server' : 'qBittorrent'}</small>
              </span>
              {busy === 'home' ? <span class="spinner small" /> : <Icon name={sentHome ? 'check' : 'plus'} size={15} />}
            </button>
          )}
        </div>
      )}
      {appWait && (
        <div class="src-waiting">
          <Progress
            text={
              appWait.found
                ? `Downloading in ${appWait.app} — ${appWait.kind === 'text' ? 'opens' : 'plays'} here when it's complete`
                : `Starting in ${appWait.app}… (add it there if it's asking)`
            }
            pct={appWait.found ? appWait.pct || 0 : null}
          />
          <button class="link-btn" onClick={() => cancelAppWait(appWait.hash)}>
            Cancel
          </button>
        </div>
      )}
      {torrentApp && !viaApp && (
        <div class="src-services svc-row">
          <button class="svc-chip" onClick={openTorrentApp} aria-label="Open in your torrent app">
            <i class="svc-dot" />
            <span>
              <b>Torrent app</b>
              <small>{Capacitor.getPlatform() === 'ios' ? 'copy magnet' : 'open in your app'}</small>
            </span>
            <Icon name="external" size={15} />
          </button>
        </div>
      )}
      {downloading && !status && !waiting && <Progress text={`Downloading in your ${LABEL[downloading[0]]}`} pct={downloading[1].progress} />}
      {waiting && !waiting.ready && (
        <div class="src-waiting">
          <Progress text="Will play when ready" pct={waiting.progress || 0} />
          <button class="link-btn" onClick={() => cancel(waiting.hash)}>
            Cancel
          </button>
        </div>
      )}
      {dead && <div class="src-warn">{STORE ? 'This one may not be available from your cloud service.' : 'No seeders — your debrid service may never finish downloading this one.'}</div>}
      {status && <Progress text={status.text} pct={status.pct} />}
      {options && r.downloadsUrl && <DownloadOptions url={r.downloadsUrl} page={r.link} title={r.title} comic={r.contentType === 'comic'} />}
      {issues && r.issuesUrl && (
        <IssueList
          url={r.issuesUrl}
          title={r.title}
          note={r.reader === 'browser' ? 'issues open in the site’s own reader' : r.reader === 'app' ? 'chapters open in the comic reader' : ''}
          series={seriesOf(r)}
          unit={r.reader === 'app' ? 'chapter' : 'issue'}
        />
      )}
      {(!cp || extra) && <div class={'src-actions ready' + (cp ? ' cp-extra' : '')}>
        {!hasMagnet && r.downloadsUrl ? (
          <>
            <button class={'btn primary' + (options ? ' on' : '')} onClick={() => setOptions(!options)}>
              <Icon name="download" size={16} /> Download options
            </button>
            <button class="btn secondary play-alt" onClick={() => openExternal(r.link)} aria-label="Open the release page in the browser">
              <Icon name="external" size={14} /> Release page
            </button>
          </>
        ) : !hasMagnet && (r.readingUrl || r.issuesUrl || r.access === 'metadata') ? (
          <>
            {r.issuesUrl && r.reader === 'app' && (
              // The whole series is one book: Read starts at chapter 1, Continue where you were.
              <button class="btn primary" onClick={() => nav.push('reader', { book: seriesBook(seriesOf(r)) })}>
                <Icon name="book" size={16} /> {readLabel(seriesMark)}
              </button>
            )}
            {r.issuesUrl && (
              <button class={(r.reader === 'app' ? 'btn secondary play-alt' : 'btn primary') + (issues ? ' on' : '')} onClick={() => setIssues(!issues)}>
                <Icon name="list" size={r.reader === 'app' ? 14 : 16} /> {r.reader === 'app' ? 'Chapters' : 'Issues'}
              </button>
            )}
            {r.readingUrl && r.reader !== 'app' && (
              <button class={r.issuesUrl ? 'btn secondary play-alt' : 'btn primary'} onClick={() => openInApp(r.readingUrl)} aria-label="Read on the site, inside the app">
                <Icon name="book" size={r.issuesUrl ? 14 : 16} /> Read online
              </button>
            )}
            {r.readingUrl && r.reader === 'app' && (
              // Chapters open in the app's own reader; the site's page is one tap away.
              <button class="btn secondary play-alt src-web" onClick={() => openExternal(r.readingUrl)} aria-label="Open the series page in the browser">
                <Icon name="external" size={14} />
              </button>
            )}
            {!r.readingUrl && (
              <button class={r.issuesUrl ? 'btn secondary play-alt' : 'btn primary'} onClick={() => openExternal(r.link)}>
                <Icon name="external" size={14} /> Open page
              </button>
            )}
          </>
        ) : !hasMagnet && ebook ? (
          <>
            {readable && (
              <button class="btn primary" onClick={() => nav.push('reader', { book: directReaderBook(r, ebook, book) })}>
                <Icon name="book" size={16} /> Read
              </button>
            )}
            {readable && (
              <button class="btn secondary play-alt" disabled={!!busy || saved} onClick={saveEbook} aria-label="Save to this phone">
                {busy === 'save-ebook' ? <span class="spinner" /> : <Icon name={saved ? 'check' : 'download'} size={14} />} {saved ? 'Saved' : 'Save'}
              </button>
            )}
            <button
              class={readable ? 'btn secondary play-alt' : 'btn primary'}
              disabled={!!busy}
              onClick={shareDirect}
              aria-label="Download and open in a reader app or Kindle"
            >
              {busy === 'share' ? <span class="spinner" /> : <Icon name="upload" size={readable ? 14 : 16} />}{' '}
              {readable ? 'Kindle' : 'Kindle / open in app'}
            </button>
            {!readable && (
              <button
                class="btn secondary play-alt"
                disabled={!!busy}
                onClick={() => saveToDownloads(r.link, ebook.name, ebook.format).catch((e) => toast(e.message))}
                aria-label="Save to this phone's Downloads"
              >
                <Icon name="download" size={14} /> Save
              </button>
            )}
            <a class="btn secondary play-alt src-web" href={r.link} target="_blank" rel="noopener" aria-label="Open in browser">
              <Icon name="external" size={14} />
            </a>
          </>
        ) : unknownEbook ? (
          <>
            <button class="btn primary" disabled={!!busy} onClick={() => probe('probe-read')}>
              {busy === 'probe-read' ? <span class="spinner" /> : <Icon name="book" size={16} />} Read
            </button>
            <button class="btn secondary play-alt" disabled={!!busy} onClick={() => probe('probe-save')} aria-label="Save to this phone">
              {busy === 'probe-save' ? <span class="spinner" /> : <Icon name="download" size={14} />} Save
            </button>
            <a class="btn secondary play-alt src-web" href={r.link} target="_blank" rel="noopener" aria-label="Open in browser">
              <Icon name="external" size={14} />
            </a>
          </>
        ) : !hasMagnet ? (
          <a class="btn primary" href={r.link} target="_blank" rel="noopener">
            <Icon name="external" size={16} /> Open
          </a>
        ) : (
          <>
            {!cp && <button class="btn primary" disabled={!!busy} onClick={() => (ebookTorrent ? readTorrent(playVia) : play(playVia))}>
              {busy === 'play' ? <span class="spinner" /> : <Icon name={ebookTorrent ? 'book' : 'play'} size={16} />} {ebookTorrent ? 'Read' : 'Play'}
              {providers.length > 1 && playVia ? ` · ${LABEL[playVia]}` : viaApp ? ` · ${appName}` : ''}
            </button>}
            {extra && providers
              .filter((p) => p !== playVia)
              .map((p) => (
                <button class="btn secondary play-alt" disabled={!!busy} onClick={() => (ebookTorrent ? readTorrent(p) : play(p))} aria-label={`${ebookTorrent ? 'Read' : 'Play'} through ${LABEL[p]}`}>
                  {busy === 'play:' + p ? <span class="spinner" /> : <Icon name={ebookTorrent ? 'book' : 'play'} size={14} />} {SHORT[p]}
                </button>
              ))}
            {/* Through your torrent app the book lands on the phone anyway: no separate Save / Kindle. */}
            {(canDownload || ebookTorrent) && !viaApp && (
              <button class="btn secondary play-alt" disabled={!!busy} onClick={() => (ebookTorrent ? readTorrent(playVia, true) : save())} aria-label="Save to this phone">
                {busy === 'save' ? <span class="spinner" /> : <Icon name="download" size={14} />} Save
              </button>
            )}
            {ebookTorrent && !viaApp && (
              <button class="btn secondary play-alt" disabled={!!busy} onClick={() => readTorrent(playVia, 'kindle')} aria-label="Send to Kindle or open in another app">
                {busy === 'kindle' ? <span class="spinner" /> : <Icon name="upload" size={14} />} Kindle
              </button>
            )}
            {extra && provider && (
              <button class="btn secondary play-alt" disabled={!!busy} onClick={() => (links ? setLinks(null) : getLinks(playVia))} aria-label="Download links">
                {busy === 'links' ? <span class="spinner" /> : <Icon name="link" size={14} />}
              </button>
            )}
            {!cp && (providers.length > 1 || provider || trackerSite) && (
              <button class={'btn secondary play-alt src-dots' + (extra ? ' on' : '')} onClick={() => setExtra(!extra)} aria-label="More options">
                <Icon name={extra ? 'close' : 'more'} size={16} />
              </button>
            )}
          </>
        )}
      </div>}
      {extra && trackerSite && (
        <div class="src-chips">
          <button
            class="chip tracker-chip"
            onClick={() => qb.openTracker(trackerWords(r.title, book), !!trackerFilter, qb.isEbookName(`${r.title} ${r.format || ''}`)).catch((e) => toast(e.message))}
            onContextMenu={(e) => (e.preventDefault(), trackerFilter && qb.openTracker(trackerWords(r.title, book)).catch((er) => toast(er.message)))}
            aria-label={`Search ${trackerSite} for this`}
          >
            <Icon name="search" size={12} /> {trackerSite.replace(/^www\./, '')[0].toUpperCase()}
          </button>
        </div>
      )}
      {links && (
        <LinksPanel
          links={links}
          others={providers.filter((p) => p !== links.provider)}
          onSwitch={(p) => getLinks(p)}
          onClose={() => setLinks(null)}
        />
      )}
    </div>
  );
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older WebViews: fall back to a hidden text box.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/** Direct download links for one result's files. */
function LinksPanel({ links, others, onSwitch, onClose }) {
  const [open, setOpen] = useState(links.files.length <= 8);
  const ready = links.files.filter((f) => f.url);
  const copy = async (text, what) => toast((await copyText(text)) ? `${what} copied` : 'Could not copy — long-press the link instead');
  const fileUrl = async (f) => f.url || (f.url = await f.resolve());
  return (
    <div class="links-panel">
      <div class="links-head">
        <b>Download links · {LABEL[links.provider]}</b>
        <button class="icon-btn" aria-label="Close links" onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </div>
      <small class="muted">Links are personal to your account and expire after a while — get fresh ones here any time.</small>
      <div class="links-bulk">
        {links.zipUrl && (
          <>
            <button class="pill small" onClick={() => copy(links.zipUrl, 'Folder .zip link')}>
              <Icon name="link" size={14} /> Copy whole folder (.zip)
            </button>
            <button class="pill small ghost" onClick={() => openExternal(links.zipUrl)}>
              <Icon name="download" size={14} /> Download .zip
            </button>
          </>
        )}
        {ready.length > 1 && (
          <button class="pill small" onClick={() => copy(ready.map((f) => f.url).join('\n'), `${ready.length} links`)}>
            <Icon name="link" size={14} /> Copy all {ready.length} links
          </button>
        )}
        {others.map((p) => (
          <button class="pill small ghost" onClick={() => onSwitch(p)}>
            Use {LABEL[p]} instead
          </button>
        ))}
      </div>
      {links.files.length > 8 && (
        <button class="link-btn" onClick={() => setOpen(!open)}>
          {open ? 'Hide' : 'Show'} {links.files.length} files
        </button>
      )}
      {open &&
        links.files.map((f) => (
          <div class="link-row">
            <div class="link-name">
              <span>{f.name}</span>
              <small>{f.err ? f.err : f.size > 0 ? fmtSize(f.size) : f.url ? '' : 'preparing…'}</small>
            </div>
            <button
              class="icon-btn"
              aria-label={`Copy link for ${f.name}`}
              onClick={async () => {
                try {
                  copy(await fileUrl(f), 'Link');
                } catch (e) {
                  toast(e.message);
                }
              }}
            >
              <Icon name="link" size={16} />
            </button>
            <button
              class="icon-btn"
              aria-label={`Download ${f.name}`}
              onClick={async () => {
                try {
                  openExternal(await fileUrl(f));
                } catch (e) {
                  toast(e.message);
                }
              }}
            >
              <Icon name="download" size={16} />
            </button>
          </div>
        ))}
    </div>
  );
}

/** Progress bar with a label; pct null shows an indeterminate (moving) bar. */
function Progress({ text, pct }) {
  const known = pct != null;
  const p = known ? Math.max(0, Math.min(100, Math.round(pct * 100))) : 0;
  return (
    <div class="src-progress">
      <div class="src-progress-head">
        <span>{text}</span>
        {known && <b>{p}%</b>}
      </div>
      <div class={'src-progress-track' + (known ? '' : ' indeterminate')}>
        <div style={known ? { width: Math.max(p, 3) + '%' } : null} />
      </div>
    </div>
  );
}

// "Book - 01.mp3", "Book - 02.mp3"… or several rows for the same torrent: one folder.
const baseName = (t) =>
  String(t)
    .toLowerCase()
    .replace(/\.(mp3|m4a|m4b|aac|flac|ogg|opus|wav)$/i, '')
    .replace(/\b(part|pt|chapter|ch|track|disc|cd|file)\s*\d+\b/g, ' ')
    .replace(/[\s._-]*\d{1,3}\s*(of\s*\d+)?\s*$/g, ' ')
    .replace(/^\s*\d{1,3}[\s._-]+/, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

// Torrents are grouped only by info-hash (the same torrent listed twice shows as one card;
// different torrents with the same name stay separate). Direct files of one book — part 1,
// part 2… — fold into one card.
/** The same torrent found by several sources: one row, naming them all ("EXTto + AudiobookBay"). */
const withAlso = (g) => {
  const names = [...new Set(g.items.map((r) => r.addon).filter(Boolean))];
  return names.length > 1 ? { ...g.items[0], addon: names.join(' + ') } : g.items[0];
};

/** The first few results, plus the best of each source not among them (so every source that
 *  found something shows at least once, not only under "Show more"). */
function topOf(groups) {
  const top = groups.slice(0, TOP);
  const seen = new Set(top.flatMap((g) => g.items.map((r) => r.addon)));
  for (const g of groups.slice(TOP)) {
    if (top.length >= TOP + 3) break;
    if (g.items.some((r) => !seen.has(r.addon))) {
      top.push(g);
      g.items.forEach((r) => seen.add(r.addon));
    }
  }
  return top;
}

/** Results by source, in order of each source's best result: [[name, groups]]. */
function bySource(groups) {
  const out = new Map();
  for (const g of groups) {
    const name = g.items[0]?.addon || '';
    if (!out.has(name)) out.set(name, []);
    out.get(name).push(g);
  }
  return [...out];
}

/** Which sources the hidden results come from ("from AudiobookBay, Knaben AudioBooks"). */
function moreFrom(groups) {
  const shown = new Set(topOf(groups));
  const names = [...new Set(groups.filter((g) => !shown.has(g)).flatMap((g) => g.items.map((r) => r.addon)))].filter(Boolean);
  return names.length ? `from ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` +${names.length - 3}` : ''}` : '';
}

/** Tells the page how many results there are (the Journal's folded Sources row shows them). */
function Counts({ n, on }) {
  useEffect(() => on(n), [n]);
  return null;
}

function groupResults(list) {
  const groups = [];
  const byKey = new Map();
  for (const r of list) {
    const key = r.hash ? `h:${String(r.hash).toLowerCase()}` : `t:${r.addon}:${baseName(r.title)}`;
    const alt = r.hash ? key : `t:${r.addon}:${baseName(r.title)}`;
    let g = byKey.get(key) || byKey.get(alt);
    if (!g) {
      g = { key, items: [] };
      groups.push(g);
    }
    byKey.set(key, g);
    byKey.set(alt, g);
    g.items.push(r);
  }
  return groups;
}

/** Several files of one book, folded into one card. */
function SourceFolder({ g, provider, providers, book, account, onChanged }) {
  const [open, setOpen] = useState(false);
  const first = g.items[0];
  const size = g.items.reduce((a, r) => a + (r.size || 0), 0);
  const seeds = Math.max(...g.items.map((r) => r.seeders || 0));
  return (
    <div class={'src-folder' + (open ? ' open' : '')}>
      <button class="src-folder-head" onClick={() => setOpen(!open)}>
        <Icon name="library" size={18} />
        <span class="src-folder-title">
          <b>{first.title.replace(/\.(mp3|m4a|m4b|aac|flac|ogg|opus)$/i, '').replace(/[\s._-]*(part|pt|chapter|ch|track|cd)?\s*\d{1,3}\s*$/i, '') || first.title}</b>
          <small>
            {g.items.length} files{size ? ` · ${fmtSize(size)}` : ''}
            {seeds ? ` · ${seeds} seeds` : ''} · {sourceLabel(first.addon)}
          </small>
        </span>
        <Icon name={open ? 'up' : 'down'} size={18} />
      </button>
      {open &&
        g.items.map((r) => <SourceRow key={r.key} r={r} provider={provider} providers={providers} book={book} inAccount={account.get(r.hash)} onChanged={onChanged} />)}
    </div>
  );
}

const ago = (t) => {
  const h = Math.round((Date.now() - t) / 3600e3);
  return h < 1 ? 'earlier' : h < 48 ? `${h} hour${h === 1 ? '' : 's'} ago` : `${Math.round(h / 24)} days ago`;
};
/** A short, plain reason a source gave nothing. */
function friendlyError(e) {
  if (e?.older) return `didn't answer — showing what it found ${ago(e.older)}`;
  const m = String(e?.message || e || '');
  if (/resolve host|no address associated|ENOTFOUND|getaddrinfo/i.test(m)) return "couldn't be reached — check the internet connection (a VPN's DNS can cause this)";
  if (/timed? ?out/i.test(m)) return "didn't answer in time";
  if (/failed to fetch|load failed|network/i.test(m)) return "couldn't be reached — your phone couldn't connect (Private DNS, an ad blocker or a VPN can block it)";
  if (/too many searches/i.test(m) || e?.status === 429) return 'is busy (too many searches) — try again in a minute';
  if (e?.status === 403 || /cloudflare|attention required|just a moment/i.test(m)) return "blocked the search (its Cloudflare protection) — try again later";
  if (e?.status >= 500) return `is down right now (server error ${e.status}) — try again later`;
  return m.replace(/^[^:]+:\s*/, '').slice(0, 90);
}

/** Your tracker, always at hand next to "Sources": a round badge with its initial, plus filtered / plain search. */
function TrackerMini({ site, filter, words, ebook }) {
  const name = site.replace(/^www\./, '');
  const open = (filtered) => qb.openTracker(words, filtered, ebook).catch((e) => toast(e.message));
  // One button: tap searches with your filter (FL / VIP); press and hold searches everything.
  return (
    <div class="tracker-mini" title={`Search ${name} for "${words}"${filter ? ` (${filter}; hold for all)` : ''}`}>
      <button
        class="tracker-dot"
        onClick={() => open(!!filter)}
        onContextMenu={(e) => (e.preventDefault(), filter && open(false))}
        aria-label={`Search ${name}${filter ? ` (${filter})` : ''}`}
      >
        {name[0].toUpperCase()}
      </button>
    </div>
  );
}

