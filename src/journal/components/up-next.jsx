// The Up next list: on Home (when there's something in it) and in the player (More → Up next).
import { Icon } from '../../components/icons.jsx';
import { Cover } from './common.jsx';
import { useStore } from '../../lib/store.js';
import { useRef, useState } from 'preact/hooks';
import { upNext, removeUpNext, moveUpNext, moveUpNextTo, playUpNext, startPlan } from '../lib/upnext.js';
import { dropIndex } from '../../lib/reorder.js';
import { fmtTime } from '../../lib/format.js';

export function UpNextList({ onPlay }) {
  const list = useStore(upNext);
  // Dragging a book by its handle: { id, from, startY, dy, row } (row = one row's height + gap).
  const [drag, setDrag] = useState(null);
  const box = useRef(null);
  if (!list.length)
    return <p class="muted small pad-s">Nothing lined up. Press and hold a book → Add to Up next (or Play next), or press and hold a bookmark to queue that passage — it plays when the current book ends.</p>;
  const to = drag ? dropIndex(drag.from, drag.dy, drag.row, list.length) : -1;
  const start = (e, x, i) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const li = box.current?.children[i];
    setDrag({ id: x.id, from: i, startY: e.clientY, dy: 0, row: (li?.offsetHeight || 60) + 6 });
  };
  const move = (e) => drag && setDrag({ ...drag, dy: e.clientY - drag.startY });
  const end = () => {
    if (!drag) return;
    if (to !== drag.from) moveUpNextTo(drag.id, to);
    setDrag(null);
  };
  // While dragging: the dragged row follows the finger, the rows it passes make room.
  const shift = (i) => {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    if (drag.from < i && i <= to) return -drag.row;
    if (to <= i && i < drag.from) return drag.row;
    return 0;
  };
  return (
    <ol class={'upnext-list' + (drag ? ' dragging' : '')} ref={box}>
      {list.map((x, i) => (
        <li key={x.id} class={drag?.id === x.id ? 'lifted' : ''} style={drag ? { transform: `translateY(${shift(i)}px)` } : undefined}>
          <button
            class="icon-btn upnext-grip"
            aria-label="Drag to move"
            onPointerDown={(e) => start(e, x, i)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={() => setDrag(null)}
          >
            <Icon name="grip" size={16} />
          </button>
          <button class="upnext-main" onClick={() => (playUpNext(x), onPlay?.())}>
            <Cover book={x.book} />
            <span>
              <b>{x.book.title}</b>
              <small>{x.at != null ? `“${x.label || 'Saved passage'}” · ${fmtTime(x.at)}` : x.book.author || ''}</small>
            </span>
          </button>
          {i > 0 && (
            <button class="icon-btn" aria-label="Move up" onClick={() => moveUpNext(x.id, -1)}>
              <Icon name="up" size={16} />
            </button>
          )}
          <button class="icon-btn" aria-label="Remove from Up next" onClick={() => removeUpNext(x.id)}>
            <Icon name="close" size={16} />
          </button>
        </li>
      ))}
    </ol>
  );
}

/** Home: the queue, when it has something. */
export function UpNextRow() {
  const list = useStore(upNext);
  if (!list.length) return null;
  return (
    <section class="row upnext-row">
      <header class="row-head">
        <div>
          <h2>
            <Icon name="list" size={18} /> Up next <span class="row-count">{list.length}</span>
          </h2>
          <p>Plays when the current book ends</p>
        </div>
        <button class="link-btn see-all" onClick={() => playUpNext()}>
          Play now ›
        </button>
      </header>
      <div class="pad">
        <UpNextList />
      </div>
    </section>
  );
}

/** Home: "Listen for 10 / 30 / 60 minutes" — a plan from your books and saved passages. */
export function PlanRow() {
  return (
    <section class="row plan-row">
      <header class="row-head">
        <div>
          <h2>
            <Icon name="moon" size={18} /> Listen for…
          </h2>
          <p>A plan from your books and saved passages; it stops on time</p>
        </div>
      </header>
      <div class="pad plan-chips">
        {[
          [10, 'Saved passages'],
          [30, 'Your current book'],
          [60, 'Current + next book'],
        ].map(([m, sub]) => (
          <button class="plan-chip" onClick={() => startPlan(m)}>
            <b>{m} min</b>
            <small>{sub}</small>
          </button>
        ))}
      </div>
    </section>
  );
}
