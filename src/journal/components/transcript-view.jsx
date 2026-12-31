// Live transcript panel for the full player: lines appear a little ahead of the
// audio, the current one is highlighted and kept in view; tap a line to jump.
import { useEffect, useRef, useState } from 'preact/hooks';
import { useBackClose } from '../lib/nav.js';
import { Icon } from '../../components/icons.jsx';
import { toast } from './common.jsx';
import * as player from '../lib/player.js';
import { knownCharacters, CharacterCard } from './story-sheet.jsx';
import { useStore, bookmarks } from '../../lib/store.js';
import { bookAt, bookAround, timeAtWord } from '../lib/transcript.js';
import { fixCredit } from '../../lib/booksync.js';
import { MODELS, transcriptAvailable, subscribeTranscript, follow, installedModels, downloadModel, restartTranscript, findEbook, takeEbook, ebooksOnPhone, takeOnPhone, heardLines, fixHeard, stopLooking, transcriptCfg, autoPickEbook } from '../lib/transcript.js';
import { ebookMode } from '../../lib/findorder.js';
import { onDownloadProgress } from '../../lib/http.js';
import { cachedXray } from '../lib/xray.js';
import { fmtTime } from '../../lib/format.js';
import { haptic } from '../../lib/haptics.js';

// Wrap known character names in tappable spans.
function withNames(text, names, onTap) {
  if (!names.length) return text;
  const esc = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length);
  const re = new RegExp(`\\b(${esc.join('|')})\\b`, 'g');
  const out = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const name = m[0];
    out.push(
      <span
        class="char-link"
        onClick={(e) => {
          e.stopPropagation();
          onTap(name);
        }}
      >
        {name}
      </span>,
    );
    last = m.index + name.length;
  }
  out.push(text.slice(last));
  return out;
}

// Books already asked about this session ("Ask me": once per book, then it's chosen for you).
const askedFor = new Set();
const ASK_SECONDS = 15;

