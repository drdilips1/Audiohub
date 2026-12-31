import { PlayStartTimer } from '../../components/play-start.jsx';
import { lookNow, setLook } from '../../lib/look.js';
import { Native as Files, available as files, saveTextFile } from '../sources/local.js';
import { webSearches } from '../../lib/comics.js';
import { openReaderScreen, openInApp } from '../sources/summaries.js';
import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import { OpdsCard } from '../components/opds-card.jsx';
import { CloudDrivesCard } from '../components/cloud-drives-card.jsx';
import * as cd from '../sources/clouddrive.js';
import * as hn from '../sources/homenzb.js';
import * as player from '../lib/player.js';
import { createContext } from 'preact';
import { nav, useBackClose } from '../lib/nav.js';
import { GROUPS, groupOf, soloGroup, takePendingGroup } from '../lib/settingsgroups.js';
import { SettingsHome } from '../components/settings-home.jsx';
import { MORE } from '../sources/moredebrid.js';
import { smtpFor, knownServer } from '../../lib/smtp.js';
import { usenetCfg, easynewsSearch, searchIndexer, apiBase } from '../../sources/usenet.js';
import * as localSrc from '../sources/local.js';
import { PhoneButtons, usePhoneRun } from './Library.jsx';
import { ssBadges } from '../sources/storyshots.js';
import { Icon } from '../../components/icons.jsx';
import { BringCard } from '../components/bring-card.jsx';
import { toast, clearRowCache } from '../components/common.jsx';
import { AppIconPicker, canPickIcon } from '../components/app-icon.jsx';
import { kosync, koSignIn, koSignOut, DEFAULT_SERVER } from '../../lib/kosync.js';
import { settings, addons, abs, debrid, hardcover, goodreads, useStore, exportBackup, importBackup, kindle, progress, library } from '../../lib/store.js';
import { canMailHere } from '../lib/kindle.js';
import { magnetApps } from '../lib/appwait.js';
import { StorageCard } from '../components/storage-card.jsx';
import { STORE } from '../../lib/edition.js';
import { GENRES } from '../../screens/genres.js';
import { learnedTopics, forgetHero } from './Home.jsx';
import { notInterested, alreadyRead, myRatings } from '../lib/taste.js';
import { importReadList, takeGoodreadsReads } from '../lib/readlists.js';
import { aiVoiceOn, stopAnswer } from '../../lib/voiceask.js';
import { SOURCES, absSrc, addonSrc, cloud, hc, gr, sourceOrder } from '../sources/index.js';
import { clearHttpCache, isWeb, relayUrl, setRelayUrl, probeRelay, defaultRelayUrl, setSecureDns, secureDnsAvailable } from '../../lib/http.js';
import { searchSources, sourceAddons } from '../sources/sourceaddons.js';
import { ai, PROVIDERS as AI_PROVIDERS, testProvider, aiOff, aiOn } from '../lib/ai.js';
import relayCode from '../../../relay/index.ts?raw';
import { ACCENTS, PALETTES, activePalette, isInk } from '../../lib/theme.js';
import { WALLPAPERS, wallpaperUrl, saveCustom, useCustomWallpaper } from '../../lib/wallpaper.js';
import { APP_VERSION } from '../components/update.jsx';
import { ReportCard, SupportLinks } from '../components/report.jsx';
import { PROVIDERS, clearMetaCache, COVER_SOURCES, restyleCovers, undoRestyle, lastRestyle } from '../lib/meta.js';
import { AccountCard, NameRow, VoicesCard, DownloadsCard, FindOrderCard } from './settings-extra.jsx';
import { storageReport } from '../../lib/storage-trim.js';
import { UpdateCard, updateAvailable } from '../components/update.jsx';
import * as qb from '../sources/qbit.js';
import { QbitListActions } from '../components/qbit-actions.jsx';
import { TrackerCard } from './Tracker.jsx';
import { nativeExtras } from '../../lib/engine.js';
import { LOCK_BUTTONS, LOCK_DEFAULT, toggleLock } from '../../lib/lockbuttons.js';
import { pickTorrentFile } from '../../lib/torrentfile.js';
import { haptic, hasLevels, HAPTIC_LEVELS, platform } from '../../lib/haptics.js';
import { RIBBON } from '../lib/quotewidget.js';
import { HL_COLORS } from '../../lib/highlights.js';

// Which sections are open; kept while the app runs so going back to Settings keeps them.
const openSections = new Set(STORE ? ['Bring your books'] : []); // store: the one box starts open

// What's typed in Settings' search box: every section opens, and only matching settings show.
const SearchCtx = createContext('');

/** A settings group that stays collapsed until you tap its title (or a search finds it). */
// The group page being shown ('' = searching: every section, filtered).
const GroupCtx = createContext('');
const KNOWN = new Set(GROUPS.flatMap((g) => g.sections));
function Section({ icon, title, keys = '', children }) {
  const searching = !!useContext(SearchCtx);
  const page = useContext(GroupCtx);
  const [opened, setOpen] = useState(openSections.has(title));
  // On a group's page: only that group's sections (a one-section group opens straight in).
  if (!searching && page && groupOf(title, { debrid: icon === 'cloud' && !KNOWN.has(title) }) !== page) return null;
  const open = searching || opened || (!!page && soloGroup(page));
  const toggle = () => {
    if (open) openSections.delete(title);
    else openSections.add(title);
    setOpen(!open);
  };
  return (
    <section class={'set-section' + (open ? ' open' : '')} data-keys={`${title} ${keys}`}>
      <button class="set-head" aria-expanded={open} onClick={toggle}>
        <Icon name={icon} size={20} />
        <span>{title}</span>
        <Icon name="down" size={18} />
      </button>
      {open && <div class="set-card">{children}</div>}
    </section>
  );
}

/**
 * Usenet: Easynews (plays straight from it with your sign-in) and Newznab indexers (NZBgeek,
 * NinjaCentral, Treasure Maps…: their NZBs go to TorBox's or Premiumize's Usenet downloader). Kept on this phone.
 */
function UsenetCard() {
  const u = useStore(usenetCfg);
  const [en, setEn] = useState({ user: '', pass: '' });
  const [ix, setIx] = useState({ name: '', url: '', apikey: '' });
  const [busy, setBusy] = useState('');
  const enSaved = !!(u.easynews?.user && u.easynews?.pass);
  return (
    <>
      <p class="muted">Usenet results show on a book's page next to your other sources. Every language is kept (German books too).</p>
      <b class="set-sub">Easynews</b>
      {enSaved ? (
        <div class="set-row">
          <div>
            <b>{u.easynews.user}</b>
            <small>Signed in — Easynews books play straight away</small>
          </div>
          <button class="pill danger small" onClick={() => usenetCfg.set((c) => ({ ...c, easynews: { user: '', pass: '' } }))}>
            Remove
          </button>
        </div>
      ) : (
        <form
          class="set-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy('en');
            const prev = usenetCfg.get().easynews;
            usenetCfg.set((c) => ({ ...c, easynews: { user: en.user.trim(), pass: en.pass } }));
            try {
              await easynewsSearch('audiobook', { limit: 5, timeout: 30000 });
              setEn({ user: '', pass: '' });
              toast('Easynews connected');
            } catch (err) {
              // Only a refused sign-in undoes it; a slow answer keeps it (searches wait longer).
              if (err.status === 401 || err.status === 403 || /HTTP 40[13]/.test(err.message || '')) {
                usenetCfg.set((c) => ({ ...c, easynews: prev }));
                toast('Easynews rejected that username or password');
              } else {
                setEn({ user: '', pass: '' });
                toast(`Saved — Easynews didn't answer the test in time (${err.message}); book pages will try again`);
              }
            } finally {
              setBusy('');
            }
          }}
        >
          <input value={en.user} placeholder="Easynews username" autocapitalize="off" autocorrect="off" spellcheck={false} onInput={(e) => setEn({ ...en, user: e.currentTarget.value })} />
          <input type="password" value={en.pass} placeholder="Easynews password" onInput={(e) => setEn({ ...en, pass: e.currentTarget.value })} />
          <button class="btn primary" disabled={busy === 'en' || !en.user.trim() || !en.pass}>
            {busy === 'en' ? <span class="spinner" /> : <Icon name="link" size={16} />} Connect Easynews
          </button>
        </form>
      )}

      <b class="set-sub">Indexers (Newznab)</b>
      {(u.indexers || []).map((x, i) => (
        <div class="set-row">
          <div>
            <b>{x.name || apiBase(x.url)}</b>
            <small>{apiBase(x.url)} · NZBs go to your TorBox or Premiumize</small>
          </div>
          <button class="icon-btn" aria-label={`Remove ${x.name}`} onClick={() => usenetCfg.set((c) => ({ ...c, indexers: c.indexers.filter((_, j) => j !== i) }))}>
            <Icon name="trash" size={18} />
          </button>
        </div>
      ))}
      <div class="chips">
        {[
          ['NZBgeek', 'https://api.nzbgeek.info'],
          ['NinjaCentral', 'https://ninjacentral.co.za'],
          ['Treasure Maps', ''],
        ].map(([name, url]) => (
          <button type="button" class="pill small" onClick={() => setIx({ ...ix, name, url: url || ix.url })}>
            {name}
          </button>
        ))}
      </div>
      <form
        class="set-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const entry = { name: ix.name.trim() || apiBase(ix.url).replace(/^https?:\/\//, ''), url: apiBase(ix.url), apikey: ix.apikey.trim() };
          setBusy('ix');
          try {
            await searchIndexer(entry, 'book');
            usenetCfg.set((c) => ({ ...c, indexers: [...(c.indexers || []).filter((y) => apiBase(y.url) !== entry.url), entry] }));
            setIx({ name: '', url: '', apikey: '' });
            toast(`${entry.name} added`);
          } catch (err) {
            toast(`${entry.name} didn't answer: ${err.message}`);
          } finally {
            setBusy('');
          }
        }}
      >
        <input value={ix.name} placeholder="Name, e.g. NZBgeek" onInput={(e) => setIx({ ...ix, name: e.currentTarget.value })} />
        <input value={ix.url} placeholder="Indexer address (its API page shows it)" autocapitalize="off" autocorrect="off" spellcheck={false} onInput={(e) => setIx({ ...ix, url: e.currentTarget.value })} />
        <input type="password" value={ix.apikey} placeholder="API key" autocapitalize="off" autocorrect="off" spellcheck={false} onInput={(e) => setIx({ ...ix, apikey: e.currentTarget.value })} />
        <button class="btn primary" disabled={busy === 'ix' || !ix.url.trim() || !ix.apikey.trim()}>
          {busy === 'ix' ? <span class="spinner" /> : <Icon name="plus" size={16} />} Add indexer
        </button>
      </form>
      <p class="muted small">Indexer results are sent to TorBox's Usenet downloader (connect TorBox above), then play like any TorBox book — or to your own SABnzbd / NZBGet (any provider: Eweka, Newshosting…), below.</p>
      <HomeNzbCard />
    </>
  );
}

