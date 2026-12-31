import { WatchroomEntry } from '../components/film-lazy.jsx';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Grid, Empty, BookCover, toast, BookCard, openDirect } from '../components/common.jsx';
import { Icon } from '../../components/icons.jsx';
import { library, progress, useStore, forgetBook, persisted, clearPodcastHistory, bookTags } from '../../lib/store.js';
import { allTags } from '../../components/book-tags.jsx';
import { FolderGrid, FolderHead, SmartHead, smartRule, smartMatch } from '../components/lib-folders.jsx';
import { categoriesFor } from '../../lib/categories.js';
import { localSrc } from '../sources/index.js';
import { fmtDuration } from '../../lib/format.js';
import { hoursListened } from '../../lib/stats.js';
import { metaNow, metaFixes, needsCover, autoCovers, typedCovers } from '../lib/meta.js';
import { longPress } from '../components/book-actions.jsx';
import { seriesOf } from '../lib/series.js';
import { oneEach } from '../lib/works.js';
import { downloads, removeDownload } from '../lib/downloads.js';
import { madeBooks, hiddenSet } from '../lib/madebooks.js';
import { forgetEbook, savedEbooks } from '../lib/epub.js';
import { nav } from '../lib/nav.js';
import { podcasts } from '../sources/podcasts.js';
import { ShowGrid } from './Podcasts.jsx';
import { EbookSearchBox, EbookSearchResults } from '../components/ebook-search.jsx';
import { readLater, readElsewhere, removeReadLater } from '../lib/readlists.js';
import { myRatings, alreadyRead } from '../lib/taste.js';
import { LibraryHome, LibMenu } from '../components/library-home.jsx';
import { foundShelves } from '../lib/findbooks.js';
import { isComicBook, shelfStatus } from '../../lib/comics.js';
import { comicStatus } from '../../lib/comicstatus.js';
import { memories, removeMemory } from '../../lib/memories.js';
import { FinishedBooks } from '../components/finished-books.jsx';

const TABS = [
  ['progress', 'Continue'],
  ['later', 'Read later'],
  ['audio', 'Audiobooks'],
  ['text', 'Ebooks'],
  ['folders', 'Folders'],
  ['comics', 'Comics'],
  ['podcasts', 'Podcasts'],
  ['finished', 'Finished'],
];
// Inside Comics: where you are with each one (from your progress, Read later, ♡ and On hold).
const COMIC_WHERE = [
  ['all', 'All'],
  ['reading', 'Reading'],
  ['plan', 'Plan to read'],
  ['hold', 'On hold'],
  ['completed', 'Completed'],
  ['fav', '♡ Favourites'],
  ['phone', 'On this phone'],
];
// Inside Audiobooks / Ebooks: where the books are.
const WHERE = [
  ['all', 'All'],
  ['phone', 'On this phone'],
  ['downloaded', 'Downloaded'],
  ['saved', 'Saved'],
  // Smart shelves
  ['notstarted', 'Not started'],
  ['short', 'Short listens'],
  ['recent', 'Recently added'],
];

// How the books are laid out.
const VIEWS = [
  ['list', 'list', 'list'],
  ['grid', 'grid', 'grid'],
  ['covers', 'covers', 'covers only'],
  ['shelves', 'shelves', 'shelves'],
];

/** The books in the chosen layout: a list, a grid with titles, or small covers only. */
function Books({ items, mode, prog }) {
  if (mode === 'list') return <ListView items={items} prog={prog} />;
  if (mode === 'covers') return <CoverGrid items={items} />;
  return <Grid items={items} direct />;
}

/** Small covers only, four or five to a row: more books on the screen at once. */
/** Ebooks and comics from the same lists: { text, comics }, each with every sub-list. */
function splitComics(sub, kept) {
  const text = {};
  const comics = {};
  for (const [k, list] of Object.entries(sub)) {
    text[k] = list.filter((b) => !isComicBook(b, kept));
    comics[k] = list.filter((b) => isComicBook(b, kept));
  }
  return { text, comics };
}

/** The Comics shelf's statuses: Reading, Plan to read (Read later), On hold, Completed, ♡ Favourites. */
function withStatuses({ text, comics }, { prog, later, rated, cstatus, ok }) {
  const planned = Object.values(later || {}).map((x) => x?.book).filter((b) => ok(b) && isComicBook(b));
  const all = [...comics.all, ...planned.filter((b) => !comics.all.some((x) => x.uid === b.uid))];
  const st = (b) => shelfStatus({ mark: prog?.[b.uid], later: !!later?.[b.uid], status: cstatus?.[b.uid] });
  const by = (s) => all.filter((b) => st(b) === s);
  return { text, comics: { ...comics, reading: by('reading'), plan: by('plan'), hold: by('hold'), completed: by('completed'), fav: all.filter((b) => rated?.[b.uid]?.verdict === 'love') } };
}

