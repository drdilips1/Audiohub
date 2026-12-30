// Library's front page: the book you're on, then a row per shelf (in progress, read later,
// found, audiobooks, ebooks, podcasts, finished) — "See all" opens that shelf with its filters.
import { useState } from 'preact/hooks';
import { BookCard, Empty } from './common.jsx';
import { Icon } from '../../components/icons.jsx';
import { nav } from '../lib/nav.js';
import { useStore, progress, bookTags } from '../../lib/store.js';
import { folderNames, emptyFolders, smartFolders, smartMatch } from './lib-folders.jsx';
import { aiOff } from '../lib/ai.js';
import { fmtDuration, hiResCover } from '../../lib/format.js';
import * as player from '../lib/player.js';
import { getDetails } from '../sources/index.js';
import { YourBooks } from './your-books.jsx';
import { Frame } from './journal-gallery.jsx';
import { useLocalCover } from '../sources/local.js';

const shown = (b) => String(b?.title || '').replace(/^[\s\-–—_.,:;]+/, '');

function Shelf({ title, count, items, onAll }) {
  if (!items.length) return null;
  return (
    <section class="lh-row">
      <header class="lh-head">
        <h3>
          {title} {count > 0 && <small>{count}</small>}
        </h3>
        <button class="lh-all" onClick={onAll}>
          See all →
        </button>
      </header>
      <div class="row-scroll">
        {items.slice(0, 15).map((b) => (
          <BookCard key={b.uid} book={b} direct />
        ))}
      </div>
    </section>
  );
}

function ContinueCard({ book }) {
  const p = useStore(progress)[book.uid];
  const text = book.kind === 'text';
  const left = p?.total && !text ? `${fmtDuration(Math.max(0, p.total - p.global))} left` : p?.percent ? `${Math.round(p.percent * 100)}% read` : '';
  const pct = Math.round((p?.percent || 0) * 100);
  const local = useLocalCover(book);
  const go = (e) => {
    e.stopPropagation();
    if (text) return nav.push('reader', { book });
    nav.openOverlay('player');
    player.openAndPlay(book, getDetails);
  };
  return (
    // The journal's wide picture (owner, 28 Dec): the cover whole, carried past its edges; the story under it.
    <div class="lh-continue jl-cont" role="button" onClick={() => nav.push(text ? 'reader' : 'book', { book })}>
      <div class="jl-art">
        <Frame src={local || hiResCover(book.cover)} shape={16 / 9} />
        <button class="jl-play" aria-label={text ? `Read ${shown(book)}` : `Play ${shown(book)}`} onClick={go}>
          <Icon name={text ? 'book' : 'play'} size={22} class={text ? '' : 'tri'} />
        </button>
      </div>
      <span class="jg-caps">{[text ? 'Continue reading' : 'Continue', left].filter(Boolean).join(' · ')}</span>
      <span class="jg-title">{shown(book)}</span>
      <span class="jg-blurb">{book.author}</span>
      <div class="lh-bar">
        <i style={{ width: pct + '%' }} />
      </div>
    </div>
  );
}

/** Your folders as chips; tap one to open it. */
/** Each folder as its own row of covers, like the other shelves (empty folders: Library → Folders). */
function FolderRows({ everything, onOpen }) {
  const tags = useStore(bookTags);
  const prog = useStore(progress);
  const smart = useStore(smartFolders);
  const names = folderNames(tags, useStore(emptyFolders));
  if (!names.length && !smart.length) return null;
  const books = everything();
  return [
    ...smart.map((f) => {
      const items = books.filter((b) => smartMatch(f, b, prog, tags));
      return <Shelf key={'smart:' + f.id} title={'✦ ' + f.name} count={items.length} items={items} onAll={() => onOpen('smart:' + f.id)} />;
    }),
    ...names.map((n) => {
      const items = books.filter((b) => (tags[b.uid] || []).includes(n));
      return <Shelf key={n} title={n} count={items.length} items={items} onAll={() => onOpen('tag:' + n)} />;
    }),
  ];
}