// Names for the biggest things kept in web storage (the rest by their own key).
const STORE_NAMES = { cloudDrives: 'Cloud folders and home shares', metaCache: 'Book details cache', podcastFeeds: 'Podcast feeds', playHistory: 'Play history', progress: 'Listening progress', library: 'Your library', rowCache: 'Home rows', squareCovers: 'Cover lookups', coverFrames2: 'Cover shapes', madeBooks: 'Combined / feed books', ratingsCache: 'Ratings cache', transcriptCache: 'Live text cache', xray: 'Story helper', aiCache: 'AI answers', bookmarks: 'Bookmarks', highlights: 'Highlights' };
/** Settings → Data: what fills this phone's web storage (about 5 MB), biggest first (1 Dec). */
function StorageUse() {
  const [list] = useState(() => storageReport());
  const total = list.reduce((a, x) => a + x.size, 0);
  const LIMIT = 5_000_000;
  const mb = (n) => (n < 1e5 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`);
  const top = list.slice(0, 5);
  const rest = total - top.reduce((a, x) => a + x.size, 0);
  const full = total > LIMIT * 0.85;
  return (
    <div class="store-use">
      <b>Space used on this phone</b>
      <div class={'home-prog' + (full ? ' warn' : '')}>
        <i style={{ width: `${Math.min(100, (total / LIMIT) * 100)}%` }} />
      </div>
      <small class="muted">
        {mb(total)} of about 5 MB{full ? ' — nearly full, so caches get cleared (this slows Home)' : ''}
      </small>
      {top.map((x) => (
        <div class="store-k">
          <span>{STORE_NAMES[x.key] || x.key}</span>
          <em>{mb(x.size)}</em>
        </div>
      ))}
      {rest > 0 && (
        <div class="store-k">
          <span>Everything else</span>
          <em>{mb(rest)}</em>
        </div>
      )}
    </div>
  );
}

/** Usenet → your own SABnzbd / NZBGet; finished books show up in a home share you pick (Batch 7). */
function HomeNzbCard() {
  const c = useStore(hn.homeNzb);
  const sent = useStore(hn.homeSent).items || [];
  const d = useStore(cd.drives);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    hn.refreshHome().catch(() => {});
    hn.watchHome(toast);
  }, []);
  const places = [...(d.smbs || []).map((x) => ({ k: 'smb:' + x.id, name: `${x.name} (home share)` })), ...(d.webdavs || []).map((x) => ({ k: 'wd:' + x.id, name: `${x.name} (WebDAV)` }))];
  const f = form || c;
  const set = (patch) => setForm({ ...f, ...patch });
  const play = async (item) => {
    setBusy(item.id);
    try {
      const b = await hn.bookFor(item);
      if (!b) throw new Error('Not found in that place yet — scan it in Cloud storage');
      const { getDetails } = await import('../sources/index.js');
      nav.openOverlay('player');
      player.playBook(await getDetails(b), { exact: true });
    } catch (e) {
      toast(e.message);
    }
    setBusy('');
  };
  const STATE = { queued: 'Waiting', downloading: 'Downloading', working: 'Unpacking', done: 'Done', failed: 'Failed' };
  return (
    <>
      <b class="set-sub">Home downloader (SABnzbd / NZBGet)</b>
      <form
        class="set-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const next = { ...f, url: f.url.trim(), lanUrl: f.lanUrl.trim(), apikey: (f.apikey || '').trim(), user: (f.user || '').trim(), category: (f.category || '').trim() };
          const prev = hn.homeNzb.get();
          hn.homeNzb.set(next);
          setBusy('test');
          try {
            toast(`${await hn.testHome()} — connected`);
            setForm(null);
          } catch (err) {
            hn.homeNzb.set(prev);
            toast(err.message);
          }
          setBusy('');
        }}
      >
        <div class="chips">
          {Object.entries(hn.KINDS).map(([k, name]) => (
            <button type="button" class={'pill small' + (f.kind === k ? ' active' : '')} onClick={() => set({ kind: k })}>
              {name}
            </button>
          ))}
        </div>
        <input value={f.lanUrl} placeholder={`Address on home Wi-Fi (e.g. http://192.168.1.20:${f.kind === 'nzbget' ? 6789 : 8080})`} inputMode="url" autocapitalize="off" autocorrect="off" spellcheck={false} onInput={(e) => set({ lanUrl: e.currentTarget.value })} />
        <input value={f.url} placeholder="Address away from home (Tailscale), optional" inputMode="url" autocapitalize="off" autocorrect="off" spellcheck={false} onInput={(e) => set({ url: e.currentTarget.value })} />
        {f.kind === 'nzbget' ? (
          <>
            <input value={f.user} placeholder="ControlUsername" autocapitalize="off" autocorrect="off" spellcheck={false} onInput={(e) => set({ user: e.currentTarget.value })} />
            <input type="password" value={f.pass} placeholder="ControlPassword (kept on this phone)" onInput={(e) => set({ pass: e.currentTarget.value })} />
          </>
        ) : (
          <input type="password" value={f.apikey} placeholder="API key (Config → General; kept on this phone)" autocapitalize="off" autocorrect="off" spellcheck={false} onInput={(e) => set({ apikey: e.currentTarget.value })} />
        )}
        <input value={f.category} placeholder="Category (e.g. audiobooks)" autocapitalize="off" autocorrect="off" spellcheck={false} onInput={(e) => set({ category: e.currentTarget.value })} />
        <label class="muted small">Finished books show up in</label>
        <select value={f.dest} onChange={(e) => set({ dest: e.currentTarget.value })}>
          <option value="">Nowhere here (Audiobookshelf picks them up)</option>
          {places.map((p) => (
            <option value={p.k}>{p.name}</option>
          ))}
        </select>
        {!places.length && <p class="muted small">Add the share your downloader saves into under Cloud storage (Home shares), then tick its finished folder.</p>}
        <div class="btn-row">
          {hn.homeOn() && (
            <button type="button" class="btn ghost" onClick={() => confirm(`Remove ${hn.homeName()}?`) && (hn.homeNzb.set({ kind: 'sab', url: '', lanUrl: '', apikey: '', user: '', pass: '', category: 'audiobooks', dest: '' }), setForm(null))}>
              Remove
            </button>
          )}
          <button class="btn primary" disabled={busy === 'test' || !(f.lanUrl.trim() || f.url.trim()) || (f.kind === 'nzbget' ? !(f.user || '').trim() : !(f.apikey || '').trim())}>
            {busy === 'test' ? <span class="spinner" /> : 'Save and test'}
          </button>
        </div>
      </form>
      {sent.length > 0 && (
        <>
          <b class="set-sub">Sent home</b>
          {sent.slice(0, 10).map((x) => (
            <div class="set-row">
              <div>
                <b>{x.title}</b>
                <small>
                  {STATE[x.state] || x.state}
                  {x.state === 'downloading' && x.sizeMB ? ` · ${Math.round(x.sizeMB - x.leftMB)} MB of ${Math.round(x.sizeMB)} MB` : ''}
                  {x.note ? ` · ${x.note}` : ''}
                </small>
                {x.state === 'downloading' && (
                  <div class="home-prog">
                    <i style={{ width: `${Math.min(100, x.pct || 0)}%` }} />
                  </div>
                )}
              </div>
              {x.state === 'done' && c.dest && (
                <button class="pill small active" disabled={!!busy} onClick={() => play(x)}>
                  {busy === x.id ? <span class="spinner small" /> : <Icon name="play" size={14} />} Play
                </button>
              )}
              {x.state === 'failed' && (
                <button class="pill small" disabled={!!busy} onClick={() => hn.sendHome(x.nzb, x.title).then(() => toast('Sent again'), (e) => toast(e.message))}>
                  Retry
                </button>
              )}
            </div>
          ))}
          <button class="link-btn" onClick={() => hn.homeSent.set({ items: sent.filter((x) => x.state !== 'done' && x.state !== 'failed') })}>
            Clear finished
          </button>
        </>
      )}
    </>
  );
}

/**
 * An addon that asks for your own details (an addon on your own server that needs your sign-in):
 * entered here, kept on this device (and your synced devices), sent with its searches.
 */
function AddonDetails({ a }) {
  const fields = a.manifest.userConfig.fields;
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(() => ({ ...(a.config || {}) }));
  const filled = fields.some((f) => String(a.config?.[f.key] || '').trim());
  const save = () => {
    addons.set((list) => list.map((x) => (x.manifest?.id === a.manifest.id ? { ...x, config: Object.fromEntries(fields.map((f) => [f.key, String(v[f.key] || '').trim()])) } : x)));
    setOpen(false);
    toast('Saved — used for its next searches');
  };
  return (
    <div class="addon-details">
      <button class="pill small" onClick={() => setOpen(!open)}>
        <Icon name="user" size={14} /> {filled ? 'Your details ✓' : 'Your details'}
      </button>
      {open && (
        <div class="set-form">
          {a.manifest.userConfig.note && <p class="muted small">{a.manifest.userConfig.note}</p>}
          {fields.map((f) => (
            <input type={f.secret ? 'password' : 'text'} value={v[f.key] || ''} placeholder={f.label} autocapitalize="off" autocorrect="off" spellcheck={false} onInput={(e) => setV({ ...v, [f.key]: e.currentTarget.value })} />
          ))}
          {/* A site this addon links to rather than searches (your library's Comics Plus): opened from here. */}
          {webSearches(a.manifest, a.config).filter((l) => !l.searches && l.url).map((l) => (
            <button class="btn secondary" onClick={() => (l.inApp ? openReaderScreen(l.url, l.name) : openInApp(l.url))}>
              Open {l.name}
            </button>
          ))}
          <button class="btn primary" onClick={save}>
            Save
          </button>
        </div>
      )}
    </div>
  );
}

/** Your own audiobook / ebook files: the folders the app reads, and adding more (also in Library). */
function PhoneFilesCard() {
  const cfg = useStore(localSrc.localCfg);
  const [busy, run] = usePhoneRun();
  if (!localSrc.available) return <p class="muted">Audiobooks and ebooks already on the phone are played from the Android and iPhone apps.</p>;
  const books = cfg.books || [];
  const au = books.filter((b) => b.kind !== 'text').length;
  return (
    <>
      <p class="muted">
        {localSrc.isIos
          ? 'Your own audiobooks and ebooks: put them in the Files app → On My iPhone → AudioYam (a folder per book), or add them here. They play straight from the phone.'
          : 'Your own audiobooks and ebooks: choose the folder they’re in (e.g. Audiobooks or Download), or add single EPUB / PDF files. They play straight from the phone.'}
      </p>
      {cfg.folders.length > 0 && (
        <div class="set-row">
          <div>
            <b>{cfg.folders.map((f) => f.name).join(', ')}</b>
            <small>
              {au} audiobook{au === 1 ? '' : 's'} · {books.length - au} ebook{books.length - au === 1 ? '' : 's'}
            </small>
          </div>
          <button
            class="pill small"
            onClick={() =>
              import('./Library.jsx').then((m) => {
                m.libView.set((v) => ({ ...v, tab: 'audio', where: 'phone', open: true }));
                nav.tab('library');
              })
            }
          >
            Show them
          </button>
        </div>
      )}
      <PhoneButtons busy={busy} run={run} />
      {(cfg.hidden || []).length > 0 && (
        <button class="link-btn" onClick={run('unhide', localSrc.unhideAll)}>
          Bring back {cfg.hidden.length} deleted book{cfg.hidden.length === 1 ? '' : 's'} (their files are still in the folder)
        </button>
      )}
    </>
  );
}

/**
 * Your own torrent app (LibreTorrent, Flud…) for when there's no TorBox / Real-Debrid: Play sends
 * it the book and it plays here when it's in the folder you choose. AudioYam only looks in that
 * folder while it's open and a book is waiting — no battery used in the background.
 */
function TorrentAppCard() {
  const st = useStore(settings);
  const cur = st.torrentApp || {};
  const [apps, setApps] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    magnetApps()
      .then(setApps)
      .catch(() => setApps([]));
  }, []);
  const set = (patch) => settings.patch({ torrentApp: { ...cur, ...patch } });
  const pickFolder = async () => {
    setBusy(true);
    try {
      const before = new Set(localSrc.localCfg.get().folders.map((f) => f.uri));
      await localSrc.addFolder();
      const added = localSrc.localCfg.get().folders.find((f) => !before.has(f.uri)) || localSrc.localCfg.get().folders.slice(-1)[0];
      if (added) set({ folder: added.uri, folderName: added.name });
      toast('Folder chosen — its books also show in Library → On this phone');
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="set-form">
      <p class="muted small">
        No TorBox or Real-Debrid? Your own torrent app can download books instead. Play on a result sends it there (confirm once in that app), and the book starts playing here as soon as it is in your folder. AudioYam only looks in the folder while it's open — no battery used in the background.
      </p>
      <div class="set-row column">
        <b>1. Your torrent app</b>
        {apps === null ? (
          <span class="spinner small" />
        ) : apps.length ? (
          <div class="chips">
            {apps.map((a) => (
              <button class={'pill small' + (cur.package === a.package ? ' active' : '')} onClick={() => set({ package: a.package, name: a.name })}>
                {a.name}
              </button>
            ))}
          </div>
        ) : (
          <small class="muted">No torrent app on this phone. Install one (e.g. LibreTorrent, free from the Play Store or F-Droid) and come back.</small>
        )}
      </div>
      <div class="set-row column">
        <b>2. The folder it downloads to</b>
        <small class="muted">
          Choose the folder your torrent app saves books in (the same one you set in that app). AudioYam waits until a book is completely downloaded — it checks the files themselves — and then plays it straight through.
        </small>
        <button class="btn secondary" disabled={busy} onClick={pickFolder}>
          {busy ? <span class="spinner small" /> : <Icon name="folder" size={15} />} {cur.folder ? `Folder: ${cur.folderName || 'chosen'} — change` : 'Choose the folder'}
        </button>
      </div>
      {cur.package && cur.folder ? <p class="muted small">Ready: Play on torrent results goes through {cur.name}.</p> : null}
      {(cur.package || cur.folder) && (
        <button class="link-btn" onClick={() => settings.patch({ torrentApp: null })}>
          Stop using a torrent app
        </button>
      )}
    </div>
  );
}

function MusicToggle() {
  const [on, setOn] = useState(!!debrid.get().showMusic);
  return (
    <Toggle
      label="Show music too"
      hint="Off (usual): music albums and songs in your cloud are left out, so only audiobooks show"
      on={on}
      onChange={(v) => {
        debrid.patch({ showMusic: v });
        cloud.forget?.();
        // The banner and the cloud rows on Home keep their last books: drop them so the change shows at once.
        forgetHero();
        clearRowCache(['tb', 'rd']);
        setOn(v);
      }}
    />
  );
}

/** Settings → Network → Secure DNS (Android): the whole app looks sites up through DNS over HTTPS. */
function SecureDnsToggle() {
  const [on, setOn] = useState(!!settings.get().secureDns);
  return (
    <Toggle
      label="Secure DNS"
      hint="Looks sites up through Google's secure DNS (then Cloudflare's) instead of your network's — for networks that block sites. Searches, pages and covers; downloads and audio streams use the normal path"
      on={on}
      onChange={(v) => {
        settings.patch({ secureDns: v });
        setSecureDns(v);
        setOn(v);
      }}
    />
  );
}

function SsToggle() {
  const [on, setOn] = useState(ssBadges.get());
  return (
    <Toggle
      label="StoryShots badges"
      hint="A small S on covers when StoryShots has a summary of the book; tap it to open the summary"
      on={on}
      onChange={(v) => {
        ssBadges.set(v);
        setOn(v);
      }}
    />
  );
}