/** Pages and panels you saved while reading (newest first): tap to open the comic there. */
function ComicMemories() {
  const all = Object.values(useStore(memories) || {}).sort((a, b) => b.at - a.at);
  if (!all.length) return null;
  return (
    <section class="pad">
      <h3 class="section-label">Panel memories</h3>
      <div class="comic-memories">
        {all.map((m) => (
          <button
            key={m.id}
            class="comic-memory"
            onClick={() => nav.push('reader', { book: m.book, startChapter: m.chapter || '', startPage: m.page })}
            {...longPress(() => confirm('Remove this panel memory?') && removeMemory(m.id))}
          >
            <img src={m.pic} alt="" loading="lazy" />
            <small>{m.note || [m.book?.title, m.chapterTitle ? String(m.chapterTitle).split(' · ').pop() : `page ${m.page + 1}`].filter(Boolean).join(' · ')}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

function CoverGrid({ items }) {
  const [count, setCount] = useState(80);
  return (
    <>
      <div class="cover-grid">
        {items.slice(0, count).map((b) => (
          <button class="cover-tile" aria-label={titleOf(b)} {...longPress(() => b)} onClick={() => (String(b.uid).startsWith('lbl') ? nav.push('book', { book: b }) : openDirect(b))}>
            <BookCover book={b} />
          </button>
        ))}
      </div>
      {items.length > count && (
        <button class="btn ghost-wide" onClick={() => setCount(count + 120)}>
          Show more ({items.length - count})
        </button>
      )}
    </>
  );
}

/** Lists saved from Find books (a photo, a screenshot or pasted text), newest first. */
function FoundShelves({ shelves }) {
  const day = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  // The list being edited: each book can be taken off it on its own.
  const [editing, setEditing] = useState('');
  const dropBook = (sh, uid) => foundShelves.set((all) => all.map((x) => (x.id === sh.id ? { ...x, books: x.books.filter((b) => b.uid !== uid) } : x)).filter((x) => x.books.length));
  return (
    <div class="found-shelves">
      {shelves.map((sh) => (
        <section class="found-shelf" key={sh.id}>
          <div class="found-shelf-head pad">
            <div>
              <h3>{sh.name}</h3>
              <span>
                {sh.books.length} {sh.books.length === 1 ? 'book' : 'books'} · {day(sh.at)}
              </span>
            </div>
            <button class="pill small" onClick={() => setEditing(editing === sh.id ? '' : sh.id)}>
              {editing === sh.id ? 'Done' : 'Edit'}
            </button>
            <button
              class="icon-btn"
              aria-label={`Delete the list ${sh.name}`}
              title="Delete this list"
              onClick={() => {
                if (!window.confirm(`Delete the list “${sh.name}”? (Only this list — the books stay wherever else they are.)`)) return;
                foundShelves.set((all) => all.filter((x) => x.id !== sh.id));
                toast('List deleted');
              }}
            >
              <Icon name="trash" size={17} />
            </button>
          </div>
          {editing === sh.id ? (
            <ul class="found-edit pad">
              {sh.books.map((b) => (
                <li key={b.uid}>
                  <span>
                    <b>{b.title}</b>
                    {b.author ? <small> · {b.author}</small> : null}
                  </span>
                  <button class="icon-btn" aria-label={`Take ${b.title} off this list`} onClick={() => dropBook(sh, b.uid)}>
                    <Icon name="close" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <CoverGrid items={sh.books} />
          )}
        </section>
      ))}
    </div>
  );
}

/** Shelves: a sideways row per author (or per series), most books first. */
function Shelves({ items, by }) {
  const groups = new Map();
  for (const b of items) {
    const name = by === 'series' ? seriesOf(b)?.name || 'Not in a series' : authorOf(b) || 'Unknown author';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(b);
  }
  const list = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const [count, setCount] = useState(20);
  return (
    <>
      {list.slice(0, count).map(([name, books]) => (
        <section class="row lib-shelf">
          <header class="row-head">
            <h3>
              {name} <small>{books.length}</small>
            </h3>
          </header>
          <div class="row-scroll">
            {books.slice(0, 40).map((b) => (
              <BookCard key={b.uid} book={b} direct />
            ))}
          </div>
        </section>
      ))}
      {list.length > count && (
        <button class="btn ghost-wide" onClick={() => setCount(count + 20)}>
          More shelves ({list.length - count})
        </button>
      )}
    </>
  );
}

const SORTS = [
  ['recent', 'Recent'],
  ['title', 'Title'],
  ['author', 'Author'],
  ['length', 'Length'],
  ['series', 'Series'],
  ['category', 'Category'],
];
const surname = (name) => String(name).split(',')[0].trim().split(/\s+/).pop() || '';
export const libView = persisted('libraryView', { list: false, sort: 'recent', tab: 'progress', where: 'all', open: false });
// The app opens on Library's front page (the shelves), not inside the last shelf you looked at.
libView.set((v) => ({ ...v, open: false }));
const lengthOf = (b) => b.duration || metaNow(b)?.runtime || b.size || 0;
// Phone and cloud books often get their author from the online lookup.
const authorOf = (b) => metaNow(b)?.author || b.author || '';
// "- A Court of Mist and Fury" (a file name with the author cut off): no leading dash.
const bare = (t) => String(t || '').replace(/^[\s\-–—_.,:;]+/, '');
const titleOf = (b) => bare((b.source === 'loc' && metaNow(b)?.title) || b.title || '');
const SORTERS = {
  title: (a, b) => titleOf(a).localeCompare(titleOf(b), undefined, { numeric: true }),
  // By surname; books with no known author go last.
  author: (a, b) => {
    const x = surname(authorOf(a));
    const y = surname(authorOf(b));
    if (!x !== !y) return x ? -1 : 1;
    return x.localeCompare(y) || SORTERS.title(a, b);
  },
  length: (a, b) => lengthOf(b) - lengthOf(a),
};

export function Library() {
  const view = useStore(libView);
  const local = useStore(localSrc.localCfg);
  const lib = useStore(library);
  const prog = useStore(progress);
  const dls = useStore(downloads);
  // Books you combined / split: the new ones show, the ones they came from don't.
  const made = useStore(madeBooks);
  const pods = useStore(podcasts);
  const kept = useStore(savedEbooks);
  const later = useStore(readLater);
  const rated = useStore(myRatings);
  const cstatus = useStore(comicStatus);
  const readList = useStore(alreadyRead);
  const shelves = useStore(foundShelves) || [];
  const tab = TABS.some(([k]) => k === view.tab) || (view.tab === 'found' && shelves.length) ? view.tab : 'progress';
  const where = view.where || 'all';
  const mode = view.mode || (view.list ? 'list' : 'grid');
  const setTab = (t) => libView.set((v) => ({ ...v, tab: t, where: 'all' }));
  const detail = !!view.open;
  const openTab = (t, w = 'all') => (libView.set((v) => ({ ...v, tab: t, where: w, open: true })), window.scrollTo(0, 0));
  const closeTab = () => (libView.set((v) => ({ ...v, open: false })), setEditing(false), window.scrollTo(0, 0));
  const setWhere = (w) => libView.set((v) => ({ ...v, where: w }));
  const [editing, setEditing] = useState(false);
  const [ebookQ, setEbookQ] = useState('');
  const findingEbook = tab === 'text' && ebookQ.trim().length > 1;
  const [editShown, setEditShown] = useState(60);
  // Search everything in your library (any tab): saved, started, finished, phone, downloads, ebooks.
  const [finding, setFinding] = useState(false);
  const [libQ, setLibQ] = useState('');
  const last = useRef([]);
  // Every group of books, once per change.
  const groups = useMemo(() => {
    // Defensive: skip anything malformed rather than failing the whole screen.
    const gone = hiddenSet(made);
    const ok = (b) => b && typeof b === 'object' && typeof b.uid === 'string' && !gone.has(b.uid);
    const saved = Object.values(lib || {}).filter((b) => ok(b) && !/^lbl?:/.test(b.uid) && b.source !== 'pod').sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    const started = Object.values(prog || {}).filter((p) => p && ok(p.book)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const phone = [...Object.values(made.books || {}).filter((b) => b.how !== 'rss').sort((a, b) => b.addedAt - a.addedAt), ...(local.books || [])].filter(ok);
    const downloaded = Object.values(dls || {})
      .filter((d) => d && ok(d.book) && d.status !== 'cancelled')
      .map((d) => d.book);
    const kindOf = (b) => (b.kind === 'text' ? 'text' : 'audio');
    const unique = (list) => {
      const seen = new Set();
      return list.filter((b) => !seen.has(b.uid) && seen.add(b.uid));
    };
    const byKind = (k) => {
      const pick = (list) => list.filter((b) => kindOf(b) === k && b.source !== 'pod');
      const sub = {
        saved: pick(saved),
        phone: pick(phone),
        // Ebooks: the ones kept on the phone after opening them in the app.
        downloaded: k === 'audio' ? pick(downloaded) : Object.values(kept || {}).map((x) => x.book).filter(ok),
      };
      // Every copy of a book (phone, download, server, cloud) shows once.
      sub.all = oneEach(unique([...pick(started.map((p) => p.book)), ...sub.saved, ...sub.downloaded, ...sub.phone]));
      // Most recent first: whichever is latest — played / read, added to the library, or kept
      // on the phone (an ebook attached to its audiobook counts as new too).
      const when = (b) => Math.max(prog?.[b.uid]?.updatedAt || 0, lib?.[b.uid]?.addedAt || 0, b.addedAt || 0, kept?.[b.uid]?.at || 0, dls?.[b.uid]?.at || 0);
      sub.all.sort((x, y) => when(y) - when(x));
      // Smart shelves: never played; under 5 hours (audiobooks); added in the last 30 days.
      sub.notstarted = sub.all.filter((b) => !prog?.[b.uid]);
      const secs = (b) => Number(b.duration) || Number(metaNow(b)?.runtime) || 0;
      sub.short = k === 'audio' ? sub.all.filter((b) => secs(b) > 0 && secs(b) < 5 * 3600) : [];
      const month = Date.now() - 30 * 864e5;
      sub.recent = sub.all.filter((b) => (b.addedAt || 0) > month || (lib?.[b.uid]?.addedAt || 0) > month).sort((a, b) => (b.addedAt || lib?.[b.uid]?.addedAt || 0) - (a.addedAt || lib?.[a.uid]?.addedAt || 0));
      return sub;
    };
    return {
      // Each book once (owner, 28 Dec: The Gene showed three times, one per copy): the copy used last.
      progress: oneEach(started.filter((p) => !p.finished).map((p) => p.book)),
      // Finished in the app, then read elsewhere (your imported list, "Already read it").
      finished: [...started.filter((p) => p.finished).map((p) => p.book), ...readElsewhere()],
      later: Object.values(later || {}).filter((x) => ok(x?.book)).sort((a, b) => b.at - a.at).map((x) => x.book),
      // Episodes you've started and not finished.
      podcasts: started.filter((p) => !p.finished && p.book.source === 'pod').map((p) => p.book),
      audio: byKind('audio'),
      // Folders: every book you have, once (a folder can hold audiobooks, ebooks and comics).
      get everything() {
        const seen = new Set();
        return [...this.progress, ...this.audio.all, ...this.text.all, ...(this.comics?.all || []), ...this.later, ...this.finished].filter((b) => b?.uid && !seen.has(b.uid) && seen.add(b.uid));
      },
      // Comics have their own shelf: the same lists as Ebooks, split in two.
      ...withStatuses(splitComics(byKind('text'), kept), { prog, later, rated, cstatus, ok }),
    };
  }, [lib, prog, dls, local, kept, later, rated, readList, cstatus, made]);
  const subs = tab === 'audio' || tab === 'text' || tab === 'comics' ? groups[tab] : null;
  // Your tags: one more filter row under Audiobooks / Ebooks ("tag:Psychology").
  const tagMap = useStore(bookTags);
  const tagsHere = subs ? allTags(Object.fromEntries(subs.all.filter((b) => tagMap[b.uid]).map((b) => [b.uid, tagMap[b.uid]]))) : [];
  const tagged = (t) => subs.all.filter((b) => (tagMap[b.uid] || []).includes(t));
  // Categories from the books' details ("cat:Science & Biology"), most books first.
  const catsHere = useMemo(() => {
    if (!subs) return [];
    const n = new Map();
    for (const b of subs.all) for (const c of catsOf(b)) n.set(c, (n.get(c) || 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [subs]);
  const inCat = (c) => subs.all.filter((b) => catsOf(b).includes(c));
  const folder = tab === 'folders' && where.startsWith('tag:') ? where.slice(4) : null;
  const smartId = tab === 'folders' && where.startsWith('smart:') ? where.slice(6) : null;
  const everything = useMemo(() => (tab === 'folders' ? groups.everything : []), [groups, tab]);
  const fresh = subs
    ? where.startsWith('tag:') ? tagged(where.slice(4)) : where.startsWith('cat:') ? inCat(where.slice(4)) : subs[where] || subs.all
    : tab === 'folders' ? (smartId ? everything.filter((b) => smartMatch(smartRule(smartId) || {}, b, prog, tagMap)) : folder ? everything.filter((b) => (tagMap[b.uid] || []).includes(folder)) : [])
    : groups[tab] || [];
  // Phone books are listed once a folder has been scanned.
  useEffect(() => {
    if ((tab === 'audio' || tab === 'text' || tab === 'comics') && localSrc.connected() && !local.scannedAt) localSrc.rescan().catch(() => {});
  }, [tab]);
  const sorted = useMemo(() => (view.sort !== 'recent' && SORTERS[view.sort] ? [...fresh].sort(SORTERS[view.sort]) : fresh), [fresh, view.sort]);
  // Position saves (every few seconds while playing) give new objects for one book at
  // most: keep the same list when nothing else changed, so the grid isn't redone.
  const items = sorted.length === last.current.length && sorted.every((b, i) => b === last.current[i]) ? last.current : (last.current = sorted);

  const found = useMemo(() => {
    const words = libQ.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return null;
    const seen = new Set();
    const all = [...groups.progress, ...groups.audio.all, ...groups.text.all, ...groups.comics.all, ...groups.finished].filter((b) => !seen.has(b.uid) && seen.add(b.uid));
    return oneEach(all).filter((b) => {
      const hay = `${titleOf(b)} ${b.title || ''} ${authorOf(b)} ${b.narrator || ''} ${b.series || ''} ${b.rawName || ''} ${b.ebookName || ''}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [libQ, groups]);

  const stats = useMemo(() => {
    const vals = Object.values(prog || {}).filter((p) => p && typeof p === 'object');
    const seconds = hoursListened(); // the same as Stats' All time
    return { books: vals.length, hours: Math.round(seconds / 360) / 10, done: vals.filter((p) => p.finished).length };
  }, [prog]);

  return (
    <div class="screen library">
      <div class={'library-head' + (detail ? ' in-shelf' : '')}>
        {detail ? (
          <button class="lib-back" onClick={closeTab} aria-label="Back to Library">
            <Icon name="back" size={20} />
            <h1 class="screen-title">{([...TABS, ['found', 'Found']].find(([k]) => k === tab) || [])[1] || 'Library'}</h1>
          </button>
        ) : (
          /* Journal look (owner, 28 Dec — like Discover): no title, the search box at the top. */
          <label class="lib-find-box lib-top-search">
            <Icon name="search" size={19} />
            <input type="search" placeholder="Search your library" value={libQ} onInput={(e) => setLibQ(e.currentTarget.value)} />
            {libQ && (
              <button class="icon-btn" aria-label="Clear" onClick={() => setLibQ('')}>
                <Icon name="close" size={16} />
              </button>
            )}
          </label>
        )}
        <div class="library-head-actions">
          {/* Your own files and folders on the phone: their books, Add folder, Rescan.
              No folder chosen yet: choose one now. */}
          {localSrc.available && (
            <button
              class="icon-btn glass"
              aria-label="Your files and folders on this phone"
              title="Your files and folders on this phone"
              onClick={async () => {
                const show = () => (libView.set((v) => ({ ...v, tab: 'audio', where: 'phone', open: true })), window.scrollTo(0, 0));
                if (localSrc.connected()) return show();
                try {
                  await localSrc.addFolder();
                  show();
                } catch (e) {
                  if (!/no folder chosen|cancelled/i.test(e.message)) toast(e.message);
                }
              }}
            >
              <Icon name="folder" size={19} />
            </button>
          )}
          {detail && (
          <button
            class={'icon-btn glass' + (finding ? ' active' : '')}
            onClick={() => {
              if (finding) setLibQ('');
              setFinding(!finding);
            }}
            aria-label="Search your library"
          >
            <Icon name="search" size={19} />
          </button>
          )}
          <LibMenu editing={editing} setEditing={setEditing} canEdit={detail && tab !== 'podcasts' && tab !== 'found'} />
        </div>
      </div>
      {finding && detail && (
        <div class="pad lib-find">
          <label class="lib-find-box">
            <Icon name="search" size={18} />
            <input type="search" autoFocus placeholder="Title, author, narrator, series…" value={libQ} onInput={(e) => setLibQ(e.currentTarget.value)} />
            {libQ && (
              <button class="icon-btn" aria-label="Clear" onClick={() => setLibQ('')}>
                <Icon name="close" size={16} />
              </button>
            )}
          </label>
        </div>
      )}
      {found ? (
        <>
          <h3 class="section-label pad">
            {found.length ? `In your library · ${found.length}` : `Nothing in your library matches “${libQ.trim()}”`}
          </h3>
          {found.length > 0 && <Books items={found} mode={mode === 'shelves' ? 'grid' : mode} prog={prog} />}
          {!found.length && (
            <button class="btn ghost-wide lib-manage" onClick={() => import('./Discover.jsx').then((m) => m.openSearch(libQ.trim()))}>
              <Icon name="search" size={16} /> Search everywhere for “{libQ.trim()}”
            </button>
          )}
        </>
      ) : (
        <>
      {!detail ? (
        <>
        <WatchroomEntry />
        <LibraryHome groups={groups} shelves={shelves} stats={stats} openTab={openTab} openPhone={localSrc.available ? () => (libView.set((v) => ({ ...v, tab: 'audio', where: 'phone', open: true })), window.scrollTo(0, 0)) : null} />
        </>
      ) : (
        <>
      <div class="segmented scroll lib-tabs">
        {[...TABS.slice(0, 2), ...(shelves.length ? [['found', 'Found']] : []), ...TABS.slice(2)].map(([k, label]) => (
          <button class={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {subs && (
        <div class="lib-where">
          {(tab === 'comics' ? COMIC_WHERE : WHERE).filter(([k]) => k === 'all' || (subs[k]?.length && !(k === 'saved' && subs.saved.length === subs.all.length)) || (k === 'phone' && localSrc.available)).map(([k, label]) => (
            <button class={'pill small' + (where === k ? ' active' : '')} onClick={() => setWhere(k)}>
              {label} <span class="lib-count">{subs[k].length}</span>
            </button>
          ))}
          {tagsHere.map((t) => (
            <button class={'pill small tag-filter' + (where === 'tag:' + t ? ' active' : '')} onClick={() => setWhere(where === 'tag:' + t ? 'all' : 'tag:' + t)}>
              # {t} <span class="lib-count">{tagged(t).length}</span>
            </button>
          ))}
        </div>
      )}
      {subs && catsHere.length > 0 && (
        <div class="lib-where lib-cats" aria-label="Categories">
          {catsHere.map(([c, n]) => (
            <button class={'pill small cat-filter' + (where === 'cat:' + c ? ' active' : '')} onClick={() => setWhere(where === 'cat:' + c ? 'all' : 'cat:' + c)}>
              {c} <span class="lib-count">{n}</span>
            </button>
          ))}
        </div>
      )}
      {tab === 'progress' && <WatchroomEntry />}
      {tab === 'text' && <EbookSearchBox q={ebookQ} setQ={setEbookQ} />}
      {tab === 'comics' && <ComicMemories />}
      {findingEbook ? (
        <EbookSearchResults q={ebookQ} />
      ) : (
        <>
      {subs && where === 'phone' && items.length > 0 && <PhoneManage />}
      {subs && where === 'downloaded' && (
        <button class="btn ghost-wide lib-manage" onClick={() => nav.push('downloads')}>
          <Icon name="download" size={16} /> Manage downloads
        </button>
      )}
      {tab !== 'podcasts' && tab !== 'found' && tab !== 'finished' && items.length > 1 && (
        <div class="lib-tools">
          <label class="lib-pick">
            <span>Sort</span>
            <select value={view.sort} onChange={(e) => libView.set((v) => ({ ...v, sort: e.currentTarget.value }))}>
              {SORTS.map(([k, label]) => (
                <option value={k}>{label}</option>
              ))}
            </select>
          </label>
          <div class="lib-views" role="group" aria-label="Show as">
            {VIEWS.map(([k, icon, label]) => (
              <button class={'icon-btn' + (mode === k ? ' active' : '')} aria-label={`Show as ${label}`} onClick={() => libView.set((v) => ({ ...v, mode: k, list: k === 'list' }))}>
                <Icon name={icon} size={17} />
              </button>
            ))}
          </div>
        </div>
      )}
      {smartId && <SmartHead id={smartId} count={items.length} onGone={() => setWhere('all')} />}
      {folder && <FolderHead name={folder} count={items.length} onRenamed={(to) => setWhere('tag:' + to)} onGone={() => setWhere('all')} />}
      {tab !== 'podcasts' && tab !== 'found' && <MissingCovers items={items} local={local} silent />}
      {subs && where === 'phone' && !items.length ? (
        <PhoneEmpty />
      ) : tab === 'found' ? (
        <FoundShelves shelves={shelves} />
      ) : tab === 'folders' && !folder && !smartId ? (
        <FolderGrid books={everything} prog={prog} onOpen={(n) => setWhere(n.startsWith('smart:') ? n : 'tag:' + n)} />
      ) : tab === 'podcasts' ? (
        <div class="lib-pods">
          {items.length > 0 && (
            <>
              <div class="lib-pod-head">
                <h3 class="section-label pad">Episodes in progress</h3>
                <button
                  class="link-btn"
                  onClick={() => confirm('Clear podcast history? Episodes you haven’t finished lose their place and leave this list and Home.') && (clearPodcastHistory(), toast('Podcast history cleared'))}
                >
                  Clear history
                </button>
              </div>
              <Grid items={items} />
            </>
          )}
          <h3 class="section-label pad">Your shows</h3>
          {pods.subs.length ? (
            <div class="pad">
              <ShowGrid shows={pods.subs} />
            </div>
          ) : (
            <Empty icon="mic" title="No shows yet">
              Follow podcasts from the{' '}
              <a href="#" onClick={(e) => (e.preventDefault(), nav.tab('podcasts'))}>
                Podcasts tab
              </a>
              .
            </Empty>
          )}
        </div>
      ) : tab === 'finished' && items.length && !editing ? (
        <FinishedBooks items={items} />
      ) : items.length && editing && !(subs && where === 'phone') ? (
        <div class="lib-edit">
          {items.slice(0, editShown).map((b) => (
            <div class="lib-edit-row">
              <BookCover book={b} />
              <div>
                <b>{b.title}</b>
                <small>{b.author}</small>
              </div>
              <button class="icon-btn" aria-label={`Remove ${b.title}`} onClick={() => remove(b, subs ? where : tab)}>
                <Icon name="trash" size={18} />
              </button>
            </div>
          ))}
          {items.length > editShown && (
            <button class="btn ghost-wide" onClick={() => setEditShown(editShown + 60)}>
              Show more ({items.length - editShown})
            </button>
          )}
        </div>
      ) : items.length ? (
        mode === 'shelves' ? <Shelves items={items} by={view.sort === 'series' ? 'series' : 'author'} /> : view.sort === 'series' ? <SeriesGroups items={items} mode={mode} prog={prog} /> : view.sort === 'category' ? <CategoryGroups items={items} mode={mode} prog={prog} /> : <Books items={items} mode={mode} prog={prog} />
      ) : (
        folder ? (
          <Empty icon="folder" title="Nothing in this folder yet">
            Press and hold a book’s cover (or its ⋯ menu) → Add to folder → “{folder}”.
          </Empty>
        ) : tab === 'later' ? (
          <Empty icon="bookmark" title="Nothing to read later yet">
            Press and hold any book → Read later. It leaves this list once you start it.
          </Empty>
        ) : tab === 'finished' ? (
          <Empty icon="check" title="No finished books yet">
            Books you finish show here — and the ones you've read elsewhere: Settings → Books you've read → Paste list.
          </Empty>
        ) : (
        <Empty icon="library" title="Your shelf is empty">
          Tap the heart on any book to save it, or{' '}
          <a href="#" onClick={(e) => (e.preventDefault(), nav.tab('discover'))}>
            discover something new
          </a>
          .
        </Empty>
        )
      )}
        </>
      )}
        </>
      )}
        </>
      )}
      <div class="footer-space" />
    </div>
  );
}

/** One row per book: cover, title, author and how far you are. */
function ListView({ items, prog }) {
  const [count, setCount] = useState(80);
  return (
    <div class="lib-list">
      {items.slice(0, count).map((b) => {
        const p = prog?.[b.uid];
        const pct = p && !p.finished ? Math.round((p.percent || 0) * 100) : 0;
        return (
          <button class="lib-row" {...longPress(() => b)} onClick={() => openDirect(b)}>
            <BookCover book={b} />
            <div>
              <b>{bare(b.title)}</b>
              <small>
                {b.author}
                {b.duration ? ` · ${fmtDuration(b.duration)}` : ''}
                {p?.finished ? ' · Finished' : pct ? ` · ${pct}%` : ''}
              </small>
              {pct > 0 && (
                <div class="progress-bar">
                  <div style={{ width: pct + '%' }} />
                </div>
              )}
            </div>
          </button>
        );
      })}
      {items.length > count && (
        <button class="btn ghost-wide" onClick={() => setCount(count + 80)}>
          Show more ({items.length - count})
        </button>
      )}
    </div>
  );
}

/** Run a phone-books action with a busy flag and a short result toast. */
export function usePhoneRun() {
  const [busy, setBusy] = useState('');
  const run = (label, fn) => async () => {
    setBusy(label);
    try {
      const r = await fn();
      if (typeof r === 'number') toast(r ? `${r} book${r > 1 ? 's' : ''} added` : 'Nothing added');
      else if (Array.isArray(r)) toast(`${r.length} book${r.length === 1 ? '' : 's'} found`);
    } catch (e) {
      if (!/no folder chosen|cancelled/i.test(e.message)) toast(e.message);
    } finally {
      setBusy('');
    }
  };
  return [busy, run];
}

/** Choose folder / Add EPUB or PDF files / Rescan. */
export function PhoneButtons({ busy, run }) {
  const cfg = useStore(localSrc.localCfg);
  return (
    <div class="phone-actions">
      <button class="btn primary" disabled={!!busy} onClick={run('add', localSrc.addFolder)}>
        {busy === 'add' ? <span class="spinner" /> : <Icon name="plus" size={16} />} {localSrc.isIos ? 'Add audiobooks (files or folders)' : cfg.folders.length ? 'Add folder' : 'Choose folder'}
      </button>
      <button class="btn secondary" disabled={!!busy} onClick={run('files', localSrc.pickBooks)}>
        {busy === 'files' ? <span class="spinner" /> : <Icon name="book" size={16} />} {localSrc.isIos ? 'Add ebooks and comics (EPUB / PDF / CBZ / CBR)' : 'Add EPUB / PDF / comics'}
      </button>
      {cfg.folders.length > 0 && (
        <button class="btn secondary" disabled={!!busy} onClick={run('scan', localSrc.rescan)}>
          {busy === 'scan' ? <span class="spinner" /> : <Icon name="shuffle" size={16} />} Rescan
        </button>
      )}
    </div>
  );
}

/** "On this phone" with books: the folders it reads (with counts), add / remove / rescan. */
function PhoneManage() {
  const cfg = useStore(localSrc.localCfg);
  const [open, setOpen] = useState(false);
  const [busy, run] = usePhoneRun();
  const count = (list) => {
    const eb = list.filter((b) => b.kind === 'text').length;
    const au = list.length - eb;
    return [au && `${au} audiobook${au > 1 ? 's' : ''}`, eb && `${eb} ebook${eb > 1 ? 's' : ''}`].filter(Boolean).join(' · ') || 'No books yet';
  };
  const added = cfg.imported || [];
  return (
    <div class="phone-manage">
      <button class="btn ghost-wide lib-manage" onClick={() => setOpen(!open)}>
        <Icon name="library" size={16} /> Folders & files
        <small>
          {cfg.folders.length} folder{cfg.folders.length === 1 ? '' : 's'}
          {added.length ? ` · ${added.length} added` : ''}
        </small>
        <Icon name="down" size={16} />
      </button>
      {open && (
        <div class="phone-panel">
          {cfg.folders.map((f) => (
            <div class="set-row">
              <div>
                <b>{decodeURIComponent(f.name)}</b>
                <small>{count(cfg.books.filter((b) => b.folder === f.uri))}</small>
              </div>
              <button class="pill small" onClick={() => confirm(`Stop reading “${decodeURIComponent(f.name)}”? The files stay on the phone.`) && localSrc.removeFolder(f.uri)}>
                Remove
              </button>
            </div>
          ))}
          {added.length > 0 && (
            <div class="set-row">
              <div>
                <b>Added files</b>
                <small>{count(added)} · opened with or shared to AudioYam</small>
              </div>
            </div>
          )}
          <PhoneButtons busy={busy} run={run} />
        </div>
      )}
    </div>
  );
}

/** "On this phone" before a folder is chosen (or when it has no books). */
function PhoneEmpty() {
  const [busy, run] = usePhoneRun();
  if (!localSrc.available)
    return (
      <Empty icon="library" title="Books on your phone">
        Audiobooks and ebooks (EPUB, PDF) already on the phone show here in the Android and iPhone apps.
      </Empty>
    );
  return (
    <Empty icon="library" title={localSrc.connected() ? 'No books found' : 'Books on your phone'}>
      {localSrc.connected()
        ? 'Nothing playable in your chosen folders yet.'
        : localSrc.isIos
          ? 'Put audiobooks and ebooks in the Files app → On My iPhone → AudioYam (a folder per book), or tap Add folder / Add files to copy them in. They play straight from the phone, no internet needed.'
          : 'Choose the folder where your audiobooks and ebooks are (e.g. Audiobooks or Books), or add single EPUB / PDF files. They play and open straight from the phone, no internet needed.'}
      <PhoneButtons busy={busy} run={run} />
    </Empty>
  );
}

/** Remove a book from the library: saved copy, reading/listening history and, for ebooks, the file kept on the phone. */
async function remove(book, tab) {
  if (tab === 'later') {
    removeReadLater(book);
    return toast('Off Read later');
  }
  if (tab === 'downloaded') {
    if (book.kind === 'text') {
      await forgetEbook(book.uid);
      return toast('Removed from this phone');
    }
    await removeDownload(book.uid).catch(() => {});
    return toast('Download removed');
  }
  forgetBook(book.uid);
  if (book.kind === 'text') forgetEbook(book.uid);
  if (book.imported) await localSrc.removeImported(book.uid);
  else if (book.source === 'loc') localSrc.hideBook(book.uid); // its file stays; a rescan leaves it out
  toast(`Removed "${book.title}"`);
}

/** Library sorted by series: each series in reading order, then books in no series. */
/** "3 of 7 finished · 1 in progress". */
function seriesLine(books, prog) {
  const done = books.filter((b) => prog?.[b.uid]?.finished).length;
  const going = books.filter((b) => prog?.[b.uid] && !prog[b.uid].finished).length;
  return [`${books.length} book${books.length > 1 ? 's' : ''}`, done && `${done} finished`, going && `${going} in progress`].filter(Boolean).join(' · ');
}

// A book's categories: from its details' genres (and your server's), cached per details object.
const catCache = new WeakMap();
function catsOf(b) {
  const m = metaNow(b);
  const key = m || b;
  if (!catCache.has(key)) catCache.set(key, categoriesFor([...(m?.genres || []), ...(b.genres || [])]));
  return catCache.get(key);
}

/** Sort → Category: the books under their first category, most books first; the rest last. */
function CategoryGroups({ items, mode = 'grid', prog }) {
  const groups = new Map();
  const loose = [];
  for (const b of items) {
    const c = catsOf(b)[0];
    if (!c) loose.push(b);
    else (groups.get(c) || groups.set(c, []).get(c)).push(b);
  }
  const list = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  return (
    <>
      {list.map(([name, books]) => (
        <section class="lib-series">
          <h3 class="section-label pad">
            {name} <small>{seriesLine(books, prog)}</small>
          </h3>
          <Books items={books} mode={mode} prog={prog} />
        </section>
      ))}
      {loose.length > 0 && (
        <section class="lib-series">
          <h3 class="section-label pad">{list.length ? 'No category yet' : 'No categories found yet'}</h3>
          <Books items={loose} mode={mode} prog={prog} />
        </section>
      )}
    </>
  );
}

function SeriesGroups({ items, mode = 'grid', prog }) {
  const groups = new Map();
  const loose = [];
  for (const b of items) {
    const s = seriesOf(b);
    if (!s?.name) {
      loose.push(b);
      continue;
    }
    const k = s.name.toLowerCase();
    if (!groups.has(k)) groups.set(k, { name: s.name, books: [] });
    groups.get(k).books.push({ b, n: s.n });
  }
  const list = [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      {list.map((g) => (
        <section class="lib-series">
          <h3 class="section-label pad">
            {g.name} <small>{seriesLine(g.books.map((x) => x.b), prog)}</small>
          </h3>
          <Books items={g.books.sort((x, y) => (x.n ?? 1e9) - (y.n ?? 1e9)).map((x) => x.b)} mode={mode} prog={prog} />
        </section>
      ))}
      {loose.length > 0 && (
        <section class="lib-series">
          <h3 class="section-label pad">{list.length ? 'Not in a series' : 'No series found yet'}</h3>
          <Books items={loose} mode={mode} prog={prog} />
        </section>
      )}
    </>
  );
}

/**
 * "Find 37 missing covers": looks them all up (Audible, Apple, Goodreads, Google Books, Open
 * Library), then shows every guess in one grid to look over — untick a wrong one, tap a book
 * to choose another of the covers found for it — and saves the ticked ones.
 */
// Missing covers: found and saved automatically (Apple audiobooks → Apple Books → Audible →
// Google Books, the first that is clearly the book) — on its own when the Library opens, or
// with the button. No choosing.
let coversRunning = false;
function MissingCovers({ items, local, silent = false }) {
  useStore(metaFixes);
  useStore(typedCovers);
  const [run, setRun] = useState(null); // { done, total, found }
  const phoneCover = (b) => (b.source === 'loc' && (local.books || []).find((x) => x.uid === b.uid)?.cover) || '';
  const missing = items.filter((b) => needsCover(b, phoneCover(b)));
  const go = async (quiet = false) => {
    if (run || coversRunning || !missing.length) return;
    coversRunning = true;
    setRun({ done: 0, total: missing.length, found: 0 });
    const r = await autoCovers(
      missing,
      (b, cover) => b.source === 'loc' && localSrc.setCover?.(b.uid, cover),
      (done, total, found) => setRun({ done, total, found })
    ).catch(() => ({ found: 0, total: missing.length }));
    coversRunning = false;
    setRun(null);
    if (!quiet || r.found) toast(r.found ? `Added ${r.found} cover${r.found === 1 ? '' : 's'}${r.total > r.found ? ` · ${r.total - r.found} not found` : ''}` : 'No covers found for these — try “Find cover & details” on a book');
  };
  // On its own whenever there are books without covers (more appear as you scroll and their
  // covers turn out not to load); books with nothing found wait a day, so it doesn't repeat.
  useEffect(() => {
    if (missing.length && !coversRunning) {
      const t = setTimeout(() => go(true), 2500);
      return () => clearTimeout(t);
    }
  }, [missing.length]);
  if ((!missing.length && !run) || (silent && !run)) return null;
  return (
    <button class="btn ghost-wide lib-manage" disabled={!!run} onClick={() => go(false)}>
      {run ? (
        <>
          <span class="spinner small" /> Adding covers {run.done}/{run.total} · {run.found} found
        </>
      ) : (
        <>
          <Icon name="covers" size={16} /> Add {missing.length} missing cover{missing.length === 1 ? '' : 's'}
        </>
      )}
    </button>
  );
}