/** Whether the lines show the ebook's exact words, and a way to get the ebook from your sources. */
function EbookStatus({ b }) {
  const uid = player.getState().book?.uid || '';
  // "Ask me": a few seconds to pick the ebook yourself; then (or when you close the list without
  // picking) one is chosen for you.
  const asking = b?.state === 'none' && ebookMode() === 'ask' && uid && !askedFor.has(uid);
  const [left, setLeft] = useState(ASK_SECONDS);
  const chose = useRef(false);
  const autoChoose = () => {
    if (!uid || askedFor.has(uid)) return;
    askedFor.add(uid);
    setLeft(0);
    autoPickEbook().then((eb) => !eb && toast("No ebook of this book in your sources — tap Get the ebook to search")).catch(() => {});
  };
  const [hits, setHits] = useState(null); // null: not searched; [] none found
  const [mine, setMine] = useState(null); // ebooks already on the phone
  const [busy, setBusy] = useState(''); // 'search' | link being downloaded
  const [query, setQuery] = useState(''); // your own words for the search ('' = the audiobook's title)
  const [sheetOpen, setSheetOpen] = useState(false);
  const run = useRef(0); // the latest search: one from a closed sheet mustn't reopen it
  const search = async (q = '') => {
    const my = ++run.current;
    // You're choosing: the automatic search stops, so the two don't fight.
    if (b?.state === 'loading') stopLooking();
    setSheetOpen(true);
    setBusy('search');
    const onPhone = await ebooksOnPhone(q);
    if (my !== run.current) return;
    setMine(onPhone);
    try {
      const found = await findEbook(q);
      // The list to choose from (the book itself first) — nothing is attached until you tap one.
      if (my === run.current) setHits(found);
    } catch (e) {
      if (my === run.current) (toast(e?.message || String(e)), setHits([]));
    }
    if (my === run.current) setBusy('');
  };
  const pickMine = async (eb) => {
    chose.current = true;
    askedFor.add(uid);
    close();
    await takeOnPhone(eb);
  };
  // An EPUB / PDF anywhere on the phone (e.g. downloaded in the browser): pick it, it's added and used.
  const pickFile = async () => {
    try {
      const { pickBooks } = await import('../sources/local.js');
      const [eb] = await pickBooks({ books: true });
      if (!eb) return;
      chose.current = true;
      askedFor.add(uid);
      close();
      await takeOnPhone(eb);
      toast(`Using “${eb.title}”`);
    } catch (e) {
      if (e?.message !== 'cancelled') toast(e?.message || String(e));
    }
  };
  const [prog, setProg] = useState(''); // "2.1 MB of 5.0 MB · 45%" while the tapped ebook downloads
  const take = async (h) => {
    setBusy(hitKey(h));
    setProg('');
    const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
    // Only this file's download (the first one that starts after the tap), out of its size —
    // from the server, else the size the source listed.
    let mine = '';
    const listed = Number(h.file?.size || h.r?.size) || 0;
    const stop = onDownloadProgress((p) => {
      if (!mine) mine = p.url;
      if (p.url !== mine) return;
      const total = p.total || listed;
      setProg(p.done ? 'Reading the book…' : total ? `${mb(Math.min(p.got, total))} of ${mb(total)} · ${Math.min(99, Math.round((p.got / total) * 100))}%` : `${mb(p.got)} so far`);
    });
    try {
      await takeEbook(h, (text) => setProg(text));
      chose.current = true;
      askedFor.add(uid);
      close();
    } catch (e) {
      toast(e?.pending ? `${e.message} — tap it again in a minute` : e?.message || String(e));
    }
    stop();
    setProg('');
    setBusy('');
  };
  const [allPhone, setAllPhone] = useState(false);
  const showAllPhone = async () => {
    setAllPhone(true);
    setMine(await ebooksOnPhone('', true));
  };
  const phoneList = mine?.length > 0 && (
    <div class="tl-ebook-hits">
      <p class="tl-source">On this phone</p>
      {mine.slice(0, allPhone ? 40 : 8).map((eb) => (
        <button class="tl-ebook-hit" disabled={busy && busy !== 'search'} onClick={() => pickMine(eb)}>
          <span>
            <b>{eb.title}</b>
            <small>
              {eb.ebookFormat || eb.format || 'Ebook'}
              {eb.author ? ` · ${eb.author}` : ''}
            </small>
          </span>
          <em>Use</em>
        </button>
      ))}
    </div>
  );
  // Every source gets a say: its best three, the rest on "Show all".
  const [allHits, setAllHits] = useState(false);
  const perSource = (list) => {
    const n = {};
    return list.filter((h) => (n[h.source] = (n[h.source] || 0) + 1) <= 3);
  };
  const listed = hits ? (allHits ? hits : perSource(hits)) : [];
  const bookCover = player.getState().book?.cover || '';
  const srcList =
    hits &&
    (hits.length ? (
      <div class="tl-ebook-hits">
        {listed.map((h) => (
          <button class="tl-ebook-hit" disabled={!!busy} onClick={() => take(h)}>
            {/* The result's own cover, else this book's — on the left, all lined up. */}
            <img class="tl-ebook-thumb" src={h.r.cover || h.r.poster || h.r.thumbnail || bookCover} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
            <span>
              <b>{h.r.title || h.file.name}</b>
              <small>
                {h.file.format === '?' ? 'Type unknown (checked when picked)' : h.file.format}
                {h.r.size ? ` · ${(h.r.size / 1048576).toFixed(1)} MB` : ''} · {h.source}
              </small>
            </span>
            {busy === hitKey(h) ? (
              <>
                <span class="spinner small" /> {prog && <small>{prog}</small>}
              </>
            ) : (
              <em>Download</em>
            )}
          </button>
        ))}
        {hits.length > listed.length && (
          <button class="link-btn" onClick={() => setAllHits(true)}>
            Show all {hits.length} results
          </button>
        )}
      </div>
    ) : (
      <p class="tl-source">No EPUB {query.trim() ? `for “${query.trim()}”` : 'of this book'} in your sources — try other words.</p>
    ));
  const open = sheetOpen;
  // Closing always works, even mid-search (that search is just forgotten).
  const close = () => {
    run.current++;
    // Closed without picking one: chosen for you ("Ask me").
    if (!chose.current && ebookMode() === 'ask' && b?.state !== 'on' && sheetOpen) setTimeout(autoChoose, 0);
    chose.current = false;
    setSheetOpen(false);
    setBusy('');
    setHits(null);
    setAllHits(false);
    setMine(null);
    setQuery('');
    setAllPhone(false);
  };
  const sheet = open && (
    <PickSheet close={close}>
      <h3>{b?.state === 'on' ? 'Use another ebook' : 'Get the ebook'}</h3>
      <p class="muted small">With the ebook of this book, the transcript shows its exact words.</p>
      <form
        class="tl-ebook-search"
        onSubmit={(e) => {
          e.preventDefault();
          search(query);
        }}
      >
        <input type="search" value={query} placeholder={`Search, e.g. “${player.getState().book?.title || 'title'} book 2”`} onInput={(e) => setQuery(e.currentTarget.value)} />
        <button class="btn primary" disabled={busy === 'search'}>
          Search
        </button>
      </form>
      {phoneList}
      {mine && !mine.length && query.trim() && <p class="tl-source">Nothing on this phone matches “{query.trim()}”.</p>}
      {mine && !allPhone && !query.trim() && (
        <button class="link-btn tl-all-phone" onClick={showAllPhone}>
          {mine.length ? 'Show every ebook on this phone' : 'None of this book on the phone · show every ebook on it'}
        </button>
      )}
      <button class="btn secondary wide tl-pick-file" disabled={!!busy && busy !== 'search'} onClick={pickFile}>
        <Icon name="book" size={15} /> Choose a file from this phone (Downloads…)
      </button>
      {busy === 'search' ? (
        <p class="tl-source">
          <span class="spinner small" /> Searching your sources…
        </p>
      ) : (
        hits && <p class="tl-source">From your sources</p>
      )}
      {srcList}
    </PickSheet>
  );
  // The countdown (only while the list isn't open: you're choosing then).
  useEffect(() => {
    if (!asking || sheetOpen) return;
    setLeft(ASK_SECONDS);
    const t = setInterval(() => setLeft((n) => (n <= 1 ? (clearInterval(t), autoChoose(), 0) : n - 1)), 1000);
    return () => clearInterval(t);
  }, [asking, sheetOpen, uid]);
  if (!b) return null;
  if (asking && !sheetOpen)
    return (
      <div class="tl-bar">
        <span>📖 Pick this book's ebook — or one is chosen for you in {left} s</span>
        <button class="pill small" onClick={() => search()}>
          Choose
        </button>
        <button class="link-btn" onClick={autoChoose}>
          Choose for me
        </button>
      </div>
    );
  if (b.state === 'loading')
    return (
      <div class="tl-bar">
        <span>
          <span class="spinner small" /> Looking for the ebook…
        </span>
        <button class="link-btn" onClick={() => search()}>
          Choose
        </button>
        <button class="link-btn" onClick={stopLooking}>
          Stop
        </button>
        {open && sheet}
      </div>
    );
  // A small bar above the text (it doesn't scroll away): which words you're reading, and a way to change it.
  if (b.state === 'on')
    return (
      <div class="tl-bar">
        <span>📖 Ebook{b.title ? `: ${b.title}` : ''}</span>
        <button class="link-btn" disabled={!!busy} onClick={() => search()}>
          Change
        </button>
        {sheet}
      </div>
    );
  return (
    <div class={'tl-bar' + (b.state === 'error' ? ' err' : '')}>
      <span>{b.state === 'error' ? `Couldn't use your ebook: ${b.error}` : 'Heard from the audio, some words may be wrong'}</span>
      <button class="pill small" disabled={!!busy} onClick={() => search()}>
        {busy === 'search' ? <span class="spinner small" /> : 'Get the ebook'}
      </button>
      {sheet}
    </div>
  );
}