export function LibraryHome({ groups, shelves = [], stats, openTab, openPhone }) {
  const inProgress = groups.progress.filter((b) => b.source !== 'pod');
  const [top, ...rest] = inProgress;
  const seen = new Set();
  const found = shelves.flatMap((s) => s.books).filter((b) => b?.uid && !seen.has(b.uid) && seen.add(b.uid));
  const empty = !inProgress.length && !groups.audio.all.length && !groups.text.all.length && !groups.comics?.all.length && !groups.later.length && !groups.finished.length;
  return (
    <div class="lib-home">
      <button class="lh-stats" onClick={() => nav.push('stats')}>
        {stats.books} started · {stats.hours} h listened · {stats.done} finished ›
      </button>
      {/* Where your books are, counted — each tile opens that place's books. */}
      <YourBooks
        heading={false}
        more={[
          ...(openPhone ? [{ k: 'files', icon: 'headphones', name: 'Phone files', open: openPhone }] : []),
          { k: 'folders', icon: 'folder', name: 'Folders', open: () => openTab('folders') },
          ...(!groups.podcasts.length ? [{ k: 'pods', icon: 'mic', name: 'Podcasts', open: () => openTab('podcasts') }] : []),
        ]}
      />
      {top && <ContinueCard book={top} />}
      <Shelf title="In progress" count={inProgress.length} items={rest} onAll={() => openTab('progress')} />
      <Shelf title="Read later" count={groups.later.length} items={groups.later} onAll={() => openTab('later')} />
      <Shelf title="Found" count={found.length} items={found} onAll={() => openTab('found')} />
      <Shelf title="Audiobooks" count={groups.audio.all.length} items={groups.audio.all} onAll={() => openTab('audio')} />
      <Shelf title="Ebooks" count={groups.text.all.length} items={groups.text.all} onAll={() => openTab('text')} />
      <FolderRows everything={() => groups.everything} onOpen={(w) => openTab('folders', w)} />
      <Shelf title="Comics" count={groups.comics?.all.length || 0} items={groups.comics?.all || []} onAll={() => openTab('comics')} />
      <Shelf title="Podcast episodes" count={groups.podcasts.length} items={groups.podcasts} onAll={() => openTab('podcasts')} />
      <Shelf title="Finished" count={groups.finished.length} items={groups.finished} onAll={() => openTab('finished')} />
      {empty && (
        <Empty icon="library" title="Your shelf is empty">
          Tap the heart on any book to save it, or{' '}
          <a href="#" onClick={(e) => (e.preventDefault(), nav.tab('discover'))}>
            discover something new
          </a>
          .
        </Empty>
      )}
    </div>
  );
}

/** ⋯: the less-used tools (notes, tidy up, stats, edit, ask, find books). */
export function LibMenu({ editing, setEditing, canEdit }) {
  const [open, setOpen] = useState(false);
  const off = useStore(aiOff);
  const go = (fn) => () => (setOpen(false), fn());
  return (
    <div class="lib-menu">
      <button class={'icon-btn glass' + (open ? ' active' : '')} aria-label="More" onClick={() => setOpen(!open)}>
        <Icon name="dots" size={20} />
      </button>
      {open && (
        <>
          <div class="lib-menu-back" onClick={() => setOpen(false)} />
          <div class="lib-menu-list" role="menu">
            <button onClick={go(() => nav.push('notes'))}>
              <Icon name="bookmark" size={17} /> Notes and bookmarks
            </button>
            <button onClick={go(() => nav.push('timemachine'))}>
              <Icon name="search" size={17} /> Time Machine — search all you've heard
            </button>
            <button onClick={go(() => nav.push('stats'))}>
              <Icon name="chart" size={17} /> Listening stats
            </button>
            <button onClick={go(() => nav.push('find'))}>
              <Icon name="camera" size={17} /> Find books in a photo or page
            </button>
            {!off && (
              <button onClick={go(() => nav.push('ask', {}))}>
                <Icon name="ai" size={17} /> Ask AI about your books
              </button>
            )}
            {canEdit && (
              <button onClick={go(() => setEditing(!editing))}>
                <Icon name="trash" size={17} /> {editing ? 'Done removing' : 'Remove books…'}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
