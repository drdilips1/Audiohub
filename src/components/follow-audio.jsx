// The ebook open while its audiobook plays: light up the paragraph being heard and keep it
// on screen (like Kindle's Whispersync). Found by the words the phone recognises, so it
// works with any edition of the ebook; reading on your own pauses the scrolling a while.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import * as player from '../lib/player.js';
import { sameWork } from '../lib/works.js';
import { blockText } from '../lib/tts.js';
import { toast } from './common.jsx';
import { useStore, progress, library } from '../lib/store.js';
import { paragraphFraction } from '../lib/readlisten.js';

/** This ebook's audiobook: the one playing, else the copy you listened to last, else one you saved. */
function audioCopy(book, ps) {
  const isAudio = (b) => b && b.kind !== 'text' && b.uid !== book.uid && sameWork(b, book);
  if (isAudio(ps.book)) return { book: ps.book, playing: true };
  const p = Object.values(progress.get()).filter((x) => isAudio(x?.book)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
  if (p) return { book: p.book, total: p.total || 0 };
  const l = Object.values(library.get()).find(isAudio);
  return l ? { book: l, total: l.duration || 0 } : null;
}

export function FollowAudio({ book, blocks, scroller, ready, reveal, paged, here }) {
  const [ps, setPs] = useState(player.getState());
  useEffect(() => player.subscribe(setPs), []);
  const [on, setOn] = useState(false);
  const [status, setStatus] = useState('');
  const index = useRef(null);
  const near = useRef(null);
  const lit = useRef(null);
  const touched = useRef(0);
  const playing = ps.book && ps.book.kind !== 'text' && ps.book.uid !== book.uid && sameWork(ps.book, book);

  // You scrolling yourself: leave the page alone for a few seconds.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const mark = () => (touched.current = Date.now());
    el.addEventListener('touchstart', mark, { passive: true });
    el.addEventListener('wheel', mark, { passive: true });
    return () => (el.removeEventListener('touchstart', mark), el.removeEventListener('wheel', mark));
  }, [ready]);

  useEffect(() => {
    if (!on || !playing || !ready) return;
    let alive = true;
    let tr = null;
    let bt = null;
    let quiet = 0;
    (async () => {
      [tr, bt] = await Promise.all([import('../lib/transcript.js'), import('../lib/booktext.js')]);
      if (!alive) return;
      if (!tr.transcriptAvailable) return setStatus('Needs speech recognition (Android app, Settings → Text)');
      tr.followInReader(true);
      setStatus('Listening for where you are…');
    })();
    const tick = setInterval(() => {
      if (!tr || !bt || !alive) return;
      const list = blocks();
      if (!list.length) return;
      if (!index.current || index.current.n !== list.length) index.current = { n: list.length, w: bt.wordIndex(list.map((el) => blockText(el))) };
      const heard = tr.heardNow();
      if (!heard) {
        if (++quiet > 12 && player.getState().playing) setStatus('Waiting for speech… (the phone is still recognising it)');
        return;
      }
      const w = index.current.w;
      const r = bt.locate(w, heard, near.current);
      if (!r) return;
      quiet = 0;
      near.current = r.to;
      const el = list[bt.paraOf(w, r.to - 1)];
      if (!el) return;
      setStatus('');
      if (lit.current !== el) {
        lit.current?.classList.remove('listen-now');
        el.classList.add('listen-now');
        lit.current = el;
      }
      // Keep it in view (unless you've been scrolling yourself just now).
      const box = scroller.current?.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      // Pages: off the page on screen → its page. Scroll: near the edges → into the middle.
      const off = paged ? b.left < box.left - 4 || b.left > box.right : b.top < box.top + 60 || b.bottom > box.bottom - 120;
      if (box && Date.now() - touched.current > 6000 && off) (reveal ? reveal(el) : el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    }, 1200);
    return () => {
      alive = false;
      clearInterval(tick);
      tr?.followInReader(false);
      lit.current?.classList.remove('listen-now');
      lit.current = null;
    };
  }, [on, playing, ready]);

  // Read → listen: the audiobook from the paragraph on screen (about the same point — the share
  // of the text before it), then Follow the audio puts the text exactly where the narrator is.
  useStore(progress);
  const copy = audioCopy(book, ps);
  const listenHere = async () => {
    const list = blocks();
    const i = Math.max(0, here ? here() : 0);
    const frac = paragraphFraction(list.map((el) => blockText(el).length), i);
    if (copy.playing) {
      const total = player.totalDuration();
      if (total > 0) player.seekGlobal(frac * total);
      if (!ps.playing) player.toggle();
      setOn(true);
      return toast('The audiobook is at this paragraph — it follows along now');
    }
    try {
      const { getDetails } = await import('../sources/index.js');
      const d = await getDetails(copy.book);
      const total = d.duration || copy.total || 0;
      await player.playBook(d, { globalStart: frac * total, percent: frac, exact: true });
      setOn(true);
      toast('Playing from this paragraph — it follows along now');
    } catch (e) {
      toast(e.message || "Couldn't start the audiobook");
    }
  };
  if (!copy) return null;
  if (!playing)
    return (
      <div class="follow-audio">
        <button class="pill small" onClick={listenHere}>
          <Icon name="headphones" size={14} /> Listen from here
        </button>
      </div>
    );
  return (
    <div class={'follow-audio' + (on ? ' on' : '')}>
      <button class="pill small" onClick={() => setOn(!on)}>
        <Icon name="headphones" size={14} /> {on ? 'Following the audio' : 'Follow the audio'}
      </button>
      <button class="pill small" onClick={listenHere} aria-label="Move the audiobook to this paragraph">
        Audio to here
      </button>
      {on && status && <small>{status}</small>}
    </div>
  );
}
