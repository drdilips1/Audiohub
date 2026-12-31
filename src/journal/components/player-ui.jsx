import { mainTitle } from '../../lib/match.js';
import { chapterName } from '../../lib/chaptername.js';
import { barModes, pickMode, barView } from '../../lib/barview.js';
import { wallpaperUrl, useCustomWallpaper } from '../../lib/wallpaper.js';
import { loadImage } from '../../lib/image.js';
import { CatchUp } from './catchup.jsx';
import { useEffect, useRef, useState } from 'preact/hooks';
import * as player from '../lib/player.js';
import { nativeExtras as isNativeEngine } from '../../lib/engine.js';
import { Cover, toast, SourceBadge } from './common.jsx';
import { providerName } from '../sources/debrid.js';
import { Icon, SkipIcon } from '../../components/icons.jsx';
import { PlayPauseIcon } from '../../components/motion-icons.jsx';
import { ripple, squash } from '../../lib/motion.js';
import { fmtTime } from '../../lib/format.js';
import { coverColor } from '../../lib/color.js';
import { Glow } from '../../components/glow.jsx';
import { useLocalWhole } from '../sources/local.js';
import { nav, useBackClose } from '../lib/nav.js';
import { bookmarks, settings, useStore } from '../../lib/store.js';
import { metaFixes, fixFor } from '../lib/meta.js';
import { localCfg } from '../sources/local.js';
import { STORE, neutral } from '../../lib/edition.js';
import { openDrive } from './drive-mode.jsx';
import { EqPanel } from './eq-panel.jsx';
import { COMPANION, rememberHere, chapterSummary, chapterSummaries } from '../lib/askbook.js';
import { Answer } from '../screens/Ask.jsx';
import { aiReady, aiHint, aiOn } from '../lib/ai.js';
import { TranscriptView } from './transcript-view.jsx';
import { StorySheet } from './story-sheet.jsx';
import { wantRecap } from '../../lib/resurrect.js';
import { TalkButton } from './talk-companion.jsx';
import { WhisperRecord, WhisperBanner, WhisperList } from './whisper.jsx';
import { XraySheet } from './xray.jsx';
import { SceneButton } from './scene-cmd.jsx';
import { Rows as BookmarkRows } from './bookmarks.jsx';
import { HighlightCards, AudioNotes, useBookNoteCount } from './book-notes.jsx';
import { HistorySheet } from './history-sheet.jsx';
import { BookSearch } from './book-search.jsx';
import { UpNextList } from './up-next.jsx';
import { transcriptCfg, stopTranscript } from '../lib/transcript.js';
// A podcast episode's show page (from the player).
const openShow = (book) => (nav.closeOverlay(), nav.push('podcast', { show: { feedUrl: book.feedUrl, title: book.author } }));
import { sleepDetectAvailable, setSleepDetect } from '../lib/sleepdetect.js';
import { haptic } from '../../lib/haptics.js';

export function usePlayer() {
  const [s, setS] = useState(player.getState());
  useEffect(() => player.subscribe(setS), []);
  // A cover you chose for this book (your picture, or one from "Find cover") shows here too.
  useStore(metaFixes);
  useStore(localCfg); // a phone book's cover made after it started playing shows at once
  const fix = s.book?.uid && fixFor(s.book.uid);
  if (fix?.cover && s.book.cover !== fix.cover) return { ...s, book: { ...s.book, cover: fix.cover } };
  // No cover in the book itself: the one made or found for it since (as on the lock screen).
  const art = s.book && !s.book.cover ? player.artworkOf(s.book) : '';
  const out = art ? { ...s, book: { ...s.book, cover: art } } : s;
  // Store edition: no service named in what the player says.
  return STORE && (s.phase || s.error) ? { ...out, phase: neutral(s.phase), error: neutral(s.error) } : out;
}

/** Just which book / part is playing and whether it plays: no redraw on every second of playback. */
export function usePlayerBasics() {
  const pick = (s) => ({ book: s.book ? { uid: s.book.uid } : null, playing: !!s.playing, index: s.index });
  const [v, setV] = useState(() => pick(player.getState()));
  useEffect(
    () =>
      player.subscribe((s) =>
        setV((cur) => (cur.book?.uid === s.book?.uid && cur.playing === !!s.playing && cur.index === s.index ? cur : pick(s)))
      ),
    []
  );
  return v;
}

export function useCoverColor(book) {
  const st = useStore(settings);
  const [c, setC] = useState(null);
  useEffect(() => {
    if (!book || !st.dynamicColor) return setC(null);
    let alive = true;
    loadImage(book.cover)
      .catch(() => '')
      .then((src) => coverColor(src, book.title))
      .then((col) => alive && setC(col));
    return () => (alive = false);
  }, [book?.cover, st.dynamicColor]);
  return c;
}

const prepPct = (st) => Math.max(0, Math.min(100, Math.round((st.progress || 0) * 100)));
const prepLabel = (st) => `${providerName(st.provider)} is downloading · ${prepPct(st)}%`;

function PrepBar({ st }) {
  const pct = prepPct(st);
  return (
    <div class="prep">
      <div class="prep-head">
        <span>{providerName(st.provider)} is still downloading this</span>
        <b>{pct}%</b>
      </div>
      <div class="prep-track">
        <div style={{ width: Math.max(pct, 2) + '%' }} />
      </div>
      <small>{st.state && !/download/i.test(st.state) ? `Status: ${st.state.replace(/_/g, ' ')} · ` : ''}Playback starts by itself when it's done — you can leave this screen.</small>
    </div>
  );
}