/** Paste the list of books you've read (from your notes): ratings for recommendations, never suggested back. */
function ReadImport() {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <div class="set-row">
        <div>
          <b>Import books you've read</b>
          <small>Paste a list from your notes, one book a line, with your rating if you have one — they shape recommendations, are never suggested back, and show in Library → Finished</small>
        </div>
        <button class="pill small" onClick={() => setOpen(true)}>
          Paste list
        </button>
      </div>
    );
  return (
    <div class="read-import">
      <textarea
        rows={8}
        placeholder={'Dune by Frank Herbert ★★★★★\nSapiens - Yuval Noah Harari - 4/5\nProject Hail Mary, Andy Weir\nAtomic Habits | James Clear | 3 stars'}
        value={text}
        onInput={(e) => setText(e.currentTarget.value)}
      />
      <small class="muted">Title and author, any way you wrote them. Ratings: stars (★★★★), 4/5, 8/10 or “4 stars”. Books without one count as read, not rated.</small>
      <div class="row-btns">
        <button class="btn" disabled={!text.trim()} onClick={() => {
          const r = importReadList(text);
          toast(r.total ? `Added ${r.total} book${r.total > 1 ? 's' : ''} · ${r.rated} rated` : 'No books found in that');
          if (r.total) (setText(''), setOpen(false));
        }}>
          Import
        </button>
        <button class="btn ghost" onClick={() => (setText(''), setOpen(false))}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function AiSwitch() {
  const off = useStore(aiOff);
  return (
    <Toggle
      label="AI features"
      hint="Off: Ask, X-Ray, Story, recaps, chapter summaries, Explain / Translate in the reader and the bookseller are all hidden, and nothing is ever sent to an AI. Recommendations still work without it."
      on={!off}
      onChange={(v) => {
        aiOff.set(!v);
        if (!v) stopAnswer();
      }}
    />
  );
}

function VoiceToggle() {
  const on = useStore(aiVoiceOn) !== false;
  return (
    <Toggle
      label="Voice with AI"
      hint="Off: no mic buttons to ask by voice and answers are never read aloud — text only"
      on={on}
      onChange={(v) => {
        aiVoiceOn.set(v);
        if (!v) stopAnswer();
      }}
    />
  );
}

/** Where "Send to Audiobookshelf" puts books: one of your library folders. */
function AbsUploadTo() {
  const cfg = useStore(abs);
  const [targets, setTargets] = useState(null);
  const key = (t) => `${t.library}|${t.folder}`;
  const cur = cfg.uploadTo ? key(cfg.uploadTo) : '';
  return (
    <div class="set-row">
      <div>
        <b>Send books to</b>
        <small>Press and hold a TorBox / Real-Debrid book → Send to Audiobookshelf: it's downloaded, uploaded into this folder on your server, then removed from the phone. Your user needs “Can upload”.</small>
      </div>
      {targets ? (
        <select value={cur || (targets[0] ? key(targets[0]) : '')} onChange={(e) => {
          const t = targets.find((x) => key(x) === e.currentTarget.value);
          if (t) abs.patch({ uploadTo: { library: t.library, folder: t.folder } });
        }}>
          {targets.map((t) => (
            <option value={key(t)}>{t.label}</option>
          ))}
        </select>
      ) : (
        <button class="pill small" onClick={() => absSrc.uploadTargets().then((t) => (t.length ? setTargets(t) : toast('No library folders found'))).catch((e) => toast(e.message))}>
          Choose…
        </button>
      )}
    </div>
  );
}

/**
 * Your taste: the topics Home's "Recommended" and "New releases" rows are built from — your
 * own picks (up to 5) instead of the guess, novels too, or a fresh start.
 */
function YourTaste() {
  const st = useStore(settings);
  useStore(progress);
  const picks = st.tastePicks || [];
  const topics = GENRES.filter((g) => g.au);
  const short = (n) => n.split(/ & |, /)[0];
  const guess = learnedTopics(3).map((g) => short(g.name));
  const since = Number(st.tasteSince) || 0;
  const finished = Object.values(progress.get()).filter((p) => p?.finished && (p.updatedAt || 0) > since).length;
  const rated = Object.values(myRatings.get()).filter((r) => r?.verdict).length;
  const saved = Object.values(library.get()).filter((b) => b && (b.addedAt || 0) > since).length;
  const toggle = (name) => {
    clearRowCache(['homeRec', 'homeNew', 'homeTop']);
    if (picks.includes(name)) return settings.patch({ tastePicks: picks.filter((n) => n !== name) });
    if (picks.length >= 5) return toast('Up to 5 topics — untick one first');
    settings.patch({ tastePicks: [...picks, name] });
  };
  return (
    <>
      <p class="muted small">What Home's “Recommended” and “New releases” rows are built from.</p>
      <div class="taste-chips">
        {topics.map((g) => (
          <button class={'chip' + (picks.includes(g.name) ? ' on' : '')} onClick={() => toggle(g.name)}>
            {short(g.name)}
            {picks.includes(g.name) && <Icon name="check" size={13} />}
          </button>
        ))}
      </div>
      <small class="muted taste-note">
        {picks.length ? `Picked by you · ${picks.length} of 5` : 'Pick up to 5'}
        {guess.length ? ` · the app's guess: ${guess.join(', ')}` : ' · the app is still learning (Psychology, Science, History for now)'}
      </small>
      <div class="taste-from">
        <span>{finished} finished</span>
        <span>{rated} rated</span>
        <span>{saved} saved</span>
      </div>
      <Toggle label="Fiction too" hint="Novels in the recommended rows" on={!!st.tasteFiction} onChange={(v) => (clearRowCache(['homeRec', 'homeNew', 'homeTop']), settings.patch({ tasteFiction: v }))} />
      <Toggle label="Use my picks only" hint="Off: your picks first, then what you listen to" on={!!st.tastePicksOnly} onChange={(v) => (clearRowCache(['homeRec', 'homeNew', 'homeTop']), settings.patch({ tastePicksOnly: v }))} />
      <div class="set-row">
        <div>
          <b>Start fresh</b>
          <small>Forget what the app learned from your listening and saves. Ratings and “Not for me” stay.</small>
        </div>
        <button
          class="pill small"
          onClick={() => {
            if (!confirm('Start fresh? Recommendations forget your listening history and saves (your ratings and “Not for me” stay).')) return;
            settings.patch({ tasteSince: Date.now() });
            clearRowCache(['homeRec', 'homeNew', 'homeTop']);
            toast('Starting fresh — new recommendations as you listen');
          }}
        >
          Reset
        </button>
      </div>
    </>
  );
}

function Toggle({ on, onChange, label, hint }) {
  return (
    <label class="set-row">
      <div>
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </div>
      <input type="checkbox" class="switch" checked={on} onChange={(e) => onChange(e.currentTarget.checked)} />
    </label>
  );
}

/**
 * Sources in the user's order: drag the grip (or use the arrows) to rearrange.
 * The order is used for Home rows, the banner and Discover search results.
 */
function SourceOrder({ st, setSource }) {
  const order = sourceOrder();
  const listRef = useRef();
  const [drag, setDrag] = useState(null); // { key, y, offset }
  const save = (next) => settings.patch({ sourceOrder: next });
  const move = (k, delta) => {
    const next = order.slice();
    const i = next.indexOf(k);
    const j = Math.max(0, Math.min(next.length - 1, i + delta));
    if (i === j) return;
    next.splice(j, 0, ...next.splice(i, 1));
    save(next);
  };
  // Dragging: follow the finger (or mouse) on the whole page while the grip is held, and
  // stop the page from scrolling meanwhile. Touch events, because Android cancels pointer
  // drags as soon as it decides the finger is scrolling.
  const live = useRef(null);
  live.current = { order, move };
  const startDrag = (k, y0) => {
    let startY = y0;
    const rowH = () => listRef.current?.querySelector('.so-row')?.getBoundingClientRect().height || 60;
    setDrag({ key: k, dy: 0 });
    const onMoveY = (y) => {
      const dy = y - startY;
      const h = rowH();
      const shift = Math.round(dy / h);
      if (shift) {
        live.current.move(k, shift);
        startY += shift * h;
      }
      setDrag({ key: k, dy: y - startY });
    };
    const touchMove = (e) => {
      e.preventDefault();
      onMoveY(e.touches[0].clientY);
    };
    const mouseMove = (e) => onMoveY(e.clientY);
    const end = () => {
      document.removeEventListener('touchmove', touchMove);
      document.removeEventListener('touchend', end);
      document.removeEventListener('touchcancel', end);
      document.removeEventListener('mousemove', mouseMove);
      document.removeEventListener('mouseup', end);
      setDrag(null);
    };
    document.addEventListener('touchmove', touchMove, { passive: false });
    document.addEventListener('touchend', end);
    document.addEventListener('touchcancel', end);
    document.addEventListener('mousemove', mouseMove);
    document.addEventListener('mouseup', end);
  };
  return (
    <div class="so-order" ref={listRef}>
      <p class="set-note">Drag ⋮⋮ or use the arrows to choose the order of rows on Home and results in Discover.</p>
      {order.map((k, i) => {
        const s = SOURCES[k];
        // Store edition: a cloud service is listed only once you've brought its key (unnamed).
        if (STORE && s.kind === 'Cloud') {
          const p = { tb: 'torbox', rd: 'realdebrid', ...Object.fromEntries(Object.entries(MORE).map(([id, m]) => [m.source, id])) }[k];
          if (!p || !debrid.get()[p]) return null;
        }
        const key = k === 'addon' ? 'addons' : k;
        const on = st.sources[key] !== false;
        const dragging = drag?.key === k;
        return (
          <div class={'set-row so-row' + (dragging ? ' dragging' : '') + (on ? '' : ' off')} key={k} style={dragging ? { transform: `translateY(${drag.dy}px)` } : null}>
            <button
              class="icon-btn so-grip"
              aria-label={`Drag ${s.name}`}
              onTouchStart={(e) => startDrag(k, e.touches[0].clientY)}
              onMouseDown={(e) => {
                e.preventDefault();
                startDrag(k, e.clientY);
              }}
            >
              <Icon name="grip" size={20} />
            </button>
            <div class="so-text">
              <b>
                <span class="so-num">{i + 1}</span> {s.name}
              </b>
              <small>{s.blurb}</small>
            </div>
            <div class="so-arrows">
              <button class="icon-btn" aria-label={`Move ${s.name} up`} disabled={i === 0} onClick={() => move(k, -1)}>
                <Icon name="up" size={16} />
              </button>
              <button class="icon-btn" aria-label={`Move ${s.name} down`} disabled={i === order.length - 1} onClick={() => move(k, 1)}>
                <Icon name="down" size={16} />
              </button>
            </div>
            <input type="checkbox" class="switch" aria-label={`Use ${s.name}`} checked={on} onChange={(e) => setSource(key, e.currentTarget.checked)} />
          </div>
        );
      })}
      {(st.sourceOrder || []).length > 0 && (
        <button class="pill small so-reset" onClick={() => save([])}>
          Reset order
        </button>
      )}
    </div>
  );
}

/**
 * Web app only: Safari blocks some services (Hardcover, Audible, Goodreads,
 * and similar), so they go through a small relay in the user's Supabase project.
 */
function WebRelayCard() {
  const [checks, setChecks] = useState(null); // [[name, ok, message]]
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState(relayUrl());
  const deb = debrid.get();
  const run = async () => {
    setBusy(true);
    const out = [];
    const push = (name, ok, msg) => {
      out.push([name, ok, msg]);
      setChecks(out.slice());
    };
    const check = async (name, fn) => {
      try {
        push(name, true, (await fn()) || 'OK');
      } catch (e) {
        push(name, false, e.message || String(e));
      }
    };
    const r = await probeRelay();
    push('Relay', r.ok, r.ok ? `Working (v${r.version})${r.note ? ` — ${r.note}` : ''}` : r.error);
    if (deb.torbox) await check('TorBox', () => cloud.verify('torbox', deb.torbox));
    if (deb.realdebrid) await check('Real-Debrid', () => cloud.verify('realdebrid', deb.realdebrid));
    if (hc.connected()) await check('Hardcover', async () => `${(await hc.counts()).reading} reading`);
    if (absSrc.connected()) await check('Audiobookshelf', async () => `${(await absSrc.recent()).length} recent books`);
    if (sourceAddons().length)
      await check('Source addons', async () => {
        const errs = [];
        let n = 0;
        await searchSources({ query: 'sapiens' }, (name, res, err) => (err ? errs.push(`${name}: ${err.message}`) : (n += res.length)));
        if (errs.length && !n) throw new Error(errs.join(' · '));
        return `${n} results${errs.length ? ` (${errs.join(' · ')})` : ''}`;
      });
    setBusy(false);
  };
  return (
    <>
      <p class="muted">
        On iPhone and iPad, Safari blocks a few services — Hardcover and Audible listings — unless they go through a small relay in your
        Supabase project. Everything else (TorBox, Real-Debrid, Audiobookshelf over https, free sources) works directly.
      </p>
      <div class="set-row">
        <div>
          <b>Check services</b>
          <small>Tests the relay and each connected service from this device</small>
        </div>
        <button class="pill small" onClick={run} disabled={busy}>
          {busy ? <span class="spinner small" /> : 'Check'}
        </button>
      </div>
      {checks && (
        <ul class="svc-checks">
          {checks.map(([name, ok, msg]) => (
            <li class={ok ? 'ok' : 'bad'}>
              <b>{ok ? '✓' : '✗'} {name}</b> <span>{msg}</span>
            </li>
          ))}
        </ul>
      )}
      <details class="relay-help">
        <summary>Set up or update the relay (5 minutes)</summary>
        <ol>
          <li>
            Tap <b>Copy relay code</b> below.
          </li>
          <li>
            Open <b>supabase.com</b> → your project → <b>Edge Functions</b> → <b>Deploy a new function</b> → <b>Via Editor</b>.
          </li>
          <li>
            Name it <b>relay</b> (or open your existing <b>relay</b> → Code), replace all the code with the copied code, and tap <b>Deploy</b>.
          </li>
          <li>Come back here and tap Check.</li>
        </ol>
        <p class="muted">
          <b>Safari or iPhone still failing?</b> Supabase's gateway can refuse Safari. Run the same relay on Cloudflare instead (free): <b>dash.cloudflare.com</b> →{' '}
          <b>Workers &amp; Pages</b> → <b>Create</b> → <b>Worker</b> → name it <b>audiohub-relay</b> → <b>Deploy</b> → <b>Edit code</b> → replace everything with the copied
          relay code → <b>Deploy</b>. Then paste the worker's address (…<b>.workers.dev</b>) into the box below and tap Check.
        </p>
        <button
          class="btn ghost-wide"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(relayCode);
              toast('Relay code copied');
            } catch {
              toast('Could not copy — long-press to select the code instead');
            }
          }}
        >
          <Icon name="upload" size={16} /> Copy relay code
        </button>
      </details>
      <div class="set-row">
        <input
          value={url}
          placeholder="https://<project>.supabase.co/functions/v1/relay"
          onChange={(e) => {
            const v = e.currentTarget.value.trim();
            setRelayUrl(v);
            setUrl(relayUrl());
            setChecks(null);
          }}
        />
      </div>
      {defaultRelayUrl() && url !== defaultRelayUrl() && (
        <button
          class="btn ghost-wide"
          onClick={() => {
            setRelayUrl('');
            setUrl(relayUrl());
            setChecks(null);
            toast('Using the built-in relay address — tap Check');
          }}
        >
          Use built-in address
        </button>
      )}
    </>
  );
}

