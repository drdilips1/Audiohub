// Library → Folders: your own folders, built on your # tags (`bookTags`, synced and backed up), so a
// book can be in several. A new folder with no books yet is kept here until a book goes in.
import { useState } from 'preact/hooks';
import { Icon } from '../../components/icons.jsx';
import { BookCover, toast } from './common.jsx';
import { bookTags, persisted, useStore } from '../../lib/store.js';
import { allTags } from '../../components/book-tags.jsx';
import { smartFolders, smartMatch, smartRule } from '../../lib/smartfolders.js';

export { smartFolders, smartMatch, smartRule };

export const emptyFolders = persisted('libFolders', []); // names of folders with no books yet

const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 30);

/** Every folder name: the most used first, then new empty ones. */
export function folderNames(tags = bookTags.get(), empty = emptyFolders.get()) {
  const used = allTags(tags);
  return [...used, ...empty.filter((n) => !used.some((u) => u.toLowerCase() === n.toLowerCase()))];
}

export function newFolder() {
  const name = clean(window.prompt('New folder name', ''));
  if (!name) return null;
  if (folderNames().some((n) => n.toLowerCase() === name.toLowerCase())) return toast(`You already have “${name}”`), null;
  emptyFolders.set((l) => [...l, name]);
  return name;
}

export function renameFolder(from) {
  const to = clean(window.prompt('Rename folder', from));
  if (!to || to === from) return null;
  bookTags.set((all) => Object.fromEntries(Object.entries(all).map(([uid, list]) => [uid, [...new Set(list.map((t) => (t === from ? to : t)))]])));
  emptyFolders.set((l) => l.map((n) => (n === from ? to : n)));
  return to;
}

/** The folder goes; its books stay in your library. */
export function deleteFolder(name) {
  if (!window.confirm(`Delete the folder “${name}”? The books stay in your library.`)) return false;
  bookTags.set((all) => {
    const next = {};
    for (const [uid, list] of Object.entries(all)) {
      const keep = list.filter((t) => t !== name);
      if (keep.length) next[uid] = keep;
    }
    return next;
  });
  emptyFolders.set((l) => l.filter((n) => n !== name));
  return true;
}

/** Book menu → Add to folder: pick one of your folders by name, or type a new one. */
export function addToFolder(book) {
  const have = bookTags.get()[book.uid] || [];
  const others = folderNames().filter((t) => !have.includes(t)).slice(0, 10);
  const name = clean(window.prompt(`Add “${book.title}” to a folder${others.length ? `\nYour folders: ${others.join(', ')}` : ''}`, others[0] || ''));
  if (!name) return;
  const known = folderNames().find((n) => n.toLowerCase() === name.toLowerCase()) || name;
  if (!have.includes(known)) bookTags.set((all) => ({ ...all, [book.uid]: [...have, known] }));
  emptyFolders.set((l) => l.filter((n) => n !== known));
  toast(`Added to ${known}`);
}

// ---- Smart folders (Ink & Echo): folders that fill themselves from rules you set -------------

function SmartEditor({ start, onDone }) {
  const [r, setR] = useState(start || { name: '', kind: '', status: '', len: '', text: '', tag: '' });
  const set = (k) => (v) => setR({ ...r, [k]: v });
  const chips = (k, list) => (
    <div class="chips">
      {list.map(([v, label]) => (
        <button type="button" class={'pill small' + ((r[k] || '') === v ? ' active' : '')} onClick={() => set(k)(v)}>
          {label}
        </button>
      ))}
    </div>
  );
  const save = (e) => {
    e.preventDefault();
    const name = clean(r.name) || 'Smart folder';
    smartFolders.set((l) => (r.id ? l.map((f) => (f.id === r.id ? { ...r, name } : f)) : [...l, { ...r, name, id: Date.now().toString(36) }]));
    onDone();
  };
  return (
    <form class="lf-smart-edit pad" onSubmit={save}>
      <b>{r.id ? 'Edit smart folder' : 'New smart folder'}</b>
      <input value={r.name} onInput={(e) => set('name')(e.currentTarget.value)} placeholder="Name, e.g. Short unfinished sci-fi" maxLength={30} />
      <small>Type</small>
      {chips('kind', [['', 'Any'], ['audio', 'Audiobooks'], ['text', 'Ebooks']])}
      <small>Status</small>
      {chips('status', [['', 'Any'], ['new', 'Not started'], ['going', 'In progress'], ['done', 'Finished']])}
      <small>Length (audiobooks)</small>
      {chips('len', [['', 'Any'], ['short', 'Under 5 h'], ['mid', '5–15 h'], ['long', 'Over 15 h']])}
      <small>Words in the title, author, narrator or series</small>
      <input value={r.text} onInput={(e) => set('text')(e.currentTarget.value)} placeholder="e.g. Sanderson" />
      {folderNames().length > 0 && (
        <>
          <small>Only books in the folder</small>
          {chips('tag', [['', 'Any'], ...folderNames().slice(0, 12).map((n) => [n, n])])}
        </>
      )}
      <div class="lf-smart-actions">
        <button type="button" class="link-btn" onClick={onDone}>
          Cancel
        </button>
        <button class="btn primary">Save</button>
      </div>
    </form>
  );
}