export function MiniPlayer() {
  const s = usePlayer();
  const color = useCoverColor(s.book);
  if (!s.book) return null;
  const pct = s.duration ? (s.time / s.duration) * 100 : 0;
  return (
    <div class="mini-player" style={color ? { '--dyn': color } : null} onClick={() => nav.openOverlay('player')}>
      <div class="mini-progress" style={{ width: pct + '%' }} />
      <Cover book={s.book} class="mini-cover" />
      <div class="mini-meta">
        <div class="mini-title">{s.book.title}</div>
        <div class="mini-sub">
          {s.preparing ? (
            <span class="prep-text">{prepLabel(s.preparing)}</span>
          ) : s.error ? (
            <span class="err">{s.error}</span>
          ) : s.loading && s.phase ? (
            <span class="prep-text">{s.phase}</span>
          ) : s.interrupted ? (
            <span class="prep-text">Paused for a call — tap play</span>
          ) : (
            s.tracks[s.index]?.title || s.book.author
          )}
        </div>
      </div>
      <button
        class="icon-btn"
        aria-label="Back"
        onClick={(e) => {
          e.stopPropagation();
          ripple(e.currentTarget);
          player.skip(-settings.get().skipBack);
        }}
      >
        <SkipIcon seconds={settings.get().skipBack} size={26} />
      </button>
      <button
        class="play-btn small"
        aria-label={s.playing ? 'Pause' : 'Play'}
        onClick={(e) => {
          e.stopPropagation();
          player.toggle();
        }}
      >
        {s.loading ? <span class="spinner" /> : <PlayPauseIcon playing={s.playing} size={20} />}
      </button>
      <button
        class="icon-btn mini-close"
        aria-label="Close player"
        onClick={(e) => {
          e.stopPropagation();
          player.stop();
        }}
      >
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}

const SPEEDS = [0.5, 0.6, 0.75, 0.9, 1, 1.1, 1.2, 1.25, 1.3, 1.4, 1.5, 1.6, 1.7, 1.75, 1.8, 1.9, 2, 2.25, 2.5, 3];
const SLEEP = [5, 10, 15, 30, 45, 60, 90];

/**
 * "The Mirror of Erised · 3/33": the chapter's own title first, then where it is in the list.
 * (Not "Chapter 8 of 10 · Chapter 6" — with an intro and credits counted, the list number
 * isn't the book's chapter number.) A title that's only a number: "Chapter 3 of 33".
 */
/** Night mode on now? (Settings → Appearance: from `nightFrom` to `nightTo`, hours.) */
export function isNight(st) {
  if (!st.nightMode) return false;
  const h = new Date().getHours();
  const from = st.nightFrom ?? 22;
  const to = st.nightTo ?? 6;
  return from > to ? h >= from || h < to : h >= from && h < to;
}

const chapterAt = (chapters, g) => (chapters.length > 1 ? chapters.find((c) => g >= c.start && g < (c.end || Infinity)) : null);

/** Sleep timer on: a moon rises over the cover and a few stars twinkle. */
function SleepSky() {
  return (
    <div class="fp-sky" aria-hidden="true">
      <span class="fp-moon" />
      <i style={{ left: '14%', top: '30%', animationDelay: '0s' }} />
      <i style={{ left: '78%', top: '18%', animationDelay: '1.1s' }} />
      <i style={{ left: '88%', top: '52%', animationDelay: '2.2s' }} />
      <i style={{ left: '30%', top: '12%', animationDelay: '0.6s' }} />
      <i style={{ left: '6%', top: '62%', animationDelay: '1.6s' }} />
      <i style={{ left: '94%', top: '80%', animationDelay: '0.3s' }} />
      <i style={{ left: '52%', top: '6%', animationDelay: '2.6s' }} />
    </div>
  );
}

/** A thin line around the cover filling up through the chapter. */
function ChapterRing({ chapters, g }) {
  const c = chapterAt(chapters, g);
  if (!c || !(c.end > c.start)) return null;
  const pct = Math.max(0, Math.min(100, ((g - c.start) / (c.end - c.start)) * 100));
  return (
    // A new chapter (the last one done): a gold light runs once round the cover.
    <svg class="fp-ring-svg" key={c.start} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <rect x="1" y="1" width="98" height="98" rx="7.5" pathLength="100" class="fp-ring-bg" />
      <rect x="1" y="1" width="98" height="98" rx="7.5" pathLength="100" class="fp-ring-on" style={{ strokeDasharray: `${pct} 100` }} />
      <rect x="1" y="1" width="98" height="98" rx="7.5" pathLength="100" class="fp-ring-sweep" />
    </svg>
  );
}

/** "12 min left in chapter" (at the speed you listen). */
function ChapterLeft({ chapters, g, rate }) {
  const c = chapterAt(chapters, g);
  if (!c || !(c.end > c.start)) return null;
  const left = Math.max(0, (c.end - g) / (rate || 1));
  return <span class="fp-chleft">{left < 60 ? 'Under a minute' : left < 3600 ? `${Math.round(left / 60)} min` : fmtTime(left)} left in chapter</span>;
}

function chapterLabel(chapters, g, bookTitle = '') {
  let i = chapters.findIndex((c) => g >= c.start && g < (c.end || Infinity));
  if (i < 0) i = 0;
  const name = chapterName(chapters[i]?.title, bookTitle);
  return name ? `${name} · ${i + 1}/${chapters.length}` : `Chapter ${i + 1} of ${chapters.length}`;
}
/** The chapter button's text: the chapter's real name first; the "3/107" small and faded after it. */
function ChapterButtonText({ chapters, g, tracks, index, bookTitle }) {
  if (chapters.length > 1) {
    let i = chapters.findIndex((c) => g >= c.start && g < (c.end || Infinity));
    if (i < 0) i = 0;
    const name = chapterName(chapters[i]?.title, bookTitle);
    return name ? (
      <>
        <span class="fp-chname">{name}</span>
        <small class="fp-chnum">{i + 1}/{chapters.length}</small>
      </>
    ) : (
      <span class="fp-chname">Chapter {i + 1} of {chapters.length}</span>
    );
  }
  const name = chapterName(tracks[index]?.title, bookTitle);
  return (
    <>
      <span class="fp-chname">{name || `Part ${index + 1}`}</span>
      <small class="fp-chnum">{index + 1}/{tracks.length}</small>
    </>
  );
}

export function FullPlayer() {
  const s = usePlayer();
  const st = useStore(settings);
  const bms = useStore(bookmarks)[s.book?.uid] || [];
  const noteCount = useBookNoteCount(s.book);
  const color = useCoverColor(s.book);
  // A phone book's own cover as it is in the file (its list cover is made square).
  const wholeCover = useLocalWhole(s.book);
  const [sheet, setSheet] = useState(null); // 'chapters' | 'speed' | 'sleep' | 'bookmarks'
  // "Welcome back" offered once per book opening.
  const [awayDone, setAwayDone] = useState(false);
  // Opened from Home's "Come back to … · Story so far": the recap opens once the book is up.
  useEffect(() => {
    if (s.book?.uid && wantRecap.get() === s.book.uid) {
      wantRecap.set('');
      setAwayDone(true);
      setSheet('recap');
    }
  }, [s.book?.uid]);
  useEffect(() => setAwayDone(false), [s.book?.uid]);
  useBackClose(!!sheet, () => setSheet(null));
  const [scrub, setScrub] = useState(null);
  const [, tick] = useState(0);
  const [drag, setDrag] = useState(0);
  const touch = useRef(null);
  useEffect(() => {
    if (!s.sleepUntil) return;
    const iv = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(iv);
  }, [s.sleepUntil]);
  const held = useRef(false); // a finger is on the slider
  // A far jump (a scene, a page photo, a chapter): a streak runs along the bar to the new spot.
  const lastPos = useRef(null);
  const [sweep, setSweep] = useState(null); // { from, to, k } in % of this part
  useEffect(() => {
    const d = s.duration || s.tracks?.[s.index]?.duration || 0;
    const prev = lastPos.current;
    lastPos.current = { t: s.time, i: s.index, uid: s.book?.uid };
    if (!prev || !d || prev.uid !== s.book?.uid || prev.i !== s.index || scrub != null) return;
    if (Math.abs(s.time - prev.t) > 45) {
      setSweep({ from: (prev.t / d) * 100, to: (s.time / d) * 100, k: Date.now() });
      setTimeout(() => setSweep(null), 900);
    }
  }, [s.time, s.index, s.book?.uid]);
  // Another book: the player fades over into its colours (not a jump).
  const [swap, setSwap] = useState(false);
  const firstUid = useRef(s.book?.uid);
  useEffect(() => {
    if (!s.book?.uid || s.book.uid === firstUid.current) return;
    firstUid.current = s.book.uid;
    setSwap(true);
    const t = setTimeout(() => setSwap(false), 700);
    return () => clearTimeout(t);
  }, [s.book?.uid]);
  // A drag left over (no finger on it for a few seconds): follow the playing time again.
  useEffect(() => {
    if (scrub == null) return;
    const id = setTimeout(() => !held.current && setScrub(null), 4000);
    return () => clearTimeout(id);
  }, [scrub]);
  // Night mode (after the hour set in Settings): warm and dark, the screen dims when left alone.
  const night = isNight(st);
  const [dimmed, setDimmed] = useState(false);
  const dimTimer = useRef(null);
  const wake = () => {
    setDimmed(false);
    clearTimeout(dimTimer.current);
    if (isNight(settings.get())) dimTimer.current = setTimeout(() => setDimmed(true), 20000);
  };
  useEffect(() => (wake(), () => clearTimeout(dimTimer.current)), [night]);
  if (!s.book) return null;
  const dur = s.duration || s.tracks[s.index]?.duration || 0;
  const t = scrub ?? s.time;
  const chapters = player.chapters();
  const g = player.globalTime();
  const total = player.totalDuration();
  // The bar as the whole Book (default), the current Chapter or the current File — your choice kept.
  const barModesHere = barModes({ chapters, files: s.tracks.length });
  const barMode = pickMode(st.barMode || 'book', barModesHere);
  const view = barView(barMode, { t: s.time, dur, g, total, chapters });
  // Book view of a book with its own chapters: faint chapter marks on the bar and a fine line
  // under it filling through the chapter you're in (to find your place after dozing off).
  const chLine = barMode === 'book' && barModesHere.includes('chapter') && total > 0 ? barView('chapter', { t: s.time, dur, g, total, chapters }) : null;
  const ticks = chLine && chapters.length <= 150 ? chapters.slice(1).map((c) => (c.start / total) * 100).filter((x) => x > 0.5 && x < 99.5) : [];
  const pos = scrub ?? view.pos;
  const seekBar = (v) => (view.base == null ? player.seek(v) : player.playAt(view.base + v));
  const showText = useStore(transcriptCfg).open;
  const sleepLeft = s.sleepUntil ? Math.max(0, (s.sleepUntil - Date.now()) / 1000) : 0;
  // Full cover (owner's pick, sample A): the cover runs edge to edge at the top and fades into the glow.
  const full = st.playerArt !== 'framed';

  return (
    <div
      class={'full-player' + (color ? ' dyncol' : '') + (showText ? ' text-mode' : '') + (night ? ' night' : '') + (night && dimmed ? ' dimmed' : '') + (swap ? ' mo-swap' : '') + (s.sleepUntil > 0 ? ' sleeping' : '') + (full ? ' fp-full' : '') + (s.playing ? ' is-playing' : '')}
      onPointerDown={wake}
      style={{ ...(color ? { '--dyn': color } : {}), transform: drag ? `translateY(${drag}px)` : undefined, transition: drag ? 'none' : undefined }}
      onTouchStart={(e) => {
        if (e.target.closest('input,.sheet,.transcript')) return;
        touch.current = e.touches[0].clientY;
      }}
      onTouchMove={(e) => {
        if (touch.current == null) return;
        setDrag(Math.max(0, e.touches[0].clientY - touch.current));
      }}
      onTouchEnd={() => {
        if (touch.current == null) return;
        touch.current = null;
        if (drag > 120) nav.closeOverlay();
        setDrag(0);
      }}
    >
      <PlayerBackground book={s.book} st={st} />
      <header class="fp-top">
        <button class="icon-btn" onClick={() => nav.closeOverlay()} aria-label="Close player">
          <Icon name="down" />
        </button>
        {/* Where it plays from (your server, cloud, this phone…). */}
        <div class="fp-top-title fp-source">
          <SourceBadge uid={s.book.uid} book={s.book} />
        </div>
        <button
          class="icon-btn"
          onClick={() => {
            nav.closeOverlay();
            nav.push('book', { book: s.book });
          }}
          aria-label="Details"
        >
          <Icon name="list" />
        </button>
      </header>

      {showText ? (
        <TranscriptView s={s} />
      ) : (
        full ? (
          <div class={'fp-art fp-hero' + (s.playing ? ' playing' : '')}>
            {s.sleepUntil > 0 && <SleepSky key={s.sleepUntil} />}
            <Cover book={wholeCover ? { ...s.book, cover: wholeCover } : s.book} eager hq />
            {bms.some((b) => Math.abs((b.global ?? -1e9) - g) < 90) && <span class="fp-ribbon" aria-label="Bookmarked here" />}
          </div>
        ) : (
        <div class={'fp-art' + (s.playing ? ' playing' : '')}>
          <div class="fp-glow" aria-hidden="true" />
          {s.sleepUntil > 0 && <SleepSky key={s.sleepUntil} />}
          <div class="fp-ring">
            <Cover book={wholeCover ? { ...s.book, cover: wholeCover } : s.book} natural eager />
            <ChapterRing chapters={chapters} g={g} />
            {bms.some((b) => Math.abs((b.global ?? -1e9) - g) < 90) && <span class="fp-ribbon" aria-label="Bookmarked here" />}
          </div>
        </div>
        )
      )}

      {!showText && (
        <>
      <div class="fp-meta">
        <h2>{s.book.title}</h2>
        <p>
          {/* A podcast: the show's name opens the show (its episodes). */}
          {s.book.source === 'pod' && s.book.feedUrl ? (
            <button class="fp-show-link" onClick={() => openShow(s.book)}>
              {s.book.author}
            </button>
          ) : (
            s.book.author
          )}
          {s.book.narrator ? ` · read by ${String(s.book.narrator).split(',')[0]}` : ''}
        </p>
        {/* The chapter (or part) you're in, one line in the accent colour — tap for the list.
            (X-Ray is in the AI row below; the time left in it is under the bar.) */}
        {(chapters.length > 1 || s.tracks.length > 1) && (
          <button class="fp-chline mo-flash" key={chapters.length > 1 ? chapterLabel(chapters, g) : s.index} onClick={() => setSheet('chapters')} aria-label="Chapters">
            <Icon name="list" size={15} />
            <ChapterButtonText chapters={chapters} g={g} tracks={s.tracks} index={s.index} bookTitle={s.book.title} />
            <Icon name="chevron" size={14} />
          </button>
        )}
        {s.preparing && <PrepBar st={s.preparing} />}
        {s.interrupted && !s.loading && (
          <div class="loading-line">
            <div class="loading-head">
              <Icon name="pause" size={16} /> Paused — a call or another app is using the audio. Tap play to continue.
            </div>
          </div>
        )}
        {!s.preparing && !s.error && s.loading && (
          <div class="loading-line">
            <div class="loading-head">
              <span class="spinner small" /> {s.phase || 'Loading…'}
            </div>
            <div class="src-progress-track indeterminate">
              <div />
            </div>
          </div>
        )}
        {s.error && !s.preparing && <p class="err">{s.error}</p>}
      </div>


      <div class={"fp-scrub fp-scrub-" + barMode + (s.playing ? " playing" : "")}>
        {sweep && (
          <span class="mo-sweep" key={sweep.k} style={{ left: `${Math.min(sweep.from, sweep.to)}%`, width: `${Math.abs(sweep.to - sweep.from)}%`, '--dir': sweep.to >= sweep.from ? 1 : -1 }} />
        )}
        {ticks.length > 0 && (
          <div class="fp-ticks" aria-hidden="true">
            {ticks.map((x) => (
              <i style={{ left: x + '%' }} />
            ))}
          </div>
        )}
        <input
          type="range"
          min="0"
          max={view.max}
          step="0.5"
          value={pos}
          style={{ '--pct': (view.max ? (pos / view.max) * 100 : 0) + '%' }}
          onInput={(e) => setScrub(+e.currentTarget.value)}
          onChange={(e) => {
            seekBar(+e.currentTarget.value);
            setScrub(null);
          }}
          // The finger lifted without a "change" (same spot, or the pull-down gesture took the
          // touch): never stay stuck on the dragged value while the book plays on.
          onPointerDown={() => (held.current = true)}
          onPointerUp={(e) => {
            held.current = false;
            if (scrub == null) return;
            const v = +e.currentTarget.value;
            if (Math.abs(v - view.pos) > 1) seekBar(v);
            setScrub(null);
          }}
          onPointerCancel={() => ((held.current = false), setScrub(null))}
          onTouchCancel={() => ((held.current = false), setScrub(null))}
          onBlur={() => ((held.current = false), setScrub(null))}
        />
        {chLine && (
          <div class="fp-chprog" role="progressbar" aria-label="This chapter" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round((chLine.pos / chLine.max) * 100)}>
            <i style={{ width: Math.min(100, (chLine.pos / chLine.max) * 100) + '%' }} />
          </div>
        )}
        {/* Time | Book · Chapter · File | time left — then one quiet line: the chapter's time left and how far through the book. */}
        <div class="fp-times">
          <span>{fmtTime(pos)}</span>
          {barModesHere.length > 1 ? (
            <div class="fp-barmode" role="tablist" aria-label="Progress bar shows">
              {barModesHere.map((m) => (
                <button class={m === barMode ? 'on' : ''} onClick={() => (setScrub(null), settings.patch({ barMode: m }))}>
                  {m === 'book' ? 'Book' : m === 'chapter' ? 'Chapter' : 'File'}
                </button>
              ))}
            </div>
          ) : (
            <span />
          )}
          <span>-{fmtTime(Math.max(0, view.max - pos))}</span>
        </div>
        <p class="fp-under">
          <ChapterLeft chapters={chapters} g={g} rate={s.rate} />
          {total > dur + 1 && (
            <span>
              {Math.min(99, Math.round((g / total) * 100))}% of book
              {s.rate && s.rate !== 1 ? ` · ${fmtTime((total - g) / s.rate)} left at ${s.rate}×` : barMode === 'book' ? '' : ` · ${fmtTime(total - g)} left`}
            </span>
          )}
        </p>
      </div>

      <div class="fp-controls">
        <button class="icon-btn lg" onClick={() => (haptic(), player.prev())} aria-label="Previous">
          <Icon name="prev" size={24} />
        </button>
        <button class="icon-btn lg" onClick={(e) => (haptic(), ripple(e.currentTarget), player.skip(-st.skipBack))} aria-label={`Back ${st.skipBack}s`}>
          <SkipIcon seconds={st.skipBack} size={36} />
        </button>
        <button class="play-btn big" onClick={(e) => (haptic(), squash(e.currentTarget), player.toggle())} aria-label={s.playing ? 'Pause' : 'Play'}>
          {s.loading ? <span class="spinner" /> : <PlayPauseIcon playing={s.playing} size={34} />}
        </button>
        <button class="icon-btn lg" onClick={(e) => (haptic(), ripple(e.currentTarget), player.skip(st.skipForward))} aria-label={`Forward ${st.skipForward}s`}>
          <SkipIcon seconds={st.skipForward} forward size={36} />
        </button>
        <button class="icon-btn lg" onClick={() => (haptic(), player.next())} aria-label="Next">
          <Icon name="next" size={24} />
        </button>
      </div>

      {s.awayDays > 0 && !awayDone && (
        <div class="welcome-back">
          <span>
            👋 Welcome back — {s.awayDays >= 60 ? `${Math.round(s.awayDays / 30)} months` : s.awayDays >= 21 ? `${Math.round(s.awayDays / 7)} weeks` : `${s.awayDays} days`} since you listened.
          </span>
          {aiOn() && (
            <button class="pill small" onClick={() => (setAwayDone(true), setSheet('recap'))}>
              Recap
            </button>
          )}
          <button class="icon-btn" aria-label="No thanks" onClick={() => setAwayDone(true)}>
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      <CatchUp book={s.book} />
      <WhisperBanner book={s.book} time={player.globalTime()} />

      {/* One row of the everyday buttons; the rest under More. */}
      <div class="fp-actions one-row">
        {/* One ✦ AI button for Ask, Explain, Find, X-Ray, Talk and Voice (user, 28 Nov: "one AI
            button is sufficient") — they were a row of five above this one. First in the row, a ✦ only
            (no word). */}
        {aiOn() && s.book.source !== 'pod' && (
          <button class="chip-btn fp-ai-btn" onClick={() => setSheet('ai')} aria-label="AI: ask, explain, find, X-Ray, talk">
            <Icon name="star4" size={20} fill />
          </button>
        )}
        {s.book.source !== 'pod' && <ReadAlongChip book={s.book} />}
        <button class="chip-btn" onClick={() => setSheet('speed')} aria-label="Speed">
          <b>{s.rate}×</b>
          <small>Speed</small>
        </button>
        <button class={'chip-btn' + (s.sleepUntil || s.sleepEndOfTrack ? ' active' : '')} onClick={() => setSheet('sleep')} aria-label="Sleep timer">
          <Icon name="moon" size={16} />
          <small>{s.sleepUntil ? fmtTime(sleepLeft) : s.sleepEndOfTrack ? 'Ch. end' : 'Sleep'}</small>
        </button>
        <button
          class={'chip-btn' + (showText ? ' active' : '')}
          onClick={() => {
            if (showText) stopTranscript();
            transcriptCfg.set({ open: !showText });
          }}
          aria-label="Transcript"
        >
          <Icon name="text" size={16} />
          <small>Text</small>
        </button>
        {s.book.source !== 'pod' && !aiOn() && <SceneButton chip />}
        <button
          class="chip-btn"
          aria-label="Add a bookmark (hold for the list)"
          onClick={() => {
            haptic();
            const bm = player.addBookmark();
            toast('Bookmark added');
            // Named after what was being said (from the live transcript), when there is one.
            import('../lib/bookmarkname.js')
              .then((m) => m.nameBookmark(s.book, bm))
              .then((label) => label && toast(`🔖 ${label}`))
              .catch(() => {});
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            setSheet('bookmarks');
          }}
        >
          <Icon name="bookmark" size={16} />
          <small>{bms.length ? `Bookmark · ${bms.length}` : 'Bookmark'}</small>
        </button>
        <button class="chip-btn" onClick={() => setSheet('more')} aria-label="More">
          <Icon name="dots" size={18} stroke={3.5} />
          <small>More</small>
        </button>
      </div>
        </>
      )}
      {showText && (
        // Text, full screen: the words take the screen; a slim strip keeps play / skip / speed.
        <div class="text-strip">
          <button class="icon-btn" onClick={(e) => (haptic(), ripple(e.currentTarget), player.skip(-st.skipBack))} aria-label={`Back ${st.skipBack}s`}>
            <SkipIcon seconds={st.skipBack} size={26} />
          </button>
          <button class="play-btn" onClick={() => (haptic(), player.toggle())} aria-label={s.playing ? 'Pause' : 'Play'}>
            {s.loading ? <span class="spinner small" /> : <PlayPauseIcon playing={s.playing} size={22} />}
          </button>
          <button class="icon-btn" onClick={(e) => (haptic(), ripple(e.currentTarget), player.skip(st.skipForward))} aria-label={`Forward ${st.skipForward}s`}>
            <SkipIcon seconds={st.skipForward} forward size={26} />
          </button>
          <div
            class="ts-bar"
            role="button"
            aria-label="Back to the player"
            onClick={() => {
              stopTranscript();
              transcriptCfg.set({ open: false });
            }}
          >
            <i>
              <b style={{ width: (total ? (g / total) * 100 : dur ? (t / dur) * 100 : 0) + '%' }} />
            </i>
            <small>
              {chapters.length > 1 ? chapterLabel(chapters, g) : fmtTime(t)}
              {total > 0 ? ` · ${fmtTime(Math.max(0, total - g) / (s.rate || 1))} left` : ''}
            </small>
          </div>
          <button class="chip-btn" onClick={() => setSheet('speed')} aria-label="Speed">
            <b>{s.rate}×</b>
          </button>
          {/* Back to the full player (cover, chapters, all the buttons). */}
          <button
            class="ts-cover"
            aria-label="Back to the player"
            onClick={() => {
              stopTranscript();
              transcriptCfg.set({ open: false });
            }}
          >
            <Cover book={s.book} />
            <Icon name="up" size={14} />
          </button>
        </div>
      )}

      {sheet && (
        <div class="sheet-backdrop" onClick={() => setSheet(null)}>
          <div class="sheet" onClick={(e) => e.stopPropagation()}>
            <div class="sheet-handle" />
            {sheet === 'story' && <StorySheet close={() => setSheet(null)} />}
            {sheet === 'search' && <BookSearch book={s.book} close={() => setSheet(null)} inPlayer />}
            {sheet === 'recap' && <StorySheet close={() => setSheet(null)} start="story" />}
            {sheet === 'xray' && <XraySheet s={s} />}
            {sheet === 'ai' && <AiSheet book={s.book} openXray={() => setSheet('xray')} close={() => setSheet(null)} />}
            {sheet === 'upnext' && (
              <>
                <h3>Up next</h3>
                <UpNextList onPlay={() => setSheet(null)} />
              </>
            )}
            {aiOn() && sheet === 'more' && <Companion book={s.book} />}
            {!aiOn() && sheet === 'more' && s.book && s.book.source !== 'pod' && (
              <div class="fp-companion">
                <WhisperRecord book={s.book} />
              </div>
            )}
            {sheet === 'more' && <WhisperList book={s.book} />}
            {sheet === 'more' && (
              <div class="fp-more">
                <button onClick={() => (setSheet(null), openDrive())}>
                  <Icon name="car" size={22} />
                  Drive
                </button>
                {aiOn() && (
                  <button onClick={() => setSheet('xray')}>
                    <Icon name="xray" size={22} />
                    X-Ray
                  </button>
                )}
                {aiOn() && (
                  <button onClick={() => setSheet('story')}>
                    <Icon name="ai" size={22} />
                    Story
                  </button>
                )}
                {/* A podcast without its own chapters: the show's episodes instead (issue #15). */}
                {s.book.source === 'pod' && chapters.length <= 1 ? (
                  <button onClick={() => (setSheet(null), openShow(s.book))}>
                    <Icon name="list" size={22} />
                    Episodes
                  </button>
                ) : (
                  <button onClick={() => setSheet('chapters')}>
                    <Icon name="list" size={22} />
                    Chapters · {chapters.length}
                  </button>
                )}
                <button onClick={() => setSheet('bookmarks')}>
                  <Icon name="bookmark" size={22} />
                  Notes · {noteCount}
                </button>
                <button onClick={() => setSheet('upnext')}>
                  <Icon name="list" size={22} />
                  Up next
                </button>
                <button onClick={() => setSheet('history')}>
                  <Icon name="list" size={22} />
                  History
                </button>
                {s.book.source !== 'pod' && (
                  <button onClick={() => setSheet('search')}>
                    <Icon name="search" size={22} />
                    Search
                  </button>
                )}
                <button
                  onClick={() => {
                    setSheet(null);
                    nav.closeOverlay();
                    player.stop();
                  }}
                >
                  <Icon name="close" size={22} />
                  Stop
                </button>
              </div>
            )}
            {sheet === 'speed' && (
              <>
                <h3>Playback speed</h3>
                {s.book.source !== 'pod' && <p class="muted small">Kept for this book (and the volume boost too); a new book starts with the last you used.</p>}
                <div class="speed-grid">
                  {SPEEDS.map((r) => (
                    <button class={'pill' + (r === s.rate ? ' active' : '')} onClick={() => player.setRate(r)}>
                      {r}×
                    </button>
                  ))}
                </div>
                <input type="range" min="0.5" max="3" step="0.05" value={s.rate} style={{ '--pct': ((s.rate - 0.5) / 2.5) * 100 + '%' }} onInput={(e) => player.setRate(+(+e.currentTarget.value).toFixed(2))} />
                {isNativeEngine && (
                  <>
                    <label class="set-row">
                      <div>
                        <b>Skip silence</b>
                        <small>Cuts the quiet gaps between sentences — saves minutes on chatty podcasts.</small>
                      </div>
                      <input type="checkbox" class="switch" checked={!!st.skipSilence} onChange={(e) => player.setAudio({ skipSilence: e.currentTarget.checked })} />
                    </label>
                    <div class="set-row">
                      <div>
                        <b>Volume boost · this book</b>
                        <small>Makes quiet recordings louder.</small>
                      </div>
                    </div>
                    {(() => {
                      const db = player.bookPrefs.get()[s.book.uid]?.boost ?? st.boost ?? 0;
                      const to = (v) => player.setAudio({ boost: Math.max(0, Math.min(15, v)) });
                      return (
                        <>
                          <div class="boost-step">
                            <button class="icon-btn" aria-label="Less boost" disabled={db <= 0} onClick={() => to(db - 1)}>
                              −
                            </button>
                            <b aria-live="polite">{db ? `+${db} dB` : 'Off'}</b>
                            <button class="icon-btn" aria-label="More boost" disabled={db >= 15} onClick={() => to(db + 1)}>
                              +
                            </button>
                          </div>
                          <div class="chips">
                            {[0, 3, 6, 10, 15].map((v) => (
                              <button class={'pill small' + (db === v ? ' active' : '')} onClick={() => to(v)}>
                                {v ? `+${v}` : 'Off'}
                              </button>
                            ))}
                          </div>
                        </>
                      );
                    })()}
                    <div class="set-row">
                      <div>
                        <b>Even out loudness · this book</b>
                        <small>Whispered lines come up and shouting comes down — good in the car or at low volume.</small>
                      </div>
                    </div>
                    {(() => {
                      const lv = player.bookPrefs.get()[s.book.uid]?.leveling ?? st.leveling ?? 0;
                      return (
                        <div class="seg4" role="group" aria-label="Even out loudness">
                          {['Off', 'Light', 'Medium', 'Strong'].map((label, v) => (
                            <button class={lv === v ? 'on' : ''} aria-pressed={lv === v} onClick={() => player.setAudio({ leveling: v })}>
                              {label}
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                    <EqPanel book={s.book} />
                  </>
                )}
              </>
            )}
            {sheet === 'sleep' && (
              <>
                <h3>Sleep timer</h3>
                {sleepDetectAvailable && (
                  <label class="set-row sleep-detect">
                    <div>
                      <b>Pause when I fall asleep</b>
                      <small>If the phone lies still for {(st.sleepDetect?.minutes || 15)} minutes, the book fades out, pauses and rewinds to where you stopped moving.</small>
                    </div>
                    <input type="checkbox" class="switch" checked={!!st.sleepDetect?.on} onChange={(e) => setSleepDetect({ on: e.currentTarget.checked })} />
                  </label>
                )}
                {sleepDetectAvailable && st.sleepDetect?.on && (
                  <div class="chips sleep-detect-min">
                    {[10, 15, 20, 30].map((m) => (
                      <button class={'pill small' + ((st.sleepDetect?.minutes || 15) === m ? ' active' : '')} onClick={() => setSleepDetect({ minutes: m })}>
                        Still {m} min
                      </button>
                    ))}
                  </div>
                )}
                <div class="speed-grid">
                  {SLEEP.map((m) => (
                    <button
                      class="pill"
                      onClick={() => {
                        player.setSleep(m);
                        setSheet(null);
                        toast(`Sleeping in ${m} minutes`);
                      }}
                    >
                      {m} min
                    </button>
                  ))}
                  <button
                    class={'pill' + (s.sleepEndOfTrack ? ' active' : '')}
                    onClick={() => {
                      player.setSleep('track');
                      setSheet(null);
                    }}
                  >
                    End of part
                  </button>
                  {(s.sleepUntil || s.sleepEndOfTrack) && (
                    <button
                      class="pill danger"
                      onClick={() => {
                        player.setSleep(null);
                        setSheet(null);
                      }}
                    >
                      Turn off
                    </button>
                  )}
                </div>
              </>
            )}
            {sheet === 'chapters' && (
              <>
                <h3>Chapters</h3>
                <ol class="chapter-list">
                  {chapters.map((c, i) => {
                    const active = g >= c.start && g < (c.end || Infinity) - 0.01;
                    return (
                      <li class={active ? 'active' : ''}>
                        <button
                          onClick={() => {
                            if (c.track != null) player.jumpTo(c.track);
                            else player.seekGlobal(c.start);
                            setSheet(null);
                          }}
                        >
                          <span class="ch-num">{i + 1}</span>
                          <span class="ch-title">{c.title}</span>
                          <span class="ch-time">{c.end > c.start ? (c.estimated ? '≈ ' : '') + fmtTime(c.end - c.start) : ''}</span>
                        </button>
                        {/* Chapters you've reached: a short AI summary (kept for next time). */}
                        {aiOn() && s.book.source !== 'pod' && c.start <= g && <ChapterSummary book={s.book} chapters={chapters} i={i} total={total} />}
                      </li>
                    );
                  })}
                </ol>
                {s.book.source === 'pod' && s.book.feedUrl && (
                  <button class="btn ghost-wide" onClick={() => (setSheet(null), openShow(s.book))}>
                    <Icon name="list" size={16} /> All episodes of {s.book.author}
                  </button>
                )}
              </>
            )}
            {sheet === 'history' && <HistorySheet book={s.book} close={() => setSheet(null)} />}
            {sheet === 'bookmarks' && (
              <div class="book-notes">
                <h3>This book's notes</h3>
                {noteCount === 0 && <p class="muted">Tap 🔖 to bookmark a moment, or long-press a line in the Text view to highlight it. Highlights from its ebook show here too.</p>}
                <BookmarkRows uid={s.book.uid} book={s.book} list={bms} onPlay={() => setSheet(null)} />
                <AudioNotes book={s.book} except={s.book.uid} onPlay={() => setSheet(null)} />
                <HighlightCards
                  book={s.book}
                  title="From the ebook"
                  onOpen={(h) => {
                    setSheet(null);
                    nav.closeOverlay();
                    nav.push('reader', { book: h.book, at: h.parts[0].a });
                  }}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** The full player's backdrop, as chosen in Settings → Appearance. */
function PlayerBackground({ book, st }) {
  const kind = st.playerBg || 'cover';
  const custom = useCustomWallpaper(kind === 'photo');
  const dim = Math.max(0, Math.min(0.85, st.playerDim ?? 0.45));
  const wall = kind.startsWith('wall:') ? wallpaperUrl(kind.slice(5)) : kind === 'photo' ? custom : '';
  if (wall) {
    return (
      <div class="fp-bg fp-wall">
        <img src={wall} alt="" />
        <div class="fp-dim" style={{ background: `rgba(4, 3, 10, ${dim})` }} />
      </div>
    );
  }
  if (kind === 'living') {
    return (
      <div class="fp-bg fp-living">
        <span />
        <span />
        <span />
      </div>
    );
  }
  if (kind === 'plain') return <div class="fp-bg fp-plain" />;
  // Cover art: the cover's colours flowing behind (like Dipash).
  return (
    <div class="fp-bg fp-flow">
      <Glow book={book} />
    </div>
  );
}

/**
 * The AI companion while listening: Ask / Explain / Challenge / Rabbit hole / Related
 * about the part you're hearing (the book pauses; the mini player brings you back),
 * and Remember to keep the idea as a card.
 */
function ChapterSummary({ book, chapters, i, total }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => chapterSummaries.get()[book.uid]?.[i] || '');
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    if (open) return setOpen(false);
    setOpen(true);
    if (text) return;
    if (!aiReady()) return setText('Add an AI key in Settings → AI to get chapter summaries.');
    setBusy(true);
    try {
      setText(await chapterSummary(book, chapters, i, total));
    } catch (e) {
      setText(e.message || 'Couldn’t summarise this chapter');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class={'ch-sum' + (open ? ' open' : '')}>
      <button class="ch-sum-btn" onClick={toggle} aria-label="Chapter summary">
        <Icon name="ai" size={14} /> {open ? 'Hide summary' : text ? 'Summary' : 'Summarise'}
      </button>
      {open && <div class="ch-sum-text">{busy ? <span class="spinner small" /> : <Answer text={text} />}</div>}
    </div>
  );
}

/**
 * ✦ AI, opened from the one AI button: Ask, Explain (what's being said), Find (in what you've
 * heard), X-Ray, Talk (ask out loud) and Voice (commands), plus a box to ask anything.
 */
function AiSheet({ book, openXray, close }) {
  const [q, setQ] = useState('');
  if (!book || book.source === 'pod') return null;
  const ask = (question) => {
    if (!aiReady()) return toast(aiHint());
    player.pause();
    close();
    nav.closeOverlay();
    nav.push('ask', { book, description: book.description || '', question, here: !!question, askId: question ? `${Date.now()}` : '' });
  };
  const explain = COMPANION.find((c) => c[0] === 'explain');
  return (
    <div class="ai-sheet">
      <h3>
        <Icon name="ai" size={18} /> AI — about this book, right where you are
      </h3>
      <div class="fp-signature ai-grid">
        <button onClick={() => ask('')}>
          <Icon name="ai" size={20} />
          Ask
        </button>
        <button onClick={() => ask(explain[3])}>
          <Icon name="bulb" size={20} />
          Explain this bit
        </button>
        <button onClick={() => (close(), transcriptCfg.set({ open: true, find: true }))}>
          <Icon name="search" size={20} />
          Find a moment
        </button>
        <button onClick={openXray}>
          <Icon name="xray" size={20} />
          X-Ray
        </button>
        <TalkButton book={book} />
        <SceneButton chip />
      </div>
      <form class="ai-ask" onSubmit={(e) => (e.preventDefault(), q.trim() && ask(q.trim()))}>
        <input value={q} onInput={(e) => setQ(e.currentTarget.value)} placeholder={`Ask anything about ${mainTitle(book.title || 'this book')}…`} enterkeyhint="send" />
      </form>
    </div>
  );
}

function Companion({ book }) {
  const [saving, setSaving] = useState(false);
  if (!book || book.source === 'pod') return null;
  const go = (question) => {
    if (!aiReady()) {
      toast(aiHint());
      return;
    }
    player.pause();
    nav.closeOverlay();
    nav.push('ask', { book, description: book.description || '', question, here: !!question, askId: question ? `${Date.now()}` : '' });
  };
  const remember = async () => {
    setSaving(true);
    player.addBookmark('Remembered idea');
    try {
      const card = await rememberHere(book);
      toast(`💾 Saved: ${card.text.slice(0, 90)}${card.text.length > 90 ? '…' : ''}`);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div class="fp-companion">
      <button class="comp-btn" onClick={() => go('')}>
        <Icon name="ai" size={19} />
        Ask
      </button>
      {COMPANION.map(([id, icon, label, q]) => (
        <button class="comp-btn" key={id} onClick={() => go(q)}>
          <Icon name={icon} size={19} />
          {label}
        </button>
      ))}
      <button class="comp-btn" disabled={saving} onClick={remember}>
        {saving ? <span class="spinner small" /> : <Icon name="pin" size={19} />}
        Remember
      </button>
      <WhisperRecord book={book} />
    </div>
  );
}

/**
 * 📖 Read along: this audiobook's ebook (linked, on the phone, saved or in its cloud folder) opens
 * at about where the narrator is, with Follow the audio on. Shown only when there is one.
 */
function ReadAlongChip({ book }) {
  const [eb, setEb] = useState(null);
  useEffect(() => {
    let alive = true;
    setEb(null);
    import('../lib/booktext.js')
      .then((m) => alive && setEb(m.ebookFor(book)))
      .catch(() => {});
    return () => (alive = false);
  }, [book.uid]);
  if (!eb) return null;
  return (
    <button
      class="chip-btn"
      aria-label="Read along in the ebook"
      onClick={() => {
        nav.closeOverlay();
        nav.push('reader', { book: eb, follow: true });
      }}
    >
      <Icon name="book" size={16} />
      <small>Read</small>
    </button>
  );
}
