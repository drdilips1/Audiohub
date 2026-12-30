// Combine / split books whose files are on the phone (book ⋯ menu): "Combine with other
// books…" (tick them; joined in the order ticked) and "Split into books…" (tap between two
// files where the next book starts). Undo is in the same menu.
import { useMemo, useState } from 'preact/hooks';
import { nav, useBackClose } from '../lib/nav.js';
import { fmtDuration } from '../../lib/format.js';
import { toast } from './common.jsx';
import { phoneTracks, remakeable, combine, split } from '../lib/madebooks.js';
import { cutTracks, pieceTitles } from '../../lib/madebooks-core.js';

function Sheet({ onClose, children }) {
  useBackClose(true, onClose);
  return (
    <div class="sheet-backdrop" onClick={onClose}>
      <div class="sheet remake-sheet" onClick={(e) => e.stopPropagation()}>
        <div class="sheet-handle" />
        {children}
      </div>
    </div>
  );
}

const len = (t) => (t.duration > 0 ? fmtDuration(t.duration) : '');

export function SplitSheet({ book, onClose }) {
  const tracks = useMemo(() => phoneTracks(book) || [], [book.uid]);
  const [cuts, setCuts] = useState([]);
  const titles = useMemo(() => pieceTitles(book.title, cutTracks(tracks, cuts)), [cuts]);
  const toggle = (i) => setCuts((c) => (c.includes(i) ? c.filter((x) => x !== i) : [...c, i].sort((a, b) => a - b)));
  const go = () => {
    try {
      const made = split(book, cuts);
      toast(`Split into ${made.length} books — undo in the book's ⋯ menu`);
      onClose();
      nav.replace('book', { book: made[0] });
    } catch (e) {
      toast(e.message);
    }
  };
  return (
    <Sheet onClose={onClose}>
      <h3>Split into books</h3>
      <p class="muted small">Tap between two files where the next book starts.</p>
      <div class="rm-list">
        {tracks.map((t, i) => (
          <>
            {i > 0 && (
              <button class={'rm-gap' + (cuts.includes(i) ? ' on' : '')} onClick={() => toggle(i)} aria-label={`New book starts at ${t.title}`}>
                {cuts.includes(i) ? <span>New book · “{titles[cuts.indexOf(i) + 1]}”</span> : <span class="rm-plus">＋</span>}
              </button>
            )}
            <div class="rm-file">
              <span>{t.title}</span>
              <i>{len(t)}</i>
            </div>
          </>
        ))}
      </div>
      <div class="rm-btns">
        <button class="btn primary" disabled={!cuts.length} onClick={go}>
          {cuts.length ? `Split into ${cuts.length + 1} books` : 'Split'}
        </button>
        <button class="btn secondary" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Sheet>
  );
}

export function CombineSheet({ book, onClose }) {
  const others = useMemo(() => remakeable(book.uid), [book.uid]);
  const [picked, setPicked] = useState([]);
  const [q, setQ] = useState('');
  const list = q.trim() ? others.filter((b) => `${b.title} ${b.author || ''}`.toLowerCase().includes(q.trim().toLowerCase())) : others;
  const toggle = (uid) => setPicked((p) => (p.includes(uid) ? p.filter((x) => x !== uid) : [...p, uid]));
  const nth = (n) => ['1st', '2nd', '3rd'][n] || `${n + 1}th`;
  const go = () => {
    try {
      const made = combine([book, ...picked.map((u) => others.find((b) => b.uid === u))]);
      toast(`Made one book: ${made.title} — undo in its ⋯ menu`);
      onClose();
      nav.replace('book', { book: made });
    } catch (e) {
      toast(e.message);
    }
  };
  return (
    <Sheet onClose={onClose}>
      <h3>Combine with…</h3>
      <p class="muted small">“{book.title}” comes first; the books you tick follow in the order you tick them.</p>
      {others.length > 8 && <input class="input" type="search" placeholder="Find a book" value={q} onInput={(e) => setQ(e.currentTarget.value)} />}
      <div class="rm-list">
        {!others.length && <p class="muted small">No other books with their files on this phone (phone folders, files you added, finished downloads).</p>}
        {list.map((b) => {
          const n = picked.indexOf(b.uid);
          return (
            <button class="rm-file rm-pick" onClick={() => toggle(b.uid)}>
              <span class={'rm-chk' + (n >= 0 ? ' on' : '')}>{n >= 0 ? '✓' : ''}</span>
              <span>
                {b.title}
                {b.author ? <small> · {b.author}</small> : null}
              </span>
              <i>{n >= 0 ? nth(n + 1) : ''}</i>
            </button>
          );
        })}
      </div>
      <div class="rm-btns">
        <button class="btn primary" disabled={!picked.length} onClick={go}>
          Make one book
        </button>
        <button class="btn secondary" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Sheet>
  );
}