function Tile({ name, books, prog, onOpen }) {
  const going = books.filter((b) => prog?.[b.uid] && !prog[b.uid].finished).length;
  return (
    <button class="lf-tile" onClick={() => onOpen(name)}>
      <span class="lf-covers">
        {[0, 1, 2, 3].map((i) => (books[i] ? <BookCover book={books[i]} /> : <i />))}
      </span>
      <b>{name}</b>
      <small>
        {books.length} {books.length === 1 ? 'book' : 'books'}
        {going ? ` · ${going} in progress` : ''}
      </small>
    </button>
  );
}

/** The folders as tiles (first four covers, count, in progress) and + New folder. */
export function FolderGrid({ books, prog, onOpen }) {
  const tags = useStore(bookTags);
  const empty = useStore(emptyFolders);
  const smart = useStore(smartFolders);
  const [editing, setEditing] = useState(null); // {} new, or a smart folder
  const names = folderNames(tags, empty);
  const inside = (n) => books.filter((b) => (tags[b.uid] || []).includes(n));
  if (editing) return <SmartEditor start={editing.id ? editing : null} onDone={() => setEditing(null)} />;
  return (
    <>
      <div class="lf-grid pad">
        {smart.map((f) => (
          <Tile name={'✦ ' + f.name} books={books.filter((b) => smartMatch(f, b, prog, tags))} prog={prog} onOpen={() => onOpen('smart:' + f.id)} />
        ))}
        {names.map((n) => (
          <Tile name={n} books={inside(n)} prog={prog} onOpen={onOpen} />
        ))}
        <button class="lf-tile lf-new" onClick={() => newFolder()}>
          <Icon name="plus" size={26} />
          <b>New folder</b>
        </button>
        <button class="lf-tile lf-new" onClick={() => setEditing({})}>
          <Icon name="sparkle" size={26} />
          <b>New smart folder</b>
          <small>Fills itself from rules</small>
        </button>
      </div>
      {!names.length && <p class="muted pad small">Put books in folders you name: press and hold a cover (or a book’s ⋯ menu) → Add to folder. A book can be in several.</p>}
    </>
  );
}

/** Inside a smart folder: its name and rules, Edit / Delete. */
export function SmartHead({ id, count, onGone }) {
  const f = useStore(smartFolders).find((x) => x.id === id);
  const [editing, setEditing] = useState(false);
  if (!f) return null;
  if (editing) return <SmartEditor start={f} onDone={() => setEditing(false)} />;
  return (
    <div class="lf-head pad">
      <div>
        <h3>✦ {f.name}</h3>
        <small>
          {count} {count === 1 ? 'book' : 'books'} · fills itself
        </small>
      </div>
      <button class="pill small" onClick={() => setEditing(true)}>
        Edit
      </button>
      <button
        class="pill small danger"
        onClick={() => {
          if (!window.confirm(`Delete the smart folder “${f.name}”? The books stay in your library.`)) return;
          smartFolders.set((l) => l.filter((x) => x.id !== id));
          onGone();
        }}
      >
        Delete
      </button>
    </div>
  );
}

/** Inside a folder: its name with Rename / Delete above the usual grid. */
export function FolderHead({ name, count, onRenamed, onGone }) {
  return (
    <div class="lf-head pad">
      <div>
        <h3>{name}</h3>
        <small>
          {count} {count === 1 ? 'book' : 'books'}
        </small>
      </div>
      <button class="pill small" onClick={() => { const to = renameFolder(name); if (to) onRenamed(to); }}>
        Rename
      </button>
      <button class="pill small danger" onClick={() => deleteFolder(name) && onGone()}>
        Delete
      </button>
    </div>
  );
}