/** AI keys (Groq, Gemini, OpenRouter free; Claude paid) for the bookseller, recaps and the character guide. */
function AiCard() {
  const cfg = useStore(ai);
  return (
    <>
      <p class="muted">
        Powers the <b>bookseller</b>, <b>Picked for you</b> and <b>Story</b> in the player (spoiler-free recaps and characters). Add one or more free keys: if one service is busy the app switches to the next automatically.
        Without a key the bookseller still works from the Audible catalogue.
      </p>
      {AI_PROVIDERS.filter((p) => !p.custom).map((p) => (
        <AiKey p={p} saved={cfg[p.keyField] || ''} />
      ))}
      <CustomAi cfg={cfg} />
      {AI_PROVIDERS.filter((p) => cfg[p.keyField]).length > 1 && (
        <div class="set-row">
          <div>
            <b>Use first</b>
            <small>The others take over when it's busy</small>
          </div>
          <select value={cfg.prefer || ''} onChange={(e) => ai.patch({ prefer: e.currentTarget.value })}>
            <option value="">Automatic (free ones first)</option>
            {AI_PROVIDERS.filter((p) => cfg[p.keyField]).map((p) => (
              <option value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
      )}
      <label class="set-row">
        <div>
          <b>No spoilers</b>
          <small>Ask AI, Explain and the player's AI only use the book up to where you are (finished books: no limit)</small>
        </div>
        <input type="checkbox" class="switch" checked={useStore(settings).aiNoSpoilers !== false} onChange={(e) => settings.patch({ aiNoSpoilers: e.currentTarget.checked })} />
      </label>
      <p class="muted small">
        <b>What leaves your phone:</b> only when you use an AI feature, the question and what it needs — the book's title and author, where you are in it, and (for questions about
        what you're hearing) the last few minutes of the transcript — go to the service you set up here, under your own key. Playback, downloads, your library, bookmarks and
        voice commands like “back 30 seconds” never use AI and work without any key. Nothing goes to us: there is no AudioYam server.
      </p>
      <p class="muted small">
        <b>Groq</b> is the fastest and most generous (recommended). <b>Gemini</b> (Google AI Studio) has a free tier too. <b>OpenRouter</b> gives free Llama, DeepSeek and Qwen models. No card is needed for these three.
        <b> Claude</b> gives the most careful answers but is paid per use (a key from platform.claude.com with credit on it); short book answers cost very little.
      </p>
    </>
  );
}

/** Your own AI: any OpenAI-compatible address (Ollama, LM Studio, a company endpoint…). */
function CustomAi({ cfg }) {
  const [url, setUrl] = useState(cfg.customUrl || '');
  const [model, setModel] = useState(cfg.customModel || '');
  const [key, setKey] = useState(cfg.customKey || '');
  const [busy, setBusy] = useState(false);
  const changed = url.trim() !== (cfg.customUrl || '') || model.trim() !== (cfg.customModel || '') || key.trim() !== (cfg.customKey || '');
  const save = async () => {
    ai.patch({ customUrl: url.trim(), customModel: model.trim(), customKey: key.trim() });
    if (!url.trim()) return toast('Your own AI removed');
    if (!model.trim()) return toast('Add the model name too');
    setBusy(true);
    try {
      toast(await testProvider('custom'));
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="ai-key">
      <div class="ai-key-head">
        <b>Your own AI</b>
        <small class="muted">any OpenAI-compatible address — Ollama, LM Studio, your company's…</small>
      </div>
      <input value={url} placeholder="Address, e.g. http://192.168.1.10:11434/v1" onInput={(e) => setUrl(e.currentTarget.value)} autocomplete="off" />
      <input value={model} placeholder="Model, e.g. llama3.1" onInput={(e) => setModel(e.currentTarget.value)} autocomplete="off" />
      <div class="set-row">
        <input type="password" value={key} placeholder="Key (if it needs one)" onInput={(e) => setKey(e.currentTarget.value)} autocomplete="off" />
        <button class="btn" disabled={busy || !changed} onClick={save}>
          {busy ? <span class="spinner small" /> : 'Save'}
        </button>
      </div>
    </div>
  );
}

function AiKey({ p, saved }) {
  const [key, setKey] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState(''); // '' | 'ok' | error text
  return (
    <div class="ai-key">
      <div class="ai-key-head">
        <b>{p.name}</b>
        <small class="muted">{p.anthropic ? 'key' : 'free key'} at {p.site}</small>
        {saved && state === 'ok' && <span class="ok-dot">Working</span>}
      </div>
      <div class="set-row">
        <input type="password" value={key} placeholder={`${p.name} API key`} onInput={(e) => setKey(e.currentTarget.value)} autocomplete="off" />
        <button
          class="btn"
          disabled={busy || key.trim() === saved}
          onClick={async () => {
            ai.patch({ [p.keyField]: key.trim() });
            setState('');
            if (!key.trim()) return toast(`${p.name} key removed`);
            setBusy(true);
            try {
              toast(await testProvider(p.id));
              setState('ok');
            } catch (e) {
              setState(e.message);
              toast(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? <span class="spinner small" /> : 'Save'}
        </button>
      </div>
      {state && state !== 'ok' && <p class="err small">{state}</p>}
    </div>
  );
}

/** Settings → Appearance → Quote widget (the home-screen "Quote of the day"). */
function QuoteWidgetRows({ st }) {
  const from = st.qwFrom || 'all';
  return (
    <>
      <div class="set-row column">
        <div>
          <b>Quote widget</b>
          <small>
            {platform === 'ios'
              ? 'A quote from your highlights on your home screen: touch and hold the home screen → + → Audiohub → Quote of the day.'
              : 'A quote from your highlights on your home screen: touch and hold the home screen → Widgets → Audiohub → Quote of the day (wide or small).'}
          </small>
        </div>
      </div>
      {platform === 'android' && <Stepper label="See-through" value={st.qwAlpha ?? 5} options={[0, 5, 15, 30, 50]} fmt={(v) => v + '%'} onChange={(v) => settings.patch({ qwAlpha: v })} />}
      <Stepper label="Text size" value={st.qwSize || 'm'} options={['s', 'm', 'l']} fmt={(v) => ({ s: 'Small', m: 'Medium', l: 'Large' })[v]} onChange={(v) => settings.patch({ qwSize: v })} />
      <div class="set-row">
        <b>Quotes from</b>
        <div class="chips">
          <button class={'pill small' + (from === 'all' ? ' active' : '')} onClick={() => settings.patch({ qwFrom: 'all' })}>
            All
          </button>
          {HL_COLORS.map(([c, label]) => (
            <button class={'pill small' + (from === c ? ' active' : '')} aria-label={`${label} highlights only`} title={`${label} highlights only`} onClick={() => settings.patch({ qwFrom: c })}>
              <span style={{ display: 'inline-block', width: '14px', height: '14px', borderRadius: '50%', background: RIBBON[c], verticalAlign: 'middle' }} />
            </button>
          ))}
        </div>
      </div>
      <Stepper label="New quote" value={st.qwEvery || 'day'} options={['day', '3h', '1h']} fmt={(v) => ({ day: 'Each day', '3h': 'Every 3 hours', '1h': 'Each hour' })[v]} onChange={(v) => settings.patch({ qwEvery: v })} />
      <Toggle
        label="Share and Another quote buttons"
        hint={platform === 'ios' ? 'On the medium widget (Another quote needs iOS 17)' : 'On the wide widget'}
        on={st.qwButtons !== false}
        onChange={(v) => settings.patch({ qwButtons: v })}
      />
    </>
  );
}

function Stepper({ label, value, options, onChange, fmt = (v) => v }) {
  return (
    <div class="set-row">
      <b>{label}</b>
      <div class="chips">
        {options.map((o) => (
          <button class={'pill small' + (o === value ? ' active' : '')} onClick={() => onChange(o)}>
            {fmt(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Home server: hand cloud audiobooks to your qBittorrent, saved into Audiobookshelf's folder. */
function QbitCard() {
  const cfg = useStore(qb.qbit);
  const sent = useStore(qb.qbitSent);
  const [form, setForm] = useState({ url: cfg.url, lanUrl: cfg.lanUrl || '', username: cfg.username, password: cfg.password, apiKey: cfg.apiKey || '', savePath: cfg.savePath, ebookPath: cfg.ebookPath || '', category: cfg.category });
  const [busy, setBusy] = useState('');
  const [list, setList] = useState(null);
  const [magnet, setMagnet] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.currentTarget.value }));
  const run = async (what, fn) => {
    setBusy(what);
    try {
      toast(await fn());
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy('');
    }
  };
  const refresh = () => qb.status().then(setList).catch((e) => toast(e.message));
  useEffect(() => {
    if (qb.available && cfg.url && Object.keys(sent.items).length) refresh();
  }, [cfg.url]);
  const pct = (x) => `${Math.round((x || 0) * 100)}%`;
  return (
    <>
      <p class="muted">
        Send your TorBox / Real-Debrid audiobooks to <b>qBittorrent</b> at home (over Tailscale). It saves them into your <b>Audiobookshelf</b> library folder and downloads on its own — your phone can be off. Turn on qBittorrent's Web UI (Tools → Options → Web UI).
        {!qb.available && ' Works in the Android app.'}
      </p>
      {(cfg.url || cfg.lanUrl) && (
        <div class="set-row">
          <div>
            <b>{cfg.version ? 'Connected' : 'Not tested yet'}</b>
            <small>
              {cfg.version ? `qBittorrent ${cfg.version} · ${qb.addressInUse() || cfg.url || cfg.lanUrl}` : cfg.url || cfg.lanUrl}
              {cfg.version && cfg.lanUrl && qb.addressInUse() ? (qb.addressInUse().includes(cfg.lanUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '')) ? ' (home Wi-Fi)' : ' (Tailscale)') : ''}
              {cfg.version && cfg.savePath ? ` · saves to ${cfg.savePath}` : ''}
            </small>
          </div>
          <button class="pill small" disabled={!!busy} onClick={() => run('test', qb.test)}>
            {busy === 'test' ? <span class="spinner small" /> : 'Test'}
          </button>
        </div>
      )}
      <form
        class="set-form"
        onSubmit={(e) => {
          e.preventDefault();
          qb.qbit.set((c) => ({ ...c, ...form, url: form.url.trim(), lanUrl: form.lanUrl.trim(), apiKey: form.apiKey.trim(), savePath: form.savePath.trim(), ebookPath: form.ebookPath.trim(), version: '' }));
          run('test', qb.test);
        }}
      >
        <input value={form.lanUrl} placeholder="At home (Wi-Fi), e.g. http://192.168.1.20:8080" autocapitalize="off" onInput={set('lanUrl')} />
        <input value={form.url} placeholder="Away (Tailscale), e.g. http://100.101.102.103:8080" autocapitalize="off" onInput={set('url')} />
        <small class="muted qbit-hint">AudioYam uses the home address when it answers (no Tailscale needed on your Wi-Fi) and the Tailscale one everywhere else. Fill in either or both.</small>
        <input value={form.username} placeholder="Web UI username" autocapitalize="off" autocomplete="username" onInput={set('username')} />
        <input value={form.password} type="password" placeholder="Web UI password" autocomplete="current-password" onInput={set('password')} />
        <input value={form.apiKey} placeholder="Or API key (qBittorrent 5.2+, starts with qbt_)" autocapitalize="off" autocomplete="off" onInput={set('apiKey')} />
        <input value={form.savePath} placeholder="Save to (your Audiobookshelf folder, e.g. /audiobooks)" autocapitalize="off" onInput={set('savePath')} />
        <input value={form.ebookPath} placeholder={`Ebooks to${qb.ebookFolder() ? ` (default ${qb.ebookFolder()})` : ', e.g. /ebooks'}`} autocapitalize="off" onInput={set('ebookPath')} />
        <small class="muted qbit-hint">Ebook torrents (EPUB, PDF, MOBI… with no audio files) go to this folder, not the audiobook folder. Left empty, they go to an Ebooks folder next to your audiobook folder.</small>
        <input value={form.category} placeholder="Category (optional)" autocapitalize="off" onInput={set('category')} />
        <button class="btn primary" disabled={!!busy || !(form.url.trim() || form.lanUrl.trim())}>
          {busy === 'test' ? <span class="spinner small" /> : 'Save & test'}
        </button>
      </form>
      {(cfg.url || cfg.lanUrl) && (
        <>
          <label class="set-row">
            <div>
              <b>Send new cloud audiobooks automatically</b>
              <small>When you open the app, anything new in TorBox / Real-Debrid (added after you switch this on) goes to qBittorrent.</small>
            </div>
            <input type="checkbox" class="switch" checked={cfg.auto} onChange={(e) => qb.qbit.set((c) => ({ ...c, auto: e.currentTarget.checked, autoSince: e.currentTarget.checked ? Date.now() : c.autoSince }))} />
          </label>
          {cfg.auto && <AutoSendStatus />}
          <form
            class="set-form inline"
            onSubmit={async (e) => {
              e.preventDefault();
              const m = magnet.trim();
              if (!m) {
                const file = await pickTorrentFile();
                if (file) run('add', () => qb.sendFile(file));
                return;
              }
              await run('add', () => qb.sendMagnet(m));
              setMagnet('');
            }}
          >
            <input placeholder="Magnet — or tap + for a .torrent file" value={magnet} onInput={(e) => setMagnet(e.currentTarget.value)} autocapitalize="off" autocorrect="off" spellcheck={false} />
            <button class="btn primary" disabled={!!busy} aria-label={magnet.trim() ? 'Send' : 'Choose a .torrent file'}>
              {busy === 'add' ? <span class="spinner" /> : <Icon name="plus" size={16} />}
            </button>
          </form>
          <div class="chips">
            <button class="pill small ghost" disabled={!!busy} onClick={refresh}>
              Check progress
            </button>
            <button class="pill small ghost" disabled={!!busy} onClick={() => run('fix', async () => { const m = await qb.fixStuck(); setTimeout(refresh, 3000); return m; })}>
              {busy === 'fix' ? <span class="spinner small" /> : 'Fix stuck downloads'}
            </button>
            <QbitListActions list={list} busy={busy} run={run} refresh={refresh} setList={setList} />
          </div>
          {list && (
            <div class="qbit-list">
              {list.length ? (
                list.slice(0, 20).map((t) => (
                  <div class="qbit-item">
                    <div>
                      <b>{t.name}</b>
                      <small>
                        {t.progress >= 1 ? `Done${t.savePath ? ` · ${t.savePath}` : ''}` : `${pct(t.progress)} · ${qb.stateLabel(t.state)}`}
                        {t.speed > 0 ? ` · ${(t.speed / 1e6).toFixed(1)} MB/s` : ''}
                      </small>
                    </div>
                    <div class="progress-bar">
                      <div style={{ width: pct(t.progress) }} />
                    </div>
                  </div>
                ))
              ) : (
                <small class="muted">Nothing sent yet (or removed from qBittorrent).</small>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}

function AbsCard() {
  const cfg = useStore(abs);
  const [alt, setAlt] = useState(cfg.altServer || '');
  const [inUse, setInUse] = useState('');
  useEffect(() => {
    if (cfg.token && cfg.altServer) absSrc.resolveServer(true).then(setInUse).catch(() => {});
  }, [cfg.token, cfg.altServer]);
  const [server, setServer] = useState(cfg.server || '');
  const [mode, setMode] = useState('password');
  const [user, setUser] = useState(cfg.username || '');
  const [pass, setPass] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [libs, setLibs] = useState(null);
  if (cfg.token) {
    return (
      <>
        <div class="set-row">
          <div>
            <b>Connected</b>
            <small>
              {cfg.username} @ {cfg.server}
              {cfg.altServer && (
                <>
                  <br />
                  In use: {inUse || 'checking…'}
                </>
              )}
            </small>
          </div>
          <button class="pill danger small" onClick={() => absSrc.logout()}>
            Sign out
          </button>
        </div>
        <div class="set-row">
          <b>Library</b>
          {libs ? (
            <select value={cfg.libraryId} onChange={(e) => abs.patch({ libraryId: e.currentTarget.value })}>
              {libs.map((l) => (
                <option value={l.id}>{l.name}</option>
              ))}
            </select>
          ) : (
            <button class="pill small" onClick={() => absSrc.libraries().then(setLibs).catch((e) => toast(e.message))}>
              Choose…
            </button>
          )}
        </div>
        <AbsUploadTo />
        <div class="set-row">
          <div>
            <b>Ebooks library</b>
            <small>Optional: a library of ebooks on your server to show in the app too (Read, Kindle).</small>
          </div>
          {libs ? (
            <select value={cfg.ebookLibraryId || ''} onChange={(e) => abs.patch({ ebookLibraryId: e.currentTarget.value })}>
              <option value="">Same as above</option>
              {libs.filter((l) => l.mediaType === 'book').map((l) => (
                <option value={l.id}>{l.name}</option>
              ))}
            </select>
          ) : (
            <button class="pill small" onClick={() => absSrc.libraries().then(setLibs).catch((e) => toast(e.message))}>
              Choose…
            </button>
          )}
        </div>
        <form
          class="set-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const used = await absSrc.setAltServer(alt);
              setInUse(used);
              toast(alt.trim() ? `Saved — now using ${used}` : 'Second address removed');
            } catch (err) {
              toast(err.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <small class="muted">Second address — e.g. Tailscale (100.x.y.z:port or your MagicDNS name). The app uses whichever address answers and switches automatically when one stops working.</small>
          <div class="btn-row">
            <input placeholder="http://100.101.102.103:13378" value={alt} onInput={(e) => setAlt(e.currentTarget.value)} autocapitalize="off" autocorrect="off" spellcheck={false} inputmode="url" />
            <button class="btn secondary" style={{ flex: 'none' }} disabled={busy}>
              {busy ? <span class="spinner" /> : 'Save'}
            </button>
          </div>
        </form>
      </>
    );
  }
  return (
    <form
      class="set-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const l = mode === 'key' ? await absSrc.loginWithKey(server, key) : await absSrc.login(server, user, pass);
          setLibs(l);
          setPass('');
          setKey('');
          toast('Connected to Audiobookshelf');
        } catch (err) {
          toast(err.message || 'Could not connect');
        } finally {
          setBusy(false);
        }
      }}
    >
      <p class="muted">Stream from your own Audiobookshelf server. Progress syncs both ways. A LAN address like 192.168.1.20:13378 works.</p>
      <input placeholder="Server address, e.g. 192.168.1.20:13378" value={server} onInput={(e) => setServer(e.currentTarget.value)} autocapitalize="off" autocorrect="off" spellcheck={false} inputmode="url" />
      <div class="segmented tight">
        <button type="button" class={mode === 'password' ? 'on' : ''} onClick={() => setMode('password')}>
          Password
        </button>
        <button type="button" class={mode === 'key' ? 'on' : ''} onClick={() => setMode('key')}>
          API key
        </button>
      </div>
      {mode === 'password' ? (
        <>
          <input placeholder="Username" value={user} onInput={(e) => setUser(e.currentTarget.value)} autocapitalize="off" autocorrect="off" spellcheck={false} />
          <input placeholder="Password" type="password" value={pass} onInput={(e) => setPass(e.currentTarget.value)} />
        </>
      ) : (
        <input placeholder="API key (ABS → Settings → API Keys)" value={key} onInput={(e) => setKey(e.currentTarget.value)} autocapitalize="off" autocorrect="off" spellcheck={false} />
      )}
      <button class="btn primary" disabled={busy || !server || (mode === 'password' ? !user : !key)}>
        {busy ? <span class="spinner" /> : <Icon name="link" size={16} />} Connect
      </button>
    </form>
  );
}

function DebridCard({ provider, label, keyHint, keyUrl }) {
  const cfg = useStore(debrid);
  const saved = cfg[provider];
  const [key, setKey] = useState('');
  const [who, setWho] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  if (!saved) {
    return (
      <form
        class="set-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            const name = await cloud.verify(provider, key);
            debrid.patch({ [provider]: key.trim() });
            cloud.forget();
            setWho(name);
            setKey('');
            toast(`Connected to ${label}`);
          } catch (err) {
            toast(err.status === 401 || err.status === 403 ? `${label} rejected that key` : err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <p class="muted">
          Stream the audiobooks already in your {label} cloud. Get your key at{' '}
          <a href={keyUrl} target="_blank" rel="noopener">
            {keyHint}
          </a>
          .
        </p>
        <input placeholder={`${label} API key`} value={key} onInput={(e) => setKey(e.currentTarget.value)} autocapitalize="off" autocorrect="off" spellcheck={false} />
        <button class="btn primary" disabled={busy || !key.trim()}>
          {busy ? <span class="spinner" /> : <Icon name="link" size={16} />} Connect
        </button>
      </form>
    );
  }
  return (
    <>
      <div class="set-row">
        <div>
          <b>Connected</b>
          <small>{who || `${label} key saved`}</small>
        </div>
        <button
          class="pill danger small"
          onClick={() => {
            debrid.patch({ [provider]: '' });
            cloud.forget();
          }}
        >
          Remove
        </button>
      </div>
      <form
        class="set-form inline"
        onSubmit={async (e) => {
          e.preventDefault();
          // Empty box: + picks a .torrent file instead.
          if (!link.trim()) {
            const file = await pickTorrentFile();
            if (!file) return;
            setBusy(true);
            try {
              toast(await cloud.addTorrentFile(provider, file));
              qb.autoForwardSoon();
              cloud.forget();
            } catch (err) {
              toast(err.message);
            } finally {
              setBusy(false);
            }
            return;
          }
          setBusy(true);
          try {
            toast(await cloud.addLink(provider, link));
            qb.autoForwardSoon();
            cloud.forget();
            setLink('');
          } catch (err) {
            toast(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <input placeholder="Magnet or link — or tap + for a .torrent file" value={link} onInput={(e) => setLink(e.currentTarget.value)} autocapitalize="off" autocorrect="off" spellcheck={false} />
        <button class="btn primary" disabled={busy} aria-label={link.trim() ? 'Add' : 'Choose a .torrent file'}>
          {busy ? <span class="spinner" /> : <Icon name="plus" size={16} />}
        </button>
      </form>
    </>
  );
}

function HcSyncToggle() {
  const s = useStore(settings);
  return (
    <Toggle
      label="Sync my progress"
      hint="As you read or listen, the book moves to Reading (Read when you finish) with your page or time, a minute after you stop"
      on={s.hcSync !== false}
      onChange={(v) => settings.patch({ hcSync: v })}
    />
  );
}

function HardcoverCard() {
  const cfg = useStore(hardcover);
  const [tok, setTok] = useState('');
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState('');
  if (cfg.token) {
    return (
      <>
        <div class="set-row">
          <div>
            <b>Connected</b>
            <small>@{cfg.username} · shelves on Home, status buttons on book pages</small>
          </div>
          <button class="pill danger small" onClick={() => hc.disconnect()}>
            Sign out
          </button>
        </div>
        <HcSyncToggle />
        <div class="set-row">
          <div>
            <b>Shelves</b>
            <small>{check || 'Check that your shelves load'}</small>
          </div>
          <button
            class="pill small"
            onClick={async () => {
              setCheck('Loading…');
              try {
                const c = await hc.counts();
                setCheck(`Want to read ${c.want} · Reading ${c.reading} · Read ${c.read}`);
              } catch (e) {
                setCheck('Error: ' + e.message);
              }
            }}
          >
            Test
          </button>
        </div>
      </>
    );
  }
  return (
    <form
      class="set-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          toast(`Connected as @${await hc.connect(tok)}`);
          setTok('');
        } catch (err) {
          toast(err.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p class="muted">
        Show your Want to Read / Currently Reading shelves and update them from the app. Copy your token from{' '}
        <a href="https://hardcover.app/account/api" target="_blank" rel="noopener">
          hardcover.app/account/api
        </a>
        .
      </p>
      <input placeholder="Hardcover API token" value={tok} onInput={(e) => setTok(e.currentTarget.value)} autocapitalize="off" autocorrect="off" spellcheck={false} />
      <button class="btn primary" disabled={busy || !tok.trim()}>
        {busy ? <span class="spinner" /> : <Icon name="link" size={16} />} Connect
      </button>
    </form>
  );
}

function KoSyncCard() {
  const cfg = useStore(kosync);
  const [f, setF] = useState({ server: cfg.server || DEFAULT_SERVER, user: '', password: '' });
  const [busy, setBusy] = useState('');
  if (cfg.user && cfg.key) {
    return (
      <div class="set-row">
        <div>
          <b>Signed in as {cfg.user}</b>
          <small>Your place in EPUBs goes to KOReader; opening a book shows where KOReader is · {cfg.server.replace(/^https?:\/\//, '')}</small>
        </div>
        <button class="pill danger small" onClick={koSignOut}>
          Sign out
        </button>
      </div>
    );
  }
  const go = async (create) => {
    setBusy(create ? 'create' : 'in');
    try {
      await koSignIn({ ...f, user: f.user.trim(), create });
      toast(create ? 'Account made and signed in' : 'Signed in to KOReader Sync');
    } catch (err) {
      toast(/401|unauthor/i.test(err.message) ? 'Wrong user name or password' : /402/.test(err.message) ? 'That user name is taken' : err.message);
    } finally {
      setBusy('');
    }
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.currentTarget.value });
  return (
    <form class="set-form" onSubmit={(e) => (e.preventDefault(), go(false))}>
      <p class="muted">
        Keep your place in a book the same here and in KOReader on your e-reader (KOReader → Tools → Progress sync, same account). Grimmory, BookOrbit and Booklore have their own KOReader sync: put that server's KOReader sync address, user name and password here, and your place goes to your own library (and on to Seekquel, if you linked it there). Works for EPUBs saved on this phone that are the
        same file as on the e-reader.
      </p>
      <input placeholder="Server" value={f.server} onInput={set('server')} autocapitalize="off" autocorrect="off" spellcheck={false} />
      <input placeholder="User name" value={f.user} onInput={set('user')} autocapitalize="off" autocorrect="off" spellcheck={false} />
      <input placeholder="Password" type="password" value={f.password} onInput={set('password')} />
      <div class="btn-row">
        <button class="btn primary" disabled={!!busy || !f.user.trim() || !f.password}>
          {busy === 'in' ? <span class="spinner" /> : <Icon name="link" size={16} />} Sign in
        </button>
        <button type="button" class="btn secondary" disabled={!!busy || !f.user.trim() || !f.password} onClick={() => go(true)}>
          {busy === 'create' ? <span class="spinner" /> : null} Create account
        </button>
      </div>
    </form>
  );
}

function GoodreadsCard() {
  const data = useStore(goodreads);
  const counts = gr.shelves().map((s) => `${s.replace(/-/g, ' ')} ${gr.shelf(s).length}`).join(' · ');
  return (
    <>
      {/* Goodreads switched off its shelf feeds (profile links answer "page not found"), so its own
          export file is the way in. Steps as they worked on a phone: the Goodreads app can't save
          the file, Chrome can. */}
      <p class="muted">Bring in your Goodreads shelves, ratings and read books with Goodreads’ own export file:</p>
      <ol class="muted small gr-steps">
        <li>
          In <b>Chrome</b> (not the Goodreads app), open <b>goodreads.com/review/import</b> and sign in. If the Goodreads app takes over, long-press the link → Open in incognito tab.
        </li>
        <li>
          Tap <b>Export Library</b>. After a minute a link appears under it: “Your export from …”.
        </li>
        <li>
          Tap that link — <b>goodreads_library_export.csv</b> is saved in your Downloads.
        </li>
        <li>
          Tap <b>Import CSV</b> below and pick that file.
        </li>
      </ol>
      <div class="set-row">
        <div>
          <b>{counts ? 'Your Goodreads books' : 'Import your Goodreads export'}</b>
          <small>
            {counts || 'goodreads_library_export.csv'}
            {data.importedAt ? ` · imported ${new Date(data.importedAt).toLocaleDateString()}` : ''}
          </small>
        </div>
        <label class="pill small">
          Import CSV
          <input
            type="file"
            accept=".csv,text/csv,text/comma-separated-values"
            hidden
            onChange={async (e) => {
              const f = e.currentTarget.files?.[0];
              if (!f) return;
              try {
                const n = gr.importCsv(await f.text());
                const r = takeGoodreadsReads(goodreads.get().books);
                toast(`Imported ${n} books · ${r.total} read (${r.rated} rated) count for recommendations`);
              } catch (err) {
                toast(err.message);
              }
            }}
          />
        </label>
      </div>
      {/* Chrome's own tab inside the app (not an Android link, which the Goodreads app would grab). */}
      <button
        class="btn secondary"
        onClick={() => import('@capacitor/browser').then(({ Browser }) => Browser.open({ url: 'https://www.goodreads.com/review/import' })).catch(() => window.open('https://www.goodreads.com/review/import', '_blank'))}
      >
        <Icon name="external" size={16} /> Open Goodreads export page
      </button>
    </>
  );
}

// An addon's own icon, or the puzzle piece when it has none or it won't load
// (some sites, e.g. bookracy.com, block their favicon behind a bot check).
function AddonLogo({ m }) {
  const [bad, setBad] = useState(false);
  const src = m.logo || m.icon;
  return src && !bad ? (
    <img src={src} alt="" class="addon-logo" onError={() => setBad(true)} />
  ) : (
    <span class="addon-logo">
      <Icon name="puzzle" size={18} />
    </span>
  );
}

function AddonsCard() {
  const list = useStore(addons);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [raw, setRaw] = useState(null);
  return (
    <>
      <p class="muted pad-s">
        Paste an addon link: a source addon (a JSON link), a Stremio-style manifest, or an addon collection. Only install addons you trust.
      </p>
      {list.map((a) => (
        <div class="set-row addon-row">
          <AddonLogo m={a.manifest} />
          <div>
            <b>{a.manifest.name}</b>
            <small>
              v{a.manifest.version} · {a.kind === 'source' ? 'source addon · results in Search & book pages' : `${(a.manifest.catalogs || []).length} catalogs`}
            </small>
          </div>
          <button
            class="icon-btn"
            aria-label="Copy the addon's JSON"
            title="Copy the addon's JSON (to share it, or host it on your own worker)"
            onClick={async () => {
              const text = JSON.stringify(a.manifest, null, 2);
              const { copyText } = await import('../lib/report.js');
              toast((await copyText(text)) ? `Copied ${a.manifest.name}'s JSON` : 'Could not copy');
            }}
          >
            <Icon name="link" size={18} />
          </button>
          <button class="icon-btn" aria-label="Remove addon" onClick={() => addonSrc.uninstall(a.manifest.id)}>
            <Icon name="trash" size={18} />
          </button>
          {a.manifest.userConfig?.fields?.length > 0 && <AddonDetails a={a} />}
        </div>
      ))}
      <form
        class="set-form inline"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setRaw(null);
          try {
            const m = await addonSrc.install(url);
            toast(`Installed ${m.name}`);
            setUrl('');
          } catch (err) {
            toast(err.message || 'Install failed');
            if (err.raw) setRaw({ message: err.message, json: JSON.stringify(err.raw, null, 2) });
          } finally {
            setBusy(false);
          }
        }}
      >
        <input placeholder="https://…/manifest.json or a JSON link" value={url} onInput={(e) => setUrl(e.currentTarget.value)} autocapitalize="off" autocorrect="off" spellcheck={false} inputmode="url" />
        <button class="btn primary" disabled={busy || !url}>
          {busy ? <span class="spinner" /> : <Icon name="plus" size={16} />}
        </button>
      </form>
      {raw && (
        <div class="raw-box">
          <p>
            <b>{raw.message}</b> Tap Copy and send this to the developer to get it supported:
          </p>
          <pre>{raw.json.length > 4000 ? raw.json.slice(0, 4000) + '\n…' : raw.json}</pre>
          <div class="chips">
            <button
              class="pill small"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(raw.json);
                  toast('Copied');
                } catch {
                  toast('Long-press the text to copy it');
                }
              }}
            >
              Copy
            </button>
            <button class="pill small ghost" onClick={() => setRaw(null)}>
              Hide
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** Cover sources (Ink & Echo): every book in your library gets its cover from one place; Undo puts them back. */
function CoverSourcesCard() {
  const [src, setSrc] = useState('apple');
  const [run, setRun] = useState(null); // { done, total, found }
  const [undo, setUndo] = useState(() => lastRestyle());
  const books = () => {
    const seen = new Set();
    const all = [...Object.values(library.get() || {}), ...Object.values(progress.get() || {}).map((p) => p?.book)];
    return all.filter((b) => b?.uid && !seen.has(b.uid) && seen.add(b.uid));
  };
  const go = async () => {
    const list = books();
    if (!list.length) return toast('No books in your library yet');
    if (!confirm(`Replace the covers of ${list.length} books with ${COVER_SOURCES[src].name} covers? Books it has no match for keep theirs, and you can undo it.`)) return;
    setRun({ done: 0, total: list.length, found: 0 });
    const r = await restyleCovers(list, src, (done, total, found) => setRun({ done, total, found })).catch(() => ({ found: 0, total: list.length }));
    setRun(null);
    setUndo(lastRestyle());
    toast(r.found ? `${r.found} new cover${r.found === 1 ? '' : 's'}${r.total > r.found ? ` · ${r.total - r.found} kept as they were` : ''}` : 'No matching covers found there');
  };
  return (
    <div class="set-card cover-sources">
      <b>Covers for your whole library</b>
      <small class="muted">Pick where covers come from and change every book at once. For one book: its ⋯ menu → Find cover & details.</small>
      <div class="chips">
        {Object.entries(COVER_SOURCES).map(([k, s]) => (
          <button class={'pill small' + (src === k ? ' active' : '')} onClick={() => setSrc(k)} title={s.note}>
            {s.name}
          </button>
        ))}
      </div>
      <small class="muted">{COVER_SOURCES[src].note}</small>
      <div class="cover-sources-actions">
        <button class="btn primary" disabled={!!run} onClick={go}>
          {run ? `Covers ${run.done}/${run.total} · ${run.found} new` : 'Replace all covers'}
        </button>
        {undo && !run && (
          <button
            class="pill small"
            onClick={() => {
              const n = undoRestyle();
              setUndo(null);
              toast(`Put back ${n} cover${n === 1 ? '' : 's'}`);
            }}
          >
            Undo last change
          </button>
        )}
      </div>
    </div>
  );
}

function MetadataCard() {
  const st = useStore(settings);
  const order = (st.metaOrder || Object.keys(PROVIDERS)).filter((k) => PROVIDERS[k]);
  const on = st.metaProviders || {};
  const move = (i, d) => {
    const next = order.slice();
    [next[i], next[i + d]] = [next[i + d], next[i]];
    settings.patch({ metaOrder: next });
  };
  return (
    <>
      <p class="muted pad-s">Used for covers, clean titles, narrators and descriptions of {STORE ? 'your cloud files' : 'TorBox / Real-Debrid files'}, addon results and Goodreads imports. Tried top to bottom.</p>
      {order.map((k, i) => (
        <div class="set-row meta-row">
          <div class="meta-order">
            <button class="icon-btn tiny" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
              ▲
            </button>
            <button class="icon-btn tiny" disabled={i === order.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
              ▼
            </button>
          </div>
          <div class="meta-name">
            <b>{PROVIDERS[k].name}</b>
            <small>{PROVIDERS[k].blurb}</small>
          </div>
          <input type="checkbox" class="switch" checked={on[k] !== false} onChange={(e) => settings.patch({ metaProviders: { ...on, [k]: e.currentTarget.checked } })} />
        </div>
      ))}
      {!STORE && (
        <div class="set-row">
          <div>
            <b>Comic Vine</b>
            <small>
              Publisher, year, issues and summaries on comic pages. Your free key:{' '}
              <a href="https://comicvine.gamespot.com/api/" target="_blank" rel="noopener noreferrer">
                comicvine.gamespot.com/api
              </a>
            </small>
          </div>
          <input
            class="cv-key"
            type="password"
            placeholder="API key"
            value={st.comicvineKey || ''}
            onChange={(e) => settings.patch({ comicvineKey: e.currentTarget.value.trim() })}
            autocapitalize="off"
            autocorrect="off"
            spellcheck={false}
          />
        </div>
      )}
      <div class="set-row">
        <b>Metadata cache</b>
        <button
          class="pill small"
          onClick={() => {
            clearMetaCache();
            toast('Metadata will be looked up again');
          }}
        >
          Refresh all
        </button>
      </div>
    </>
  );
}

function PreferredDebrid() {
  const st = useStore(settings);
  useStore(debrid);
  // Two or more services connected: which one Add / Play uses.
  const list = [['torbox', 'TorBox'], ['realdebrid', 'Real-Debrid'], ...Object.entries(MORE).map(([p, m]) => [p, m.name])].filter(([p]) => cloud.connectedProviders(p).includes(p));
  if (list.length < 2) return null;
  const current = cloud.preferredProvider(st.debridPreferred);
  return (
    <Section icon="cloud" title={STORE ? 'Default cloud service' : 'Default debrid'}>
      <div class="set-row">
        <div>
          <b>Use for Add / Play</b>
          <small>Source addon results go to this service</small>
        </div>
        <div class="chips">
          {list.map(([k, label]) => (
            <button class={'pill small' + (current === k ? ' active' : '')} onClick={() => settings.patch({ debridPreferred: k })}>
              {label}
            </button>
          ))}
        </div>
      </div>
    </Section>
  );
}

// Things looked for in Settings that live elsewhere in the app: a way there.
const ELSEWHERE = [
  {
    words: 'downloads offline saved on phone storage space',
    label: 'Books saved on this phone (downloads)',
    note: 'Library → Audiobooks → Downloaded',
    go: async () => {
      const { libView } = await import('./Library.jsx');
      libView.set((v) => ({ ...v, tab: 'audio', where: 'downloaded', open: true }));
      nav.tab('library');
    },
  },
];

/** Every word typed is somewhere in the text (any order, any case). */
const hasAll = (text, q) => {
  const t = String(text || '').toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => t.includes(w));
};

/**
 * Searching: hides the settings (each row of each section) that don't have the words, and the
 * sections and group names left with nothing. A section whose name (or keywords) fits keeps all
 * of its rows. Done on the page itself, so every label and hint is searched as it reads.
 */
function useFilter(root, q) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const all = el.querySelectorAll('.set-section, .set-section .set-card > *, .set-group, .update-card');
    all.forEach((n) => (n.style.display = ''));
    if (!q) return;
    for (const sec of el.querySelectorAll('.set-section')) {
      const whole = hasAll(sec.dataset.keys, q);
      let any = whole;
      for (const row of sec.querySelectorAll('.set-card > *')) {
        const fits = whole || hasAll(row.textContent, q) || [...row.querySelectorAll('input[placeholder]')].some((i) => hasAll(i.placeholder, q));
        row.style.display = fits ? '' : 'none';
        any ||= fits;
      }
      sec.style.display = any ? '' : 'none';
    }
    el.querySelectorAll('.set-group, .update-card').forEach((n) => (n.style.display = 'none'));
  });
}

export function Settings() {
  const st = useStore(settings);
  useStore(aiOff); // AI switched on / off: show or hide its settings
  const setSource = (k, v) => settings.patch({ sources: { ...st.sources, [k]: v } });
  const [q, setQ] = useState('');
  const root = useRef(null);
  useFilter(root, q.trim());
  // Which group's page is open ('' = the list of groups). Back returns to the list.
  const [page, setPage] = useState('');
  useBackClose(!!page, () => setPage(''));
  // Opened on a group from elsewhere (a book page's "Bring your books").
  useEffect(() => {
    const go = (e) => {
      takePendingGroup();
      openPage(e.detail);
    };
    const first = takePendingGroup();
    if (first) openPage(first);
    window.addEventListener('ay:settings-group', go);
    return () => window.removeEventListener('ay:settings-group', go);
  }, []);
  const searching = !!q.trim();
  const openPage = (id) => {
    setPage(id);
    root.current?.closest('.screen-scroll, .screen')?.scrollTo?.(0, 0);
    window.scrollTo?.(0, 0);
  };
  const pageTitle = GROUPS.find((g) => g.id === page)?.title || 'Settings';
  const away = q.trim() ? ELSEWHERE.filter((x) => q.trim().toLowerCase().split(/\s+/).some((w) => w.length > 2 && x.words.includes(w))) : [];
  return (
    <SearchCtx.Provider value={q.trim()}>
    <div class={'screen settings' + (page && !searching ? ' in-group' + (soloGroup(page) ? ' solo' : '') : '')} ref={root}>
      <div class="screen-head">
        {page && !searching && (
          <button class="icon-btn set-back" aria-label="All settings" onClick={() => setPage('')}>
            <Icon name="back" size={20} />
          </button>
        )}
        <h1 class="screen-title">{searching ? 'Settings' : pageTitle}</h1>
      </div>
      <div class="set-search">
        <Icon name="search" size={17} />
        <input type="search" value={q} placeholder="Search settings — “music”, “folders”, “sleep”…" onInput={(e) => setQ(e.currentTarget.value)} />
      </div>
      {away.map((x) => (
        <button class="set-away" onClick={x.go}>
          <b>{x.label}</b>
          <small>{x.note} ›</small>
        </button>
      ))}

      {/* The version and Check live at the end; up here only while an update is waiting. */}
      {updateAvailable() && !page && <UpdateCard />}
      {/* The first screen: the groups. A group (or a search) shows the sections below. */}
      {!page && !searching && <SettingsHome open={openPage} />}
      {(page || searching) && (
      <GroupCtx.Provider value={searching ? '' : page}>
      {isWeb && (
        <Section icon="link" title="Web app">
          <WebRelayCard />
        </Section>
      )}
      <p class="set-group">Account</p>
      <Section icon="user" title="Account & sync">
        <NameRow />
        <AccountCard />
      </Section>

      <p class="set-group">Where your books are</p>
      <Section icon="headphones" title="Your files on this phone" keys="local files folders storage phone own audiobooks downloaded mp3 m4b epub pdf add folder">
        <PhoneFilesCard />
      </Section>
      <Section icon="server" title="Audiobookshelf" keys="server files library abs sign in">
        <AbsCard />
      </Section>
      <Section icon="cloud" title="Cloud storage" keys="cloud storage webdav dropbox nextcloud owncloud synology pcloud koofr box drive smb samba nas share home shared folder qnap windows">
        <CloudDrivesCard />
      </Section>
      <Section icon="library" title="OPDS catalogs" keys="opds calibre calibre-web kavita komga cops ebook server catalog library">
        <OpdsCard />
      </Section>
      {/* Not in the store edition (edition.js): home server, tracker, torrent app, Usenet. */}
      {!STORE && (
        <Section icon="server" title="Home server (qBittorrent)">
          <QbitCard />
        </Section>
      )}
      {!STORE && (
        <Section icon="external" title="Tracker">
          <TrackerCard />
        </Section>
      )}
      {STORE && (
        <Section icon="plus" title="Bring your books" keys="addon link json manifest key cloud service account connect">
          <BringCard />
        </Section>
      )}
      {!STORE && localSrc.available && !localSrc.isIos && (
        <Section icon="download" title="Torrent app" keys="torrent app libretorrent flud magnet download without torbox">
          <TorrentAppCard />
        </Section>
      )}
      {!STORE && (
      <Section icon="cloud" title="TorBox" keys="cloud debrid music files key">
        <DebridCard provider="torbox" label="TorBox" keyHint="torbox.app/settings" keyUrl="https://torbox.app/settings" />
        <MusicToggle />
      </Section>
      )}
      {!STORE && (
      <Section icon="cloud" title="Real-Debrid" keys="cloud debrid music files key">
        <DebridCard provider="realdebrid" label="Real-Debrid" keyHint="real-debrid.com/apitoken" keyUrl="https://real-debrid.com/apitoken" />
        <MusicToggle />
      </Section>
      )}
      {!STORE && Object.entries(MORE).map(([p, m]) => (
        <Section icon="cloud" title={m.name} keys="cloud debrid key alldebrid premiumize debrid-link">
          <DebridCard provider={p} label={m.name} keyHint={m.keyHint} keyUrl={m.keyUrl} />
        </Section>
      ))}
      <PreferredDebrid />
      {!STORE && (
        <Section icon="cloud" title="Usenet (Easynews, indexers)" keys="usenet easynews newznab nzb nzbgeek ninja ninjacentral treasure maps indexer german sabnzbd nzbget home downloader">
          <UsenetCard />
        </Section>
      )}
      <Section icon="search" title="Finding your books" keys="order phone cloud server first copy">
        <FindOrderCard />
      </Section>
      {!STORE && (
        <Section icon="puzzle" title="Addons">
          <AddonsCard />
        </Section>
      )}
      <Section icon="download" title="Downloads" keys="storage offline phone files space">
        <DownloadsCard />
      </Section>
      <Section icon="upload" title="Send to Kindle">
        <KindleCard />
      </Section>
      <p class="set-group">Voices & book info</p>
      <Section icon="headphones" title="Voices">
        <VoicesCard />
      </Section>
      <Section icon="info" title="Metadata providers" keys="covers cover source apple audible google whole library replace">
        <MetadataCard />
        <CoverSourcesCard />
      </Section>
      <Section icon="book" title="Hardcover">
        <HardcoverCard />
      </Section>
      <Section icon="replay" title="KOReader Sync">
        <KoSyncCard />
      </Section>
      <Section icon="library" title="Goodreads">
        <GoodreadsCard />
      </Section>

      <p class="set-group">App</p>
      <Section icon="download" title="Storage" keys="storage space size room clear cache gb mb full phone">
        <StorageCard />
      </Section>
      <Section icon="palette" title="Appearance" keys="covers theme colours dark light motion finish premium plain widget quote lighter lite slow lag smooth battery blur shadow animation motion effects app icon launcher">
        {canPickIcon() && <AppIconPicker />}
        {/* Look (owner, 30 Dec): the Journal look as a choice; Classic stays the default. */}
        <div class="set-row column">
          <div>
            <b>Look</b>
            <small>Classic, or the new Journal look (beta) — big covers, serif headings, a Ready card on book pages. The app restarts in it.</small>
          </div>
          <div class="chips">
            {[
              ['classic', 'Classic'],
              ['journal', 'Journal (beta)'],
            ].map(([k, label]) => (
              <button class={'pill small' + (lookNow() === k ? ' active' : '')} onClick={() => setLook(k)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div class="set-row column">
          <div>
            <b>Mode</b>
            <small>Like phone: light by day, dark at night — each with the colours you last picked for it below</small>
          </div>
          <div class="chips">
            {['system', 'light', 'dark', 'amoled'].map((m) => (
              <button class={'pill small' + (st.mode === m ? ' active' : '')} onClick={() => settings.patch({ mode: m })}>
                {m === 'amoled' ? 'Black' : m === 'system' ? 'Like phone' : m[0].toUpperCase() + m.slice(1)}
              </button>
            ))}
          </div>
        </div>
        {/* Effects: each off unless you turn it on — the app stays light and smooth on any phone. */}
        <label class="set-row">
          <div>
            <b>Animations</b>
            <small>The cover breathing while it plays, play ⇄ pause, a ripple on skip, a moon for the sleep timer. Off keeps the app still and light.</small>
          </div>
          <input type="checkbox" class="switch" checked={(st.motion || 'off') !== 'off'} onChange={(e) => settings.patch({ motion: e.currentTarget.checked ? 'gentle' : 'off' })} />
        </label>
        {(st.motion || 'off') !== 'off' && (
          <div class="set-row">
            <small>How much</small>
            <div class="chips">
              {[
                ['gentle', 'Gentle'],
                ['full', 'Full'],
              ].map(([m, label]) => (
                <button class={'pill small' + (st.motion === m ? ' active' : '')} onClick={() => settings.patch({ motion: m })}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        <label class="set-row">
          <div>
            <b>Glass blur</b>
            <small>Frosted, see-through tab bar, sheets and player. Pretty, but the costliest thing to draw on a slower phone.</small>
          </div>
          <input type="checkbox" class="switch" checked={!!st.effects?.blur} onChange={(e) => settings.patch({ effects: { ...st.effects, blur: e.currentTarget.checked } })} />
        </label>
        <label class="set-row">
          <div>
            <b>Shadows</b>
            <small>Soft shadows under cards, covers, sheets and buttons.</small>
          </div>
          <input type="checkbox" class="switch" checked={!!st.effects?.shadows} onChange={(e) => settings.patch({ effects: { ...st.effects, shadows: e.currentTarget.checked } })} />
        </label>
        <div class="set-row column">
          <div>
            <b>Finish</b>
            <small>Premium: book titles and headings in a bookish font, covers with a spine, a soft shine on cards and buttons, a floating glass tab bar and a fine paper grain. Plain: the flat look from before. Your colours stay the same either way.</small>
          </div>
          <div class="chips">
            {[
              ['premium', 'Premium'],
              ['plain', 'Plain'],
            ].map(([m, label]) => (
              <button class={'pill small' + ((st.finish || 'premium') === m ? ' active' : '')} onClick={() => settings.patch({ finish: m })}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {/* Every colour theme right here, light and dark: one tap sets the mode and the colours. */}
        {[
          ['Light', true],
          ['Dark', false],
        ].map(([label, light]) => (
          <div class="set-row column">
            <b>{label} colours</b>
            <div class="palette-grid">
              {PALETTES.filter((p) => p.light === light).map((p) => (
                <button
                  class={'palette' + (activePalette(st, light ? 'light' : 'dark') === p.id && !(st.mode === 'amoled' && !light) ? ' active' : '')}
                  style={{ background: `linear-gradient(160deg, ${p.swatch[0]} 45%, ${p.swatch[1]})`, color: p.light ? '#1b1b1f' : '#f1eef8' }}
                  // Shown at once (switches to that mode), and kept for that mode when you go back to "Like phone".
                  onClick={() => settings.patch({ jrFollow: p.id !== 'ivory' && p.id !== 'paperink', palette: p.id, [light ? 'paletteLight' : 'paletteDark']: p.id, mode: light ? 'light' : 'dark', ...(p.accent ? { accent: p.accent } : {}) })}
                >
                  <span class="palette-dot" />
                  {p.name}
                </button>
              ))}
              {!light && (
                <button class={'palette' + (st.mode === 'amoled' ? ' active' : '')} style={{ background: '#000', color: '#f1eef8' }} onClick={() => settings.patch({ mode: 'amoled' })}>
                  <span class="palette-dot" />
                  Black
                </button>
              )}
            </div>
          </div>
        ))}
        {!isInk(activePalette(st)) && <div class="set-row column">
          <b>Accent</b>
          <div class="accent-grid">
            {Object.entries(ACCENTS).map(([k, a]) => (
              <button
                class={'accent' + ((ACCENTS[st.accent] ? st.accent : 'audiohub') === k ? ' active' : '')}
                style={{ background: `linear-gradient(135deg, ${a.a}, ${a.b})` }}
                onClick={() => settings.patch({ accent: k, jrFollow: true })}
                aria-label={a.name}
              >
                <span>{a.name}</span>
              </button>
            ))}
          </div>
        </div>}
        <SsToggle />
        <Toggle label="Podcasts tab" hint="Show Podcasts in the bar at the bottom (off: hidden; podcasts you follow stay)" on={st.podcastsTab !== false} onChange={(v) => settings.patch({ podcastsTab: v })} />
        <Toggle label="Dynamic colour" hint="Tint the player and book pages from the cover art" on={st.dynamicColor} onChange={(v) => settings.patch({ dynamicColor: v })} />
        <PlayerBackgroundPicker st={st} />
        <Toggle label="Night mode" hint="At night the player turns dark and warm, with bigger buttons, and dims itself after 20 seconds (tap to wake)" on={st.nightMode !== false} onChange={(v) => settings.patch({ nightMode: v })} />
        {st.nightMode !== false && (
          <Stepper label="Night starts" value={st.nightFrom ?? 22} options={[19, 20, 21, 22, 23, 0]} fmt={(v) => `${v === 0 ? 12 : v > 12 ? v - 12 : v} ${v >= 12 ? 'pm' : 'am'}`} onChange={(v) => settings.patch({ nightFrom: v })} />
        )}
        {st.nightMode !== false && (
          <Stepper label="Night ends" value={st.nightTo ?? 6} options={[5, 6, 7, 8]} fmt={(v) => `${v} am`} onChange={(v) => settings.patch({ nightTo: v })} />
        )}
        <Toggle
          label="Taps you can feel"
          hint={`A small tap on play / pause, skips, bookmarks and long-press menus${hasLevels ? '' : ' (iPhone uses its own tap strength)'}`}
          on={st.haptics !== false}
          onChange={(v) => (settings.patch({ haptics: v }), v && haptic(st.hapticLevel ?? 1))}
        />
        {st.haptics !== false && hasLevels && (
          <Stepper label="Tap strength" value={st.hapticLevel ?? 1} options={[0, 1, 2, 3]} fmt={(v) => HAPTIC_LEVELS[v][0]} onChange={(v) => (settings.patch({ hapticLevel: v }), haptic(v))} />
        )}
        {(platform === 'android' || platform === 'ios') && <QuoteWidgetRows st={st} />}
      </Section>

      <Section icon="headphones" title="Playback" keys="skip speed sleep timer silence boost car pause rewind finish finished line start slow fast timer">
        <PlayStartTimer />
        <Stepper label="Counts as finished at" value={Number(st.finishAt) || 0} options={[0, 0.98, 0.95, 0.9]} fmt={(v) => (v ? Math.round(v * 100) + '%' : 'the end')} onChange={(v) => settings.patch({ finishAt: v })} />
        <Stepper label="Skip back" value={st.skipBack} options={[5, 10, 15, 30, 60]} fmt={(v) => v + 's'} onChange={(v) => settings.patch({ skipBack: v })} />
        <Stepper label="Skip forward" value={st.skipForward} options={[10, 15, 30, 45, 60]} fmt={(v) => v + 's'} onChange={(v) => settings.patch({ skipForward: v })} />
        <Toggle label="Scenes: find the exact spot" hint="After jumping to a scene you asked for, the app listens to a few seconds with live text and moves to the scene's own sentence (about 15 seconds more). Off: it stays at its first estimate." on={st.sceneCorrect !== false} onChange={(v) => settings.patch({ sceneCorrect: v })} />
        <Toggle label="Back a little when you carry on" hint="So you don't lose the thread: how far back it starts after a short pause, a longer one and a day or more" on={st.resumeRewind !== false} onChange={(v) => settings.patch({ resumeRewind: v })} />
        {st.resumeRewind !== false && (
          <>
            <Stepper label="Paused under 5 min" value={st.rewindShort ?? 5} options={[0, 3, 5, 10]} fmt={(v) => (v ? v + 's' : 'none')} onChange={(v) => settings.patch({ rewindShort: v, rewindDay: st.rewindDay ?? 15, rewindLong: st.rewindLong ?? 60 })} />
            <Stepper label="Under a day" value={st.rewindDay ?? 15} options={[0, 10, 15, 30]} fmt={(v) => (v ? v + 's' : 'none')} onChange={(v) => settings.patch({ rewindShort: st.rewindShort ?? 5, rewindDay: v, rewindLong: st.rewindLong ?? 60 })} />
            <Stepper label="A day or more" value={st.rewindLong ?? 60} options={[0, 30, 60, 120]} fmt={(v) => (!v ? 'none' : v >= 60 ? v / 60 + ' min' : v + 's')} onChange={(v) => settings.patch({ rewindShort: st.rewindShort ?? 5, rewindDay: st.rewindDay ?? 15, rewindLong: v })} />
          </>
        )}
        <Toggle label="Start at a pause in speech" hint="Android: after a pause (and the rewind you set), steps back to the narrator's last breath, so it never starts mid-word" on={st.startAtPause !== false} onChange={(v) => settings.patch({ startAtPause: v })} />
        {nativeExtras && (
          <div class="set-row lock-pick">
            <div>
              <b>Lock-screen buttons</b>
              <small>Up to 3 next to back · play · forward, on the lock screen, the notification and in the car. Ask opens Driving mode over the lock screen.</small>
              <div class="chips">
                {LOCK_BUTTONS.map(([id, label]) => {
                  const cur = Array.isArray(st.lockButtons) ? st.lockButtons : LOCK_DEFAULT;
                  return (
                    <button class={'pill small' + (cur.includes(id) ? ' active' : '')} aria-pressed={cur.includes(id)} onClick={() => settings.patch({ lockButtons: toggleLock(cur, id) })}>
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
        <div class="set-row">
          <div>
            <b>After the sleep timer, go back</b>
            <small>How far "Go back" on "You drifted off?" takes you</small>
          </div>
          <select class="sleep-back" value={String(st.sleepBack || 10)} onChange={(e) => settings.patch({ sleepBack: +e.currentTarget.value })}>
            {[5, 10, 15, 20, 30, 45, 60].map((m) => (
              <option value={String(m)}>{m} min</option>
            ))}
          </select>
        </div>
        <Toggle label="Shake to restart the sleep timer" hint="Android: while the sleep timer runs, or up to 2 minutes after it paused the book, a firm shake starts it again" on={st.shakeSleep !== false} onChange={(v) => settings.patch({ shakeSleep: v })} />
        <Toggle label="Play on headphones restarts the sleep timer" hint="Pause while it fades out keeps the book playing with the timer again; Play within 2 minutes after it paused the book starts it again. A note on the phone says when it stopped." on={st.sleepResume !== false} onChange={(v) => settings.patch({ sleepResume: v })} />
        <Toggle label="Skip credits" hint="Opening and end credits and the publisher's intro are skipped when their chapter starts (going back to one on purpose plays it)" on={st.skipCredits !== false} onChange={(v) => settings.patch({ skipCredits: v })} />
        <Toggle label="Play Up next by itself" hint="When a book ends, the next one in Up next starts (press and hold a book → Add to Up next)" on={st.upNextAuto !== false} onChange={(v) => settings.patch({ upNextAuto: v })} />
      </Section>

      <Section icon="sparkle" title="Your taste">
        <YourTaste />
      </Section>

      <Section icon="book" title="Books you've read">
        <ReadImport />
        <HiddenRecs />
      </Section>

      <Section icon="ai" title="AI (bookseller & story helper)">
        <AiSwitch />
        {aiOn() && <AiCard />}
        {aiOn() && <VoiceToggle />}
      </Section>


      {secureDnsAvailable() && (
        <Section icon="link" title="Network" keys="dns secure doh private blocked network carrier jio airtel mobile data">
          <SecureDnsToggle />
        </Section>
      )}
      <Section icon="list" title="Sources" keys="search torrents ebooks audiobooks addons">
        <SourceOrder st={st} setSource={setSource} />
        <Stepper label="Ebook language" value={st.language} options={['en', 'fr', 'de', 'es', 'it', 'pt', 'nl']} fmt={(v) => v.toUpperCase()} onChange={(v) => settings.patch({ language: v })} />
      </Section>

      <Section icon="database" title="Data">
        <BackupRow />
        <StorageUse />
        <div class="set-row">
          <b>Network cache</b>
          <button
            class="pill small"
            onClick={() => {
              clearHttpCache();
              toast('Cache cleared');
            }}
          >
            Clear
          </button>
        </div>
      </Section>

      <p class="set-group">Help</p>
      {/* A row like the sections around it (it opens a sheet instead of folding open). */}
      {(searching || page === 'help') && (
        <section class="set-section">
          <button class="set-head" onClick={() => import('../components/whats-new.jsx').then((m) => m.showWhatsNew())}>
            <Icon name="sparkle" size={20} />
            <span>What’s new in this version</span>
            <Icon name="next" size={18} />
          </button>
        </section>
      )}
      <Section icon="alert" title="Issues & support">
        <SupportLinks />
        <b class="set-sub">Report a problem</b>
        <ReportCard />
      </Section>
      </GroupCtx.Provider>
      )}

      {(searching || page === 'help') && !updateAvailable() && <UpdateCard />}
      {(searching || page === 'help') && (
        <p class="about">
          AudioYam {APP_VERSION}
          <br />
          Addons and servers you add are your responsibility.
        </p>
      )}
      {q.trim() && <p class="muted pad set-none">Not what you're after? Try another word — or ask in Issues & support.</p>}
      <div class="footer-space" />
    </div>
    </SearchCtx.Provider>
  );
}


/** Last auto-send check, so you can see it's working (or why it isn't). */
function AutoSendStatus() {
  const a = useStore(qb.autoLast);
  const [busy, setBusy] = useState(false);
  const when = a.at ? new Date(a.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <div class="auto-status">
      <small class={a.error ? 'err' : 'muted'}>
        {!a.at ? 'Not checked yet — happens when the app opens.' : a.error ? `Last check ${when}: couldn't send — ${a.error}` : `Last check ${when}: ${a.sent ? `sent ${a.sent}` : 'nothing new'}.`}
      </small>
      <button
        class="pill small ghost"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const m = await qb.autoForward({ force: true });
            toast(m || (qb.autoLast.get().error ? `Couldn't send: ${qb.autoLast.get().error}` : 'Nothing new to send'));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <span class="spinner small" /> : 'Check now'}
      </button>
    </div>
  );
}

/** Send to Kindle: your Kindles (name + @kindle.com address) and the e-mail account(s) that send to them — Gmail or any mail server. */
function KindleCard() {
  const k = useStore(kindle);
  const [t, setT] = useState({ name: '', email: '' });
  const [g, setG] = useState({ email: '', password: '', host: '', port: '', security: 'starttls', user: '' });
  const [ownServer, setOwnServer] = useState(false);
  const okKindle = /^[^\s@]+@(free\.)?kindle\.(com|cn)$/i.test(t.email.trim());
  const okGmail = /^[^\s@]+@(gmail|googlemail)\.com$/i.test(g.email.trim()) || /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(g.email.trim());
  // Gmail's app password is 16 letters; other servers have their own rules.
  const gmail = !ownServer && /@(gmail|googlemail)\.com$/i.test(g.email.trim());
  const okPass = gmail ? g.password.replace(/\s/g, '').length === 16 : g.password.length > 0;
  const known = knownServer(g.email);
  const remove = (key, i) => kindle.set((x) => ({ ...x, [key]: x[key].filter((_, j) => j !== i) }));
  return (
    <>
      <p class="muted">
        With a Kindle and an e-mail account below (Gmail, Outlook, iCloud… or your own mail server), Kindle buttons e-mail the book <b>straight to the Kindle</b> — no e-mail app.
        With several Kindles, you pick one (or all) each time. Without an account here, Kindle buttons open your e-mail app instead.
      </p>
      {!canMailHere && (
        <p class="muted small kindle-here">
          <b>In the web app</b> Kindle buttons <b>download</b> the book (a browser can’t send e-mail). Then upload it at <b>amazon.com/sendtokindle</b>. Sending straight to the Kindle works in the Android and iPhone apps.
        </p>
      )}

      <b class="set-sub">Kindles</b>
      {k.targets.map((x, i) => (
        <div class="set-row">
          <div>
            <b>{x.name}</b>
            <small>{x.email}</small>
          </div>
          <button class="icon-btn" aria-label={`Remove ${x.name}`} onClick={() => remove('targets', i)}>
            <Icon name="trash" size={18} />
          </button>
        </div>
      ))}
      <form
        class="set-form kindle-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!okKindle) return toast("That doesn't look like a Kindle address (…@kindle.com)");
          kindle.set((x) => ({ ...x, targets: [...x.targets.filter((y) => y.email.toLowerCase() !== t.email.trim().toLowerCase()), { name: t.name.trim() || `Kindle ${x.targets.length + 1}`, email: t.email.trim() }] }));
          setT({ name: '', email: '' });
          toast('Kindle added');
        }}
      >
        <input value={t.name} placeholder="Name, e.g. Pooja's Kindle" onInput={(e) => setT({ ...t, name: e.currentTarget.value })} />
        <input type="email" value={t.email} placeholder="name_abc123@kindle.com" autocapitalize="off" autocorrect="off" spellcheck={false} onInput={(e) => setT({ ...t, email: e.currentTarget.value })} />
        <button class="btn primary" disabled={!t.email.trim()}>
          <Icon name="plus" size={16} /> Add Kindle
        </button>
      </form>
      <p class="muted small">
        Find a Kindle's address: <b>amazon.com → Manage Your Content and Devices → Preferences → Personal Document Settings</b>.
      </p>

      <b class="set-sub">Send from</b>
      {k.senders.map((x, i) => (
        <div class="set-row">
          <div>
            <b>{x.email}</b>
            <small>
              {smtpFor(x).host}:{smtpFor(x).port} · password saved on this phone
            </small>
          </div>
          <button class="icon-btn" aria-label={`Remove ${x.email}`} onClick={() => remove('senders', i)}>
            <Icon name="trash" size={18} />
          </button>
        </div>
      ))}
      <form
        class="set-form kindle-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!okGmail) return toast('Enter the e-mail address to send from');
          if (!okPass) return toast(gmail ? 'A Gmail app password is 16 letters (Google shows it as 4 groups of 4)' : 'Enter the password for this mail server');
          if (!ownServer && !known && !/@(gmail|googlemail)\.com$/i.test(g.email.trim())) {
            setOwnServer(true);
            return toast('Enter your mail server (SMTP) for this address');
          }
          if (ownServer && !g.host.trim()) return toast('Enter the mail server, e.g. smtp.example.com');
          const own = ownServer ? { host: g.host.trim(), port: Number(g.port) || 0, security: g.security, user: g.user.trim() } : {};
          kindle.set((x) => ({ ...x, senders: [...x.senders.filter((y) => y.email.toLowerCase() !== g.email.trim().toLowerCase()), { email: g.email.trim(), password: gmail ? g.password.replace(/\s/g, '') : g.password, ...own }] }));
          setG({ email: '', password: '', host: '', port: '', security: 'starttls', user: '' });
          setOwnServer(false);
          toast('Added — Kindle buttons now send directly');
        }}
      >
        <input type="email" value={g.email} placeholder="you@gmail.com (or any address)" autocapitalize="off" autocorrect="off" spellcheck={false} onInput={(e) => setG({ ...g, email: e.currentTarget.value })} />
        <input type="password" value={g.password} placeholder={gmail ? 'App password (16 letters)' : 'Password (or app password)'} autocapitalize="off" autocorrect="off" spellcheck={false} onInput={(e) => setG({ ...g, password: e.currentTarget.value })} />
        {!ownServer && g.email.includes('@') && (
          <small class="muted">
            {known || gmail ? `Sends through ${smtpFor(g).host}. ` : 'Unknown provider — '}
            <a href="#" onClick={(e) => (e.preventDefault(), setOwnServer(true))}>
              Use my own mail server
            </a>
          </small>
        )}
        {ownServer && (
          <>
            <input value={g.host} placeholder="Mail server (SMTP), e.g. smtp.example.com" autocapitalize="off" autocorrect="off" spellcheck={false} onInput={(e) => setG({ ...g, host: e.currentTarget.value })} />
            <input value={g.port} inputMode="numeric" placeholder="Port (587 or 465)" onInput={(e) => setG({ ...g, port: e.currentTarget.value.replace(/\D/g, '') })} />
            <div class="chips">
              {[
                ['starttls', 'STARTTLS (587)'],
                ['ssl', 'SSL / TLS (465)'],
                ['none', 'None'],
              ].map(([k, label]) => (
                <button type="button" class={'pill small' + (g.security === k ? ' active' : '')} onClick={() => setG({ ...g, security: k })}>
                  {label}
                </button>
              ))}
            </div>
            <input value={g.user} placeholder="Username (if not the e-mail address)" autocapitalize="off" autocorrect="off" spellcheck={false} onInput={(e) => setG({ ...g, user: e.currentTarget.value })} />
          </>
        )}
        <button class="btn primary" disabled={!g.email.trim() || !g.password.trim()}>
          <Icon name="plus" size={16} /> Add sender
        </button>
      </form>
      <p class="muted small">
        <b>Gmail:</b> use an <b>app password</b> (not your normal password): turn on 2-Step Verification in your Google account, then <b>myaccount.google.com/apppasswords</b> →
        create one named "AudioYam" → copy the 16 letters here. <b>Other providers</b> (Outlook, iCloud, Yahoo, Fastmail…) are filled in by themselves — most want an app password
        too; or enter <b>your own mail server</b>. Then add the sending address to each Kindle's <b>Approved Personal Document E-mail List</b> (same Amazon page as above). EPUB and
        PDF work; books up to about 18 MB.
      </p>
    </>
  );
}

/** Settings → Appearance: what's behind the full-screen player. */
function PlayerBackgroundPicker({ st }) {
  const cur = st.playerBg || 'cover';
  const custom = useCustomWallpaper(true);
  const pick = (v) => settings.patch({ playerBg: v });
  const tiles = [
    ['cover', 'Cover art', null, 'fx-cover'],
    ['living', 'Living colour', null, 'fx-living'],
    ['plain', 'Plain', null, 'fx-plain'],
    ...WALLPAPERS.map(([id, name]) => [`wall:${id}`, name, wallpaperUrl(id, true)]),
  ];
  return (
    <div class="set-row column">
      <div>
        <b>Player background</b>
        <small>Behind the full-screen player</small>
      </div>
      <div class="chips" role="group" aria-label="Player cover">
        {[['full', 'Full cover'], ['framed', 'Framed']].map(([v, name]) => (
          <button type="button" class={'pill small' + ((st.playerArt || 'full') === v ? ' active' : '')} onClick={() => settings.patch({ playerArt: v })}>
            {name}
          </button>
        ))}
      </div>
      <div class="wall-grid">
        {tiles.map(([v, name, img, fx]) => (
          <button class={'wall-tile' + (cur === v ? ' active' : '') + (fx ? ' ' + fx : '')} onClick={() => pick(v)} aria-label={name}>
            {img && <img src={img} alt="" loading="lazy" />}
            <span>{name}</span>
          </button>
        ))}
        <label class={'wall-tile photo' + (cur === 'photo' ? ' active' : '')}>
          {custom ? <img src={custom} alt="" /> : <Icon name="plus" size={22} />}
          <span>{custom ? 'Your photo' : 'Add photo'}</span>
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const f = e.currentTarget.files?.[0];
              if (!f) return;
              try {
                await saveCustom(f);
                pick('photo');
                toast('Your photo is the player background now');
              } catch (err) {
                toast("Couldn't use that picture: " + err.message);
              }
            }}
          />
          {custom && cur !== 'photo' && (
            <button
              class="wall-use"
              onClick={(e) => {
                e.preventDefault();
                pick('photo');
              }}
            >
              Use
            </button>
          )}
        </label>
      </div>
      {(cur.startsWith('wall:') || cur === 'photo') && (
        <div class="dim-row">
          <small>Darken</small>
          <input type="range" min="0" max="0.8" step="0.05" value={st.playerDim ?? 0.45} onInput={(e) => settings.patch({ playerDim: +e.currentTarget.value })} />
        </div>
      )}
    </div>
  );
}

/** Books you marked "Not interested" on recommendations: count, and show them again. */
function HiddenRecs() {
  const all = useStore(notInterested);
  const read = useStore(alreadyRead);
  const n = Object.keys(all || {}).length;
  const r = Object.keys(read || {}).length;
  if (!n && !r) return null;
  return (
    <>
    {r > 0 && (
      <div class="set-row">
        <div>
          <b>Already read</b>
          <small>
            {r} book{r > 1 ? 's' : ''} you've read elsewhere, never recommended
          </small>
        </div>
        <button class="pill small" onClick={() => (alreadyRead.set({}), toast('Cleared'))}>
          Clear
        </button>
      </div>
    )}
    {n > 0 && (
    <div class="set-row">
      <div>
        <b>Not interested</b>
        <small>
          {n} book{n > 1 ? 's' : ''} hidden from recommendations (and fewer like them)
        </small>
      </div>
      <button class="pill small" onClick={() => (notInterested.set({}), toast('Recommendations reset'))}>
        Show again
      </button>
    </div>
    )}
    </>
  );
}

/** Backup: save everything as a file; restore by picking the file (or pasting an older text backup). */
function BackupRow() {
  const [keys, setKeys] = useState(true);
  const [paste, setPaste] = useState(null); // text box for backups copied as text (older versions)
  const restore = (text) => {
    try {
      importBackup(text);
      toast('Backup restored — reloading');
    } catch (err) {
      toast(err.message);
    }
  };
  const fileName = `audiohub-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const save = async () => {
    const text = exportBackup({ keys });
    if (files) {
      try {
        const r = await saveTextFile({ name: fileName, text, mime: 'application/json' });
        return toast(`Backup saved${r?.name ? ` as ${r.name}` : ''}`);
      } catch (e) {
        if (e?.message === 'cancelled') return;
        toast(e.message);
      }
    }
    // Browser: a download.
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = fileName;
    a.click();
  };
  const open = async () => {
    if (!files) return document.getElementById('backup-file')?.click();
    try {
      const r = await Files.openFile();
      restore(r.text);
    } catch (e) {
      if (e?.message !== 'cancelled') toast(e.message);
    }
  };
  return (
    <>
      <div class="set-row">
        <div>
          <b>Backup</b>
          <small>Library, progress, podcasts, ratings, stats, settings{keys ? (STORE ? ', logins & keys (cloud service, AI…)' : ', logins & API keys (TorBox, Real-Debrid, AI…)') : ''}</small>
        </div>
        <div class="chips">
          <button class="pill small" onClick={save}>
            Export
          </button>
          <button class="pill small" onClick={open}>
            Import
          </button>
          <input
            id="backup-file"
            type="file"
            accept="application/json,.json,.txt,text/plain"
            hidden
            onChange={async (e) => {
              const f = e.currentTarget.files?.[0];
              if (f) restore(await f.text());
            }}
          />
        </div>
      </div>
      <label class="set-row">
        <div>
          <b>Include logins & API keys</b>
          <small>Keep the backup file private when this is on</small>
        </div>
        <input type="checkbox" class="switch" checked={keys} onChange={(e) => setKeys(e.currentTarget.checked)} />
      </label>
      <div class="set-row">
        <small class="muted">Restoring replaces this phone’s library, progress and settings with the backup’s.</small>
        <button class="link-btn" onClick={() => setPaste(paste === null ? '' : null)}>
          Paste a backup instead
        </button>
      </div>
      {paste !== null && (
        <div class="set-form">
          <textarea rows={4} placeholder="Paste a backup that was copied as text" value={paste} onInput={(e) => setPaste(e.currentTarget.value)} />
          <button class="btn primary" disabled={!paste.trim()} onClick={() => restore(paste)}>
            Restore
          </button>
        </div>
      )}
    </>
  );
}
