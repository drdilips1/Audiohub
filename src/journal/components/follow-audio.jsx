// The ebook open while its audiobook plays: light up the paragraph being heard and keep it
// on screen (like Kindle's Whispersync). Found by the words the phone recognises, so it
// works with any edition of the ebook; reading on your own pauses the scrolling a while.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../../components/icons.jsx';
import * as player from '../lib/player.js';
import { sameWork } from '../lib/works.js';
import { blockText } from '../../lib/tts.js';
import { toast } from './common.jsx';
import { useStore, progress, library } from '../../lib/store.js';
import { paragraphFraction, paragraphAt, sentenceAround, chapterAnchors, timeForPara, paraForTime, steadyPlace } from '../../lib/readlisten.js';
import { nav } from '../lib/nav.js';
import { Cover } from './common.jsx';
import { fmtTime } from '../../lib/format.js';
import { haptic } from '../../lib/haptics.js';

const WAITING = 'Waiting for speech… (the phone is still recognising it)';

/** This ebook's audiobook: the one playing, else the copy you listened to last, else one you saved. */
function audioCopy(book, ps) {
  const isAudio = (b) => b && b.kind !== 'text' && b.uid !== book.uid && sameWork(b, book);
  if (isAudio(ps.book)) return { book: ps.book, playing: true };
  const p = Object.values(progress.get()).filter((x) => isAudio(x?.book)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
  if (p) return { book: p.book, total: p.total || 0 };
  const l = Object.values(library.get()).find(isAudio);
  return l ? { book: l, total: l.duration || 0 } : null;
}

/** The audiobook's chapters matched to the ebook's chapter titles (short paragraphs), kept per page. */
let anchorMemo = { key: '', list: [] };
function anchorsFor(list) {
  const chs = player.chapters();
  const key = `${list.length}|${chs.length}|${chs[0]?.title || ''}|${chs[chs.length - 1]?.start || 0}`;
  if (anchorMemo.key === key) return anchorMemo.list;
  const heads = [];
  list.forEach((el, i) => {
    const t = blockText(el);
    if (t.length < 100) heads.push({ para: i, text: t });
  });
  anchorMemo = { key, list: chapterAnchors(heads, chs) };
  return anchorMemo.list;
}
/** Read → listen: the audio time for paragraph i (inside its chapter when chapters match). */
function audioTimeFor(list, i, share = 0) {
  const lengths = list.map((el) => blockText(el).length);
  const total = player.totalDuration();
  const at = (k) => {
    if (k >= list.length) return total;
    const t = timeForPara(lengths, anchorsFor(list), k, total);
    return t != null ? t : paragraphFraction(lengths, k) * total;
  };
  const t = at(i);
  // Part-way into the paragraph (a selected sentence): that share of the way to the next one.
  return share > 0 ? t + Math.min(1, share) * Math.max(0, at(i + 1) - t) : t;
}

export function FollowAudio({ book, blocks, scroller, ready, reveal, paged, startOn = false, onCopy }) {
  const [ps, setPs] = useState(player.getState());
  useEffect(() => player.subscribe(setPs), []);
  const [on, setOn] = useState(false);
  const [status, setStatus] = useState('');
  const [need, setNeed] = useState(false); // no speech model on this phone yet
  const index = useRef(null);
  const near = useRef(null);
  // "Audio to here": the paragraph asked for. The first jump is an estimate (the share of the text
  // before it), so it often started lines or pages early (30 Nov); once the narrator is found in
  // the text, the audio is nudged to that paragraph — a few tries within a minute.
  const aim = useRef(null); // { para, until, tries, wait }
  const lit = useRef(null);
  const touched = useRef(0);
  // Getting speech recognition ready, step by step: { step: 1 model | 2 audio | 3 first words, at }.
  const [prep, setPrep] = useState(null);
  const [, tickSec] = useState(0);
  useEffect(() => {
    if (!prep) return;
    const t = setInterval(() => tickSec((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [!!prep]);
  // The ebook linked to the audiobook that's playing (Get both, Read along, Change in Text) is
  // its text, whatever either title says.
  const [links, setLinks] = useState({});
  useEffect(() => {
    let off = null;
    import('../lib/booktext.js').then((m) => {
      setLinks(m.ebookLinks.get());
      off = m.ebookLinks.subscribe(setLinks);
    });
    return () => off?.();
  }, []);
  const linkedHere = !!(ps.book && ps.book.kind !== 'text' && links[ps.book.uid]?.uid === book.uid);
  const playing = ps.book && ps.book.kind !== 'text' && ps.book.uid !== book.uid && (sameWork(ps.book, book) || linkedHere);

  // Opened with "Read along" from the player: straight to about where the narrator is (the same
  // share of the text), then Follow the audio puts it exactly there.
  const started = useRef(false);
  useEffect(() => {
    if (!startOn || !ready || !playing || started.current) return;
    started.current = true;
    const list = blocks();
    const total = player.totalDuration();
    if (list.length && total > 0) {
      const lengths = list.map((el) => blockText(el).length);
      const i = paraForTime(lengths, anchorsFor(list), player.globalTime(), total) ?? paragraphAt(lengths, player.globalTime() / total);
      const el = list[i];
      if (el) setTimeout(() => (reveal ? reveal(el) : el.scrollIntoView({ block: 'center' })), 50);
    }
    setOn(true);
  }, [startOn, ready, playing]);

  // You jumped somewhere yourself (Contents, a note, search): stop following until you tap it again.
  useEffect(() => {
    const off = () =>
      setOn((was) => {
        if (was) toast('Stopped following the audio — tap Follow the audio to go back');
        return false;
      });
    window.addEventListener('iw-reader-jump', off);
    return () => window.removeEventListener('iw-reader-jump', off);
  }, []);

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
    let unsub = null;
    // Since the narrator was first heard, or last found in the text: a long stretch of words
    // that never turn up in this ebook means it's another book (or a summary of it).
    let lastFound = 0;
    let heardMiss = 0;
    let found = false; // the narrator found in the text since recognition (re)started
    // Steadier light: the place shown, a jump waiting to be confirmed, and the audio time / clock
    // when it was taken (a seek resets it).
    let shown = null;
    let cand = null;
    let mark = { g: player.globalTime(), at: Date.now() };
    const step = (n) => setPrep((p) => (p && p.step === n ? p : { step: n, at: p?.at || Date.now() }));
    (async () => {
      [tr, bt] = await Promise.all([import('../lib/transcript.js'), import('../lib/booktext.js')]);
      if (!alive) return;
      if (!tr.transcriptAvailable) return setStatus('Needs speech recognition (Android app, Settings → Text)');
      tr.followInReader(true);
      setStatus('Listening for where you are…');
      // Say what the recogniser is doing — above all when there's no speech model on this
      // phone yet (each app downloads its own): without one it would wait for ever.
      unsub = tr.subscribeTranscript((t) => {
        if (!alive) return;
        setNeed(t.status === 'no-model');
        if (t.status === 'loading') {
          found = false;
          step(t.phase === 'audio' ? 2 : 1);
          setStatus('');
        } else if (t.status === 'running' && !found) step(3);
        else if (t.status !== 'running') setPrep(null);
        if (t.status === 'no-model') setStatus('');
        else if (t.status === 'error') setStatus(t.error || 'Speech recognition stopped');
      });
    })();
    const tick = setInterval(() => {
      if (!tr || !bt || !alive) return;
      const list = blocks();
      if (!list.length) return;
      if (!index.current || index.current.n !== list.length) index.current = { n: list.length, w: bt.wordIndex(list.map((el) => blockText(el))) };
      // Paused: the clock doesn't count as playing (else resuming would look like a seek).
      if (!player.getState().playing) mark = { g: player.globalTime(), at: Date.now() };
      const heard = tr.heardNow();
      // "Waiting for speech" only after ~12 s with nothing heard at all (it used to count every
      // quiet moment since the light last moved, so it came up after each sentence on iPhone).
      if (!heard) {
        if (++quiet > 14 && player.getState().playing) setStatus(WAITING);
        return;
      }
      quiet = 0;
      setStatus((s) => (s === WAITING ? '' : s));
      const w = index.current.w;
      // The audio moved by more than playing would (a seek, a chapter jump): start afresh, near
      // where that time falls in the text (inside its chapter when chapters match).
      const g = player.globalTime();
      const played = ((Date.now() - mark.at) / 1000) * (player.getState().speed || 1);
      if (Math.abs(g - mark.g - played) > 8) {
        shown = null;
        cand = null;
        const total = player.totalDuration();
        const at = paraForTime(list.map((el) => blockText(el).length), anchorsFor(list), g, total);
        if (at != null && !aim.current) near.current = w.starts[at] ?? near.current;
      }
      const r = bt.locate(w, heard, near.current);
      if (!lastFound) lastFound = Date.now();
      if (!r) {
        // Heard speech again and again for 45 s, none of it in the text: another book, a summary,
        // another edition — or another language (an Italian ebook for an English audiobook never
        // got this notice: it counted the words of one line, often under 15).
        heardMiss++;
        if (Date.now() - lastFound > 45000 && heardMiss >= 12) setPrep(null), setStatus("The narrator's words aren't in this ebook — it may be another book, a summary, another edition or another language. Change it in the Text view.");
        return;
      }
      heardMiss = 0;
      lastFound = Date.now();
      {
        const secs = (g - mark.g) / (player.getState().speed || 1);
        const st = steadyPlace(shown, r.to, Number.isFinite(secs) ? secs : 1.2, cand);
        mark = { g, at: Date.now() };
        cand = st.cand;
        if (shown != null && st.pos === shown && st.cand != null) return; // a stray match: wait for a second
        shown = st.pos;
        r.to = st.pos;
      }
      if (!found) (found = true), setPrep(null);
      near.current = r.to;
      const a = aim.current;
      if (a && Date.now() > a.until) aim.current = null;
      else if (a && Date.now() > a.wait) {
        // Words between where the narrator is and the paragraph asked for; ~2.5 words a second.
        const gap = (w.starts[a.para] ?? r.to) - r.to;
        if (Math.abs(gap) <= 15 || a.tries >= 3) aim.current = null;
        else {
          a.tries++;
          a.wait = Date.now() + 7000; // let the recogniser hear the new place first
          player.seekGlobal(Math.max(0, player.globalTime() + gap / 2.5));
          return;
        }
      }
      const el = list[bt.paraOf(w, r.to - 1)];
      if (!el) return;
      setStatus('');
      if (lit.current !== el) {
        lit.current?.classList.remove('listen-now');
        lit.current?.parentElement?.classList.remove('following-audio');
        el.classList.add('listen-now');
        el.parentElement?.classList.add('following-audio'); // the rest of the page dims a little
        lit.current = el;
      }
      // The sentence being heard, marked inside the paragraph (CSS highlight: the page's own
      // markup is left alone). Where it can't be (old WebView), the whole paragraph as before.
      lightSentence(el, r.to - 1 - (w.starts[bt.paraOf(w, r.to - 1)] ?? 0));
      // Keep it in view (unless you've been scrolling yourself just now).
      const box = scroller.current?.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      // Pages: off the page on screen → its page. Scroll: near the edges → into the middle.
      const off = paged ? b.left < box.left - 4 || b.left > box.right : b.top < box.top + 60 || b.bottom > box.bottom - 120;
      if (box && Date.now() - touched.current > 6000 && off) (reveal ? reveal(el) : el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    }, 800); // (was 1.2 s: with the light now moving within a sentence, a shorter step looks smoother)
    return () => {
      alive = false;
      unsub?.();
      clearInterval(tick);
      tr?.followInReader(false);
      lit.current?.parentElement?.classList.remove('following-audio');
      lit.current?.classList.remove('listen-now');
      lit.current?.classList.remove('listen-soft');
      lit.current = null;
      lightSentence(null);
      setPrep(null);
    };
  }, [on, playing, ready]);

  // Read → listen: the audiobook from the paragraph on screen (about the same point — the share
  // of the text before it), then Follow the audio puts the text exactly where the narrator is.
  useStore(progress);
  const copy = audioCopy(book, ps) || (linkedHere ? { book: ps.book, playing: true } : null);
  const listenHere = async (para, share = 0) => {
    const list = blocks();
    const i = Math.max(0, Math.min(list.length - 1, para || 0));
    const frac = paragraphFraction(list.map((el) => blockText(el).length), i);
    setOn(false); // started again below, from the new place
    aim.current = { para: i, until: Date.now() + 60000, tries: 0, wait: Date.now() + 5000 };
    near.current = index.current?.w?.starts?.[i] ?? null;
    // No audiobook of this book known yet (owner, 31 Dec: "where is start audiobook from that line"):
    // look for one — your own copies first, then one ready in TorBox / Real-Debrid — and play it from here.
    if (!copy) return findAndPlay(list, i, share);
    if (copy.playing) {
      const total = player.totalDuration();
      if (total > 0) player.seekGlobal(audioTimeFor(list, i, share));
      if (!ps.playing) player.toggle();
      setOn(true);
      return toast('The audiobook is at this paragraph — it follows along now');
    }
    try {
      const { getDetails } = await import('../sources/index.js');
      const d = await getDetails(copy.book);
      const total = d.duration || copy.total || 0;
      await player.playBook(d, { globalStart: frac * total, percent: frac, exact: true });
      // Now its chapters are known: inside the right chapter when they match the ebook's.
      const t = audioTimeFor(list, i, share);
      if (Math.abs(t - player.globalTime()) > 20) player.seekGlobal(t);
      setOn(true);
      toast('Playing from this paragraph — it follows along now');
    } catch (e) {
      toast(e.message || "Couldn't start the audiobook");
    }
  };
  // Your copies of it (Audiobookshelf, TorBox, Real-Debrid): the first audiobook found plays, then
  // jumps to the paragraph the same way as for a copy already known.
  const findAndPlay = async (list, i, share) => {
    toast('Looking for the audiobook in your copies…', 4000);
    try {
      const src = await import('../sources/index.js');
      const isAudio = (b) => b && b.kind !== 'text' && !/\.(epub|pdf|mobi|azw3?|cbz|cbr)$/i.test(b.rawName || '');
      let f = await src.findOwnedQuick(book);
      let hit = [...f.server, ...f.cloud].find(isAudio);
      if (!hit) (f = await src.findOwned(book)), (hit = [...f.server, ...f.cloud].find(isAudio));
      if (!hit) return toast('No audiobook of this book in your library, TorBox or Real-Debrid');
      const d = await src.getDetails(hit);
      const frac = paragraphFraction(list.map((el) => blockText(el).length), i);
      const total = d.duration || 0;
      await player.playBook(d, { globalStart: frac * total, percent: frac, exact: true });
      if (player.getState().error) return toast(player.getState().error);
      const t = audioTimeFor(list, i, share);
      if (Math.abs(t - player.globalTime()) > 20) player.seekGlobal(t);
      setOn(true);
      toast(`Playing your ${hit.source === 'abs' ? 'library' : 'cloud'} copy from here — it follows along now`);
    } catch (e) {
      toast(e.message || "Couldn't start the audiobook");
    }
  };
  // Tap a paragraph → "Audiobook from here" (the reader's paragraph menu) sends its number here.
  const go = useRef(listenHere);
  go.current = listenHere;
  useEffect(() => {
    // A number (a paragraph), or { para, share } from a selection: part-way into that paragraph.
    const on = (e) => (e.detail && typeof e.detail === 'object' ? go.current(e.detail.para, e.detail.share) : go.current(e.detail));
    window.addEventListener('iw-listen-here', on);
    return () => window.removeEventListener('iw-listen-here', on);
  }, []);
  useEffect(() => onCopy?.(!!copy), [!!copy]);
  // One switch, only while the audiobook plays: the paragraph being heard lit and kept in view.
  // (Starting it from a paragraph is in the paragraph menu — tap a paragraph; user, 1 Dec.)
  if (!copy || !playing) return null;
  return (
    <div class={'follow-audio' + (on ? ' on' : '')}>
      <button class={'pill small' + (on ? ' active' : '')} aria-pressed={on} onClick={() => setOn(!on)}>
        <Icon name={on ? 'check' : 'headphones'} size={14} /> Follow the audio
      </button>
      {on && prep && <SpeechPrep prep={prep} />}
      {on && status && !prep && <small>{status}</small>}
      {on && need && <SpeechModel compact />}
    </div>
  );
}

const STEPS = ['Loading the speech model', 'Opening the book’s audio', 'Listening for the first words'];

/** "Getting speech recognition ready…": a three-part bar, the step it's on and the seconds so far. */
function SpeechPrep({ prep }) {
  const secs = Math.max(0, Math.round((Date.now() - prep.at) / 1000));
  return (
    <div class="speech-prep" role="status">
      <b>Getting speech recognition ready…</b>
      <div class="sp-steps" aria-hidden="true">
        {STEPS.map((_, i) => (
          <i class={i + 1 < prep.step ? 'done' : i + 1 === prep.step ? 'go' : ''} />
        ))}
      </div>
      <div class="sp-sub">
        <span>
          Step {prep.step} of 3 · {STEPS[prep.step - 1]}
        </span>
        <span>{secs} s</span>
      </div>
    </div>
  );
}

const canHighlight = typeof CSS !== 'undefined' && !!CSS.highlights && typeof Highlight !== 'undefined';
/** Mark the sentence holding word `k` of paragraph `el` (null: clear). */
function lightSentence(el, k) {
  if (!canHighlight) return;
  if (!el) return CSS.highlights.delete('listen-sentence');
  const nodes = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest('sup') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  let full = '';
  for (let n = walk.nextNode(); n; n = walk.nextNode()) nodes.push([n, full.length]), (full += n.nodeValue);
  const span = sentenceAround(full, k);
  if (!span) {
    el.classList.remove('listen-soft');
    return CSS.highlights.delete('listen-sentence');
  }
  const at = (pos) => {
    let i = nodes.length - 1;
    while (i > 0 && nodes[i][1] > pos) i--;
    return [nodes[i][0], Math.min(pos - nodes[i][1], nodes[i][0].nodeValue.length)];
  };
  const range = document.createRange();
  range.setStart(...at(span[0]));
  range.setEnd(...at(span[1]));
  CSS.highlights.set('listen-sentence', new Highlight(range));
  el.classList.add('listen-soft');
}

/**
 * The speech model read-along listens with: downloaded once per app (≈100 MB, Wi-Fi
 * recommended), works offline after. `compact`: one line with a button (in the reader).
 */
export function SpeechModel({ compact = false }) {
  const [tr, setTr] = useState(null);
  const [have, setHave] = useState(null);
  const [busy, setBusy] = useState(null); // { id, pct, phase }
  useEffect(() => {
    import('../lib/transcript.js').then(async (m) => {
      setTr(m);
      setHave(m.transcriptAvailable ? (await m.installedModels()).map((x) => x.id) : []);
    });
  }, []);
  if (!tr) return null;
  if (!tr.transcriptAvailable) return compact ? null : <p class="h-note">Read-along listens with the phone's speech recognition — in the Android app.</p>;
  const get = async (m) => {
    setBusy({ id: m.id, pct: 0 });
    try {
      await tr.downloadModel(m, (e) => setBusy({ id: m.id, pct: e.total ? Math.round((e.received / e.total) * 100) : 0, phase: e.phase }));
      setHave((h) => [...(h || []), m.id]);
      tr.restartTranscript();
      tr.followInReader(true);
      toast(`${m.name} speech model ready`);
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(null);
    }
  };
  const list = compact ? tr.MODELS.slice(0, 1) : tr.MODELS;
  return (
    <div class={'speech-model' + (compact ? ' compact' : '')}>
      {compact && <small>Read-along needs the speech model once (English, {list[0].size}).</small>}
      {list.map((m) => (
        <div class="sm-row">
          {!compact && (
            <span>
              <b>{m.name}</b>
              <small>
                {m.what} · {m.size}
              </small>
            </span>
          )}
          {have?.includes(m.id) ? (
            <span class="pill small active">Ready</span>
          ) : busy?.id === m.id ? (
            <span class="pill small">{busy.phase === 'unpack' ? 'Unpacking…' : `Downloading ${busy.pct}%`}</span>
          ) : (
            <button class="pill small" disabled={!!busy} onClick={() => get(m)}>
              <Icon name="download" size={14} /> {compact ? 'Download now' : 'Get'}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * In the reader: the audiobook that's playing, as a slim strip (cover, chapter / time left,
 * back, play, forward). Tap it for the full player, which opens over the reader, so Back
 * returns to your page — before, going to the player meant leaving the reader (user, 29 Nov).
 */
export function ReaderAudio({ lifted }) {
  const [ps, setPs] = useState(player.getState());
  useEffect(() => player.subscribe(setPs), []);
  if (!ps.book || ps.book.kind === 'text') return null;
  const total = player.totalDuration();
  const g = player.globalTime();
  const left = total > 0 ? `${fmtTime(Math.max(0, total - g) / (ps.rate || 1))} left` : '';
  return (
    <div class={'reader-audio' + (lifted ? ' lifted' : '')}>
      <button class="ra-info" onClick={() => nav.openOverlay('player')} aria-label="Open the player">
        <Cover book={ps.book} />
        <span>
          <b>{ps.book.title}</b>
          <small>{left || ps.book.author || ''}</small>
        </span>
      </button>
      <button class="ra-btn" onClick={() => (haptic(), player.skip(-15))} aria-label="Back 15 seconds">
        <Icon name="replay" size={18} />
      </button>
      <button class="ra-play" onClick={() => (haptic(), player.toggle())} aria-label={ps.playing ? 'Pause' : 'Play'}>
        <Icon name={ps.playing ? 'pause' : 'play'} size={18} />
      </button>
      <button class="ra-btn" onClick={() => (haptic(), player.skip(30))} aria-label="Forward 30 seconds">
        <Icon name="next" size={18} />
      </button>
    </div>
  );
}