// One found ebook, for showing which one is downloading.
const hitKey = (h) => h.r.link || h.r.magnet || h.r.hash || h.file.name;

function PickSheet({ close, children }) {
  useBackClose(true, close);
  return (
    <div class="sheet-backdrop" onClick={close}>
      <div class="sheet tl-pick" onClick={(e) => e.stopPropagation()}>
        <div class="sheet-handle" />
        {children}
      </div>
    </div>
  );
}

export function TranscriptView({ s }) {
  // Highlight whatever you like: long-press a word, drag the handles over exactly the words you
  // want, then Highlight (a bookmark with those words, in Notes) or Copy. Before, a long-press took
  // the whole line, and the ebook's paragraphs couldn't be highlighted at all.
  const marks = useStore(bookmarks);
  const [sel, setSel] = useState(null); // { text, time } while some words are selected
  const segsRef = useRef([]);
  // A highlighted line: its moment falls within the line, or its words are the line's (lines
  // are recognised afresh each time you play, so their exact start can shift a little).
  const squash = (v) => String(v || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  // An ebook sentence inside one of your highlights (or holding one), for this book.
  const quotes = (marks[s.book?.uid] || []).filter((b) => b.quote).map((b) => squash(b.label)).filter((q) => q.length > 3);
  const marked = (text) => {
    const x = squash(text);
    return x.length > 3 && quotes.some((q) => q.includes(x.slice(0, 80)) || (q.length > 12 && x.includes(q.slice(0, 80))));
  };
  const quoted = (i) => {
    const g = segs[i];
    const next = segs.slice(i + 1).find((x) => x.start != null)?.start ?? g.start + 15;
    const text = squash(typeof g.book === 'string' ? g.book : g.text);
    return (marks[s.book?.uid] || []).some(
      (b) => b.quote && b.track === s.index && ((b.time >= g.start - 1 && b.time < next) || (text.length > 20 && (text.includes(squash(b.label).slice(0, 60)) || squash(b.label).includes(text.slice(0, 60)))))
    );
  };
  useEffect(() => {
    const onSel = () => {
      const s = window.getSelection();
      if (!s || s.isCollapsed || !s.rangeCount) return setSel(null);
      const range = s.getRangeAt(0);
      const start = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      if (!start?.closest?.('.transcript')) return setSel(null);
      const text = s.toString().replace(/\s+/g, ' ').trim();
      if (text.length < 2) return setSel(null);
      // The moment it's from: the sentence (ebook words) or line where the selection starts.
      const w = start.closest('[data-w]');
      const li = start.closest('[data-i]');
      let time = w ? timeAtWord(Number(w.dataset.w)) : li ? segsRef.current[Number(li.dataset.i)]?.start : null;
      setSel({ text, time: time ?? player.getState().time ?? 0 });
    };
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, []);
  const clearSel = () => {
    window.getSelection()?.removeAllRanges();
    setSel(null);
  };
  const highlightSel = () => {
    if (!sel) return;
    const added = player.toggleQuote(Math.max(0, sel.time), sel.text);
    haptic();
    toast(added ? 'Highlighted — find it in Notes' : 'Highlight removed');
    clearSel();
  };
  const copySel = () => {
    if (!sel) return;
    navigator.clipboard?.writeText(sel.text).then(() => toast('Copied'), () => toast('Couldn’t copy'));
    clearSel();
  };
  // A tap while words are selected only ends the selection (it doesn't jump in the book).
  const selecting = () => !(window.getSelection()?.isCollapsed ?? true);
  const [t, setT] = useState(null);
  const chars = useStore(knownCharacters);
  const [card, setCard] = useState(null);
  // The player's Find button opens the text with the search ready.
  const [finding, setFinding] = useState(() => !!transcriptCfg.get().find);
  useEffect(() => {
    if (transcriptCfg.get().find) transcriptCfg.set({ ...transcriptCfg.get(), find: false });
  }, []);
  const list = chars.uid === s.book?.uid ? chars.list : [];
  // Full names, aliases and distinctive first names all link to the same character.
  const lookup = new Map();
  for (const c of list) {
    for (const n of [c.name, ...(c.aliases || []), c.name.split(' ')[0]]) if (n && n.length > 2 && !lookup.has(n)) lookup.set(n, c);
  }
  const names = [...lookup.keys()];
  // Everyone the book has (X-Ray's cast and places too): misheard names are put right.
  const xr = s.book?.uid ? cachedXray(s.book.uid) : null;
  const allNames = [...names, ...(xr ? [...xr.people, ...xr.places].flatMap((x) => [x.name, ...(x.aliases || [])]) : [])];
  // Words heard from the audio read as sentences: a capital to start, a full stop to end.
  const tidy = (x) => {
    const t = String(x || '').replace(/\s+([,.!?;:])/g, '$1').replace(/\s+/g, ' ').trim();
    if (!t) return t;
    const c = t[0].toUpperCase() + t.slice(1);
    return /[.!?…"'”’)]$/.test(c) ? c : c + '.';
  };
  // Opening credits (first part, before the ebook's text starts): a misheard title is put right;
  // "Chapter One" heard as "Shop to one" anywhere.
  const credTitles = [s.book?.title, t?.bookText?.title, t?.bookText?.name].filter(Boolean);
  const firstBook = (t?.segments || []).findIndex((g) => g.book && !g.fill);
  const inCredits = (i) => s.index === 0 && i != null && i < 15 && (firstBook < 0 || i < firstBook);
  const heard = (text, i) => (typeof text === 'string' ? tidy(fixCredit(fixHeard(text, allNames), credTitles, { credits: inCredits(i) })) : text);
  const box = useRef();
  const userScroll = useRef(0);
  useEffect(() => subscribeTranscript(setT), []);
  useEffect(() => {
    if (transcriptAvailable || s.book?.transcript) follow(s); // start straight away when opened
  }, [s.book?.uid, s.index]);

  const segs = t?.segments || [];
  segsRef.current = segs;
  // A transcript of the whole book (from your library) is timed from the book's start, not the part's.
  const whole = !!(t?.published && t?.global);
  const nowT = whole ? player.globalTime() : s.time;
  const seekTo = (x) => (whole ? player.seekGlobal(x) : player.seek(x));
  let active = -1;
  for (let i = segs.length - 1; i >= 0; i--) {
    if (segs[i].start != null && segs[i].start <= nowT + 0.2) {
      active = i;
      break;
    }
  }
  // With the ebook attached: the book's own text, following the audio by its time (see bookAt) —
  // placed by how far through the audiobook you are until lines are found in it, then exactly;
  // the sentence being read is lit and kept in the middle.
  const durs = (s.tracks || []).map((x) => Number(x.duration) || 0);
  const allKnown = durs.length > 0 && durs.every((d) => d > 0);
  const globalT = allKnown ? durs.slice(0, s.index).reduce((a, d) => a + d, 0) + (s.time || 0) : null;
  const totalT = allKnown ? durs.reduce((a, d) => a + d, 0) : Number(s.book?.duration) || null;
  // Part lengths not all known yet (cloud files report theirs when played): the part's share.
  const guessT = globalT ?? (s.tracks?.length === 1 ? s.time || 0 : totalT && s.tracks?.length ? (s.index / s.tracks.length) * totalT + (s.time || 0) : null);
  const at = !t?.published && t?.bookText?.state === 'on' ? bookAt(s.time, { global: guessT, total: totalT }) : null;
  // Steady reading: the lit place doesn't step back a little when the guess is corrected (it
  // waits for the audio to catch up); a real jump — a seek, a new part — is followed at once.
  // The block of text only changes every ~300 words, so the page doesn't keep shifting.
  const steady = useRef({ word: -1, key: '' });
  const stKey = `${s.book?.uid}#${s.index}`;
  let word = at ? at.word : -1;
  if (at) {
    const st = steady.current;
    if (st.key === stKey && st.word >= 0 && word < st.word && st.word - word < 120) word = st.word;
    st.word = word;
    st.key = stKey;
  }
  const base = word >= 0 ? Math.floor(word / 300) * 300 : -1;
  const paras = at ? bookAround(base, 300, 900) : null;
  let litFrom = -1;
  if (paras) for (const pg of paras) for (const se of pg.sentences) if (se.from <= word && word < se.to) litFrom = se.from;
  useEffect(() => {
    if (litFrom < 0 || Date.now() - userScroll.current < 4000) return;
    const el = box.current?.querySelector(`[data-w="${litFrom}"]`);
    if (!el) return;
    const b = box.current;
    // Already comfortably in view (upper middle): leave the page still.
    const y = el.offsetTop - b.scrollTop;
    if (y > b.clientHeight * 0.2 && y + el.clientHeight < b.clientHeight * 0.7) return;
    b.scrollTo({ top: el.offsetTop - b.clientHeight * 0.35, behavior: 'smooth' });
  }, [litFrom, base]);
  useEffect(() => {
    if (paras || active < 0 || Date.now() - userScroll.current < 4000) return;
    const el = box.current?.querySelector(`[data-i="${active}"]`);
    if (!el) return;
    const b = box.current;
    // In the middle of the text area.
    b.scrollTo({ top: el.offsetTop - b.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' });
  }, [active]);

  if (!transcriptAvailable && !s.book?.transcript) {
    return (
      <div class="transcript empty">
        <p>The live transcript works in the Android app.</p>
      </div>
    );
  }
  if (t?.status === 'no-model') return <ModelPicker />;

  return (
    <div class="transcript-col">
      <div class="tl-top">
        {!t?.published && t?.bookText?.state !== 'pod' ? <EbookStatus b={t?.bookText} /> : t?.bookText?.state === 'pod' && !t?.published ? <span class="tl-note">Heard from the audio — some words may be wrong</span> : <span class="tl-grow" />}
        <button
          class="icon-btn tl-mark-btn"
          aria-label="Add a bookmark here"
          onClick={() => {
            haptic();
            const bm = player.addBookmark();
            toast('Bookmark added');
            import('../lib/bookmarkname.js')
              .then((m) => m.nameBookmark(s.book, bm))
              .then((label) => label && toast(`🔖 ${label}`))
              .catch(() => {});
          }}
        >
          <Icon name="bookmark" size={18} />
        </button>
        <button class={'icon-btn tl-find-btn' + (finding ? ' active' : '')} aria-label="Search what you've heard" onClick={() => setFinding(!finding)}>
          <Icon name={finding ? 'close' : 'search'} size={18} />
        </button>
      </div>
      {finding && <FindHeard s={s} close={() => setFinding(false)} />}
      <div class="transcript" ref={box} onTouchMove={() => (userScroll.current = Date.now())} onWheel={() => (userScroll.current = Date.now())}>
        {segs.length === 0 && (
          <div class="transcript-wait">
            {t?.status === 'error' ? (
              <>
                <p class="err">{t.error || 'The transcript stopped.'}</p>
                <button class="pill small" onClick={restartTranscript}>
                  Try again
                </button>
              </>
            ) : (
              <>
                <span class="spinner small" />
                <p>
                  {t?.published
                    ? 'Loading the transcript from the podcast…'
                    : t?.status === 'loading'
                      ? t.error === 'model'
                        ? 'Loading the speech model…'
                        : t.error === 'audio'
                          ? 'Opening the book’s audio…'
                          : 'Starting speech recognition…'
                      : 'Listening… the words appear a few seconds ahead of the audio.'}
                </p>
              </>
            )}
          </div>
        )}
        {t?.published && segs.length > 0 && <p class="tl-source">{whole ? 'Transcript from your library' : 'Transcript from the podcast'}</p>}
        {paras && at.rough && <p class="tl-source">Roughly here — finding the exact place as the narrator reads on…</p>}
        {paras &&
          paras.map((pg) => (
            <p class="tl tb-para" key={pg.key}>
              {pg.sentences.map((se) => (
                <span
                  data-w={se.from}
                  class={'tb-s' + (se.from === litFrom ? ' on' : se.to <= word ? ' past' : '') + (marked(se.text) ? ' hl' : '')}
                  onClick={() => {
                    if (selecting()) return;
                    const tt = timeAtWord(se.from);
                    if (tt != null) player.seek(Math.max(0, tt));
                  }}
                >
                  {withNames(se.text, names, (n) => setCard(lookup.get(n)))}{' '}
                </span>
              ))}
            </p>
          ))}
        {!paras && segs.map((g, i) => (
          <p
            data-i={i}
            class={'tl' + (i === active ? ' on' : i < active ? ' past' : '') + (t?.bookText?.state === 'on' && !g.book && !t?.published ? ' heard' : '') + (g.start != null && quoted(i) ? ' hl' : '')}
            onClick={() => !selecting() && g.start != null && seekTo(g.start)}
          >
            {withNames(!t?.published && t?.bookText?.state === 'on' && g.book ? g.book : heard(g.text, i), names, (n) => setCard(lookup.get(n)))}
          </p>
        ))}
        {segs.length > 0 && t?.status === 'error' && <p class="err small">{t.error}</p>}
        {card && <CharacterCard c={card} close={() => setCard(null)} />}
        {sel && (
          <div class="tl-sel-bar" role="toolbar" aria-label="Selected words">
            <button class="pill small active" onPointerDown={(e) => e.preventDefault()} onClick={highlightSel}>
              <Icon name="bookmark" size={14} /> Highlight
            </button>
            <button class="pill small" onPointerDown={(e) => e.preventDefault()} onClick={copySel}>
              Copy
            </button>
          </div>
        )}
        <div class="transcript-pad" />
      </div>
    </div>
  );
}

function ModelPicker() {
  const [have, setHave] = useState([]);
  const [busy, setBusy] = useState(null); // { id, pct }
  useEffect(() => {
    installedModels().then((l) => setHave(l.map((m) => m.id)));
  }, []);
  const get = async (m) => {
    setBusy({ id: m.id, pct: 0 });
    try {
      await downloadModel(m, (e) =>
        setBusy({
          id: m.id,
          pct: e.phase === 'unpack' ? 100 : e.total ? Math.round((e.received / e.total) * 100) : 0,
          phase: e.phase,
        }),
      );
      toast(`${m.name} transcript model ready`);
      restartTranscript();
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div class="transcript picker">
      <h3>
        <Icon name="text" size={18} /> Live transcript
      </h3>
      <p class="muted">Read the words as the audiobook plays. Speech is recognised on your phone — download a model once (Wi‑Fi recommended); it works offline after that.</p>
      {MODELS.map((m) => (
        <div class="tm-row">
          <div>
            <b>{m.name}</b>
            <small>
              {m.what} · {m.size}
            </small>
          </div>
          {have.includes(m.id) ? (
            <span class="pill small active">Installed</span>
          ) : busy?.id === m.id ? (
            <span class="pill small">{busy.phase === 'unpack' ? 'Unpacking…' : `${busy.pct}%`}</span>
          ) : (
            <button class="pill small" disabled={!!busy} onClick={() => get(m)}>
              <Icon name="download" size={14} /> Get
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/** Search everything heard of this book so far (all parts); tap a line to play from there. */
function FindHeard({ s, close }) {
  const [q, setQ] = useState('');
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  const hits = words.length
    ? heardLines(s.book.uid)
        .filter((l) => words.every((w) => l.text.toLowerCase().includes(w)))
        .slice(0, 40)
    : [];
  const mark = (text) => {
    const w = words.find((x) => text.toLowerCase().includes(x));
    if (!w) return text;
    const i = text.toLowerCase().indexOf(w);
    return [text.slice(0, i), <mark>{text.slice(i, i + w.length)}</mark>, text.slice(i + w.length)];
  };
  return (
    <div class="tl-find">
      <input type="search" autoFocus placeholder="Search what you've heard in this book" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      {words.length > 0 && (
        <div class="tl-find-hits">
          {hits.map((l) => {
            const g = player.trackOffset(l.track) + l.start;
            return (
              <button
                onClick={() => {
                  player.playAt(Math.max(0, g - 3));
                  close();
                }}
              >
                <small>{fmtTime(g)}</small>
                <span>{mark(l.text)}</span>
              </button>
            );
          })}
          {!hits.length && <p class="muted small">Not in what you've heard yet (only parts played with Text on are searchable).</p>}
        </div>
      )}
    </div>
  );
}
