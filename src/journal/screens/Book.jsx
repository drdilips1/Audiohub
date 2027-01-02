import { metaNow, lookup, metaFixes } from "../lib/meta.js";
import { catalogIdentity } from "../../lib/identity.js";
import { cantPlay } from "../../lib/playable.js";
import { preferredCopy, preferredFor, setPreferred, judge, workKey } from "../../lib/editions.js";
import { findOwned, localSrc as phoneSrc, SOURCES } from "../sources/index.js";
import { BgImage } from "../../components/bg-image.jsx";
import { Glow } from "../../components/glow.jsx";
import { BookBookmarks } from '../components/bookmarks.jsx';
import { useEffect, useRef, useState } from "preact/hooks";
import {
  Cover,
  SourceBadge,
  Row,
  toast,
} from "../components/common.jsx";
import { Icon } from "../../components/icons.jsx";
import {
  getDetails,
  findEditions,
  ia,
  hc,
  sourceOf,
} from "../sources/index.js";
import { library, progress, toggleLibrary, useStore } from "../../lib/store.js";
import { readLater, toggleReadLater } from "../lib/readlists.js";
import { namesIn } from "../lib/people.js";
import { BookSearch } from "../components/book-search.jsx";
import { DetailsTable } from "../components/book-details.jsx";
import { SplitSheet, CombineSheet } from "../components/remake-sheets.jsx";
import { canRemake, phoneTracks, madeBook, undoMade, phoneBook } from "../lib/madebooks.js";
import { BookTags } from "../../components/book-tags.jsx";
import { Publisher, useAudibleFacts } from "../components/publisher.jsx";
import { fmtDuration, fmtTime } from "../../lib/format.js";
import { finishLine } from "../../lib/stats.js";
import { ownDescription, tidyDescription } from "../../lib/describe.js";
import { lastOfWork, copyFor } from "../../lib/lastplayed.js";
import { nav, useBackClose } from "../lib/nav.js";
import { GENRES } from "../../screens/genres.js";
import { moodPick, discTab } from "../components/discover-tabs.jsx";
import { libView } from "./Library.jsx";
import { torboxLibrary, realdebridLibrary } from "../sources/debrid.js";
import * as qb from "../sources/qbit.js";
import { canSendToKindle, sendToKindle, shareEbook } from "../lib/kindle.js";
import { cloudReaderBook, savedEbooks } from "../lib/epub.js";
import { isComicBook } from "../../lib/comics.js";
import { openSearch } from "./Discover.jsx";
import { mainTitle, searchTitle, matches, surname } from "../../lib/match.js";
import { STARTERS } from "../lib/askbook.js";
import { SourceResults } from "../components/source-results.jsx";
import { UsenetResults } from "../components/usenet-results.jsx";
import { comicInfo, cvKey } from '../../lib/comicvine.js';
import { STORE, neutral } from "../../lib/edition.js";
import { FreeStreams } from "../components/free-streams.jsx";
import { NotInYourBooks } from "../components/not-in-your-books.jsx";
import { FixDetails } from "../components/fix-details.jsx";
import { Available, useWhere, copiesShown } from "../components/available.jsx";
import { SeriesCard } from "../components/series-card.jsx";
import { useRatings, useGoodreads } from "../lib/ratings.js";
import {
  myRatings,
  rateKey,
  rateBook,
} from "../lib/taste.js";
import { narrate, canNarrate } from "../sources/ttsbooks.js";
import { nativeReader } from "../../lib/tts.js";
import {
  downloads,
  canDownload,
  downloadBook,
  cancelDownload,
  removeDownload,
  fmtBytes,
} from "../lib/downloads.js";
import { sourceAddons } from "../sources/sourceaddons.js";
import * as player from "../lib/player.js";
import { sameWork } from "../lib/works.js";
import { usePlayerBasics, useCoverColor } from "../components/player-ui.jsx";
import { RelatedRows } from "../components/related.jsx";
import { openExternal } from "../sources/summaries.js";
import { shareBook } from "../lib/sharebook.js";
import { HonourChips } from "../components/honours.jsx";
import { useStoryShots, chooseStoryShots } from "../sources/storyshots.js";
import { absUploads } from "../lib/absupload.js";
import { burst } from "../../lib/motion.js";
import { DownloadIcon } from "../../components/motion-icons.jsx";

// Books you already have (cloud, server, addons) can still show other copies from source addons.
const OTHER_SOURCES = new Set(["tb", "rd", "abs", "addon"]);

/** "Send to Audiobookshelf" under way (or failed) for this book. */
function AbsSending({ uid }) {
  const u = useStore(absUploads)[uid];
  if (!u || (u.status === 'done' && Date.now() - (u.at || 0) > 6 * 3600e3)) return null;
  const text =
    u.status === 'downloading' ? 'Sending to Audiobookshelf: downloading to the phone first…'
    : u.status === 'uploading' ? `Sending to Audiobookshelf: uploading ${Math.round((u.pct || 0) * 100)}%`
    : u.status === 'done' ? `On your Audiobookshelf${u.library ? ` (${u.library})` : ''} ✓`
    : `Couldn't send to Audiobookshelf: ${u.error || 'unknown error'}`;
  return <p class={'book-finish' + (u.status === 'error' ? ' bad' : '')}>{text}</p>;
}

/** Comics, with a Comic Vine key: publisher · year · issues, and its summary when the page has none. */
function ComicVineInfo({ book, hasText }) {
  const [info, setInfo] = useState(null);
  useEffect(() => {
    if (!cvKey()) return;
    let alive = true;
    comicInfo(book.title).then((i) => alive && setInfo(i), () => {});
    return () => (alive = false);
  }, [book.title]);
  if (!info) return null;
  return (
    <div class="cv-info pad">
      <small class="muted">
        {[info.publisher, info.year && `since ${info.year}`, info.issues && `${info.issues} issues`].filter(Boolean).join(' · ')}
        {info.link && (
          <>
            {' · '}
            <a href={info.link} target="_blank" rel="noopener noreferrer">
              Comic Vine
            </a>
          </>
        )}
      </small>
      {!hasText && info.summary && <p>{info.summary}</p>}
    </div>
  );
}

export function Book({ book: initial, surprise: fromDice }) {
  const [rolling, setRolling] = useState(false);
  const [book, setBook] = useState(initial);
  const [loading, setLoading] = useState(true);
  // A source that doesn't answer (your server off) mustn't hold the page: after 6 s everything
  // below shows anyway — sources, related books — while it keeps trying (owner, 28 Dec).
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!loading) return;
    const t = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(t);
  }, [initial.uid, loading]);
  // Sources and related books wait at most 1.5 s for the details (owner, 1 Jan: they waited for the
  // cover, "too laggy"); a catalogue book needs no details to search them, so they start at once.
  const [soon, setSoon] = useState(false);
  useEffect(() => {
    setSoon(false);
    const t = setTimeout(() => setSoon(true), 1500);
    return () => clearTimeout(t);
  }, [initial.uid]);
  const settled = !loading || slow || soon || initial.kind === "discover";
  const [error, setError] = useState(null);
  const [, setExpanded] = useState(false);
  // About and Book details fold away beside the publisher's name; Sources start open (owner, 28 Dec).
  const [fold, setFold] = useState("");
  const [srcOpen, setSrcOpen] = useState(true);
  const [srcCount, setSrcCount] = useState("");
  // A book from your server / cloud / phone under its catalogue name, for ratings, the
  // description, Ask and source matches — as the same book opened from Discover has them.
  const [meta, setMeta] = useState(() => metaNow(initial));
  useEffect(() => {
    let alive = true;
    if (["abs", "tb", "rd", "loc", "ad", "pm", "dl", "addon"].includes(initial.source) && initial.kind !== "text")
      lookup(initial).then((m) => alive && m && setMeta(m), () => {});
    return () => (alive = false);
  }, [initial.uid]);
  const ident = catalogIdentity(book, meta);
  const gr = useGoodreads(initial.comic ? null : ident);
  // Free copies and your other copies for a library book too (Discover books get them above).
  useEffect(() => {
    if (initial.kind === "discover" || ident === book) return;
    let alive = true;
    findEditions(ident, (p) => alive && setEditions(p)).then((e) => alive && setEditions(e), () => {});
    return () => (alive = false);
  }, [initial.uid, ident.title]);
  const [editions, setEditions] = useState(null);
  const allProgress = useStore(progress);
  const ps = usePlayerBasics();
  // Audible's narrator and studio, for copies that don't know them (a phone M4B).
  const facts = useAudibleFacts(ident);
  const narrator = book.narrator || facts.narrator;
  const [filesOpen, setFilesOpen] = useState(false);
  // The cover shown at once (owner, 1 Jan: the page sat on the typed title): the one the card had, or a found one.
  const color = useCoverColor(book.cover ? book : initial);
  const isCurrent = ps.book?.uid === book.uid;
  // Another copy of this book playing (TorBox while you look at the Audible page): the big
  // button is Pause / Play for it, not "Resume" (user, 29 Nov).
  const playingThis = isCurrent || (!!ps.book && sameWork(ps.book, book));
  const [hcStatus, setHcStatus] = useState(null);
  const [listenBusy, setListenBusy] = useState(false);
  const [showParts, setShowParts] = useState(null);
  const [qbBusy, setQbBusy] = useState(false);
  const [kindleBusy, setKindleBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [tool, setTool] = useState(null); // search | split | combine (from the ⋯ menu)
  useStore(qb.qbitSent);
  const dl = useStore(downloads)[initial.uid];

  useEffect(() => {
    let alive = true;
    setLoading(true);
    getDetails(initial)
      .then((d) => {
        if (!alive) return;
        setBook(d);
        // Fetch the audio link now, so Play starts at once.
        if (d.kind === "audio") player.getState().book?.uid !== d.uid ? player.prepare(d) : player.prefetch(d); // the paused book: warm it up
      })
      .catch((e) => {
        if (!alive) return;
        // The copy is gone (deleted from the phone's folder, removed from or dropped by TorBox /
        // Real-Debrid): not an error to show — the page becomes a normal book page with the places
        // you can get it again (sources, your cloud, free copies).
        if (e.gone) {
          setBook({ ...initial, kind: "discover", goneFrom: initial.source });
          findEditions(initial, (p) => alive && setEditions(p)).then((x) => alive && setEditions(x));
        } else setError(e.message);
      })
      .finally(() => alive && setLoading(false));
    // A comic: its sources below are the editions (no audiobook servers or cloud for comics).
    if (initial.kind === "discover" && initial.comic) setEditions({ server: [], cloud: [], addons: [], audio: [], text: [], searched: [] });
    else if (initial.kind === "discover")
      findEditions(initial, (p) => alive && setEditions(p)).then((e) => alive && setEditions(e));
    if (hc.connected())
      hc.knownStatus(initial)
        .then((st) => alive && setHcStatus(st || 0))
        .catch(() => alive && setHcStatus(0));
    return () => (alive = false);
  }, [initial.uid]);

  // A book of yours (phone, server, cloud) that is plainly a catalogue book: its page shows the
  // catalogue's details too — real author, narrator, description, year, genres, series, rating —
  // like the same book opened from Discover (user, 1 Dec: "Hero" by "The Secret" from Library).
  const merged = useRef("");
  useEffect(() => {
    if (!meta || loading || merged.current === initial.uid) return;
    const id = catalogIdentity(book, meta);
    if (id === book) return;
    merged.current = initial.uid;
    setBook((b) => ({
      ...b,
      title: id.title,
      author: id.author,
      narrator: b.narrator || meta.narrator || "",
      description: b.description || meta.description || "",
      year: b.year || meta.year || "",
      genres: b.genres?.length ? b.genres : meta.genres || [],
      series: b.series || meta.series || "",
      publisher: b.publisher || meta.publisher || "",
      metaSource: b.metaSource || meta.source || "",
      asin: b.asin || meta.asin,
      rating: b.rating || meta.rating || 0,
      ratings: b.ratings || meta.ratings || 0,
    }));
  }, [meta, loading, initial.uid]);

  // Details you edited by hand (⋯ → Edit title, author, narrator): shown at once.
  useEffect(
    () =>
      metaFixes.subscribe((all) => {
        const f = all?.[initial.uid];
        if (f?.edited) setBook((b) => ({ ...b, title: f.title || b.title, author: f.author ?? b.author, narrator: f.narrator ?? b.narrator, series: f.series ?? b.series, year: f.year || b.year }));
      }),
    [initial.uid],
  );
  // Another place this book is (phone, cloud…) besides your server: Listen plays it when the server is off.
  // Where Sources show at all (the cases that showed them further down before).
  const srcHere =
    sourceAddons().length > 0 &&
    settled &&
    (book.kind === "discover" || book.kind === "text" || (book.kind === "audio" && (OTHER_SOURCES.has(book.source) || ((error || slow) && book.source !== "pod" && book.source !== "sum"))));
  const where = useWhere(initial.uid);
  const otherCopy = where.some((w) => !/server|audiobookshelf/i.test(w));
  const listen = (opts) => {
    if (playingThis && !opts) return player.toggle();
    nav.openOverlay("player");
    // This copy's details didn't load: asked once more, and if it still won't open, the player
    // plays another copy of the book (never a red "Can't play" while other copies are there).
    // Your server still being asked (it may be off): the player tries it, and plays another copy if it won't answer.
    if (error || (loading && !book.tracks && initial.source === "abs")) return player.openAndPlay(initial, getDetails, opts);
    // The copy you chose to play first (Your copies): that one, exactly.
    const pref = preferredFor(book);
    if (pref && pref.uid !== book.uid)
      return getDetails(pref)
        .then((d) => player.playBook(d, { ...(opts || {}), exact: true }))
        .catch(() => player.playBook(book, opts));
    player.playBook(book, pref?.uid === book.uid ? { ...(opts || {}), exact: true } : opts);
  };
  const canListen = book.kind === "audio";
  // Ebook files in your TorBox / Real-Debrid: EPUB opens in the reader.
  const cloudEbooks = book.ebooks || [];
  const cloudEpub = cloudEbooks.find((e) => e.format === "EPUB");
  const readBook = cloudEpub ? cloudReaderBook(book, cloudEpub) : book;
  // Phone ebooks, saved ones and direct links open in the reader too (Read, never Play).
  const canRead = book.kind === "text" && (book.readUrl || cloudEpub || book.ebookUrl || /#ebook$/.test(book.uid));
  // A comic is pictures: no Listen (read aloud) and no questions about its text.
  const comic = isComicBook(book, savedEbooks.get());
  // The copy that's loaded in the player (another source of this book): its place and time left.
  const prog = canRead ? allProgress[readBook.uid] : (playingThis && !isCurrent && allProgress[ps.book.uid]) || allProgress[initial.uid];
  const tracks = book.tracks || [];
  const partsOpen = showParts ?? false;
  const pct = prog ? Math.round((prog.percent || 0) * 100) : 0;
  const authorKey = (book.author || "").split(",")[0].trim();
  // What Sources search with: a cloud / phone file's tidy title and author (found or picked —
  // "The Selfish Gene Unabridged 2_005" with no author is "The Selfish Gene", Richard Dawkins),
  // so its results aren't all "loose matches".
  const found = metaNow(book) || metaNow(initial) || meta;
  const coverBook = book.cover ? book : { ...book, cover: initial.cover || found?.cover || "" };
  const fileNamed = ["tb", "rd", "loc", "addon"].includes(book.source);
  const srcTitle = searchTitle(ident !== book ? ident.title : (found?.fixed || fileNamed) && found?.title ? found.title : book.title);
  const srcAuthor = ((found?.fixed || !book.author) && found?.author ? found.author : book.author || "").split(",")[0].trim();

  return (
    <div class="screen book" style={color ? { "--dyn": color } : null}>
      <Glow book={coverBook} class="page-glow" />
      <div class="book-hero">
        <div class="book-hero-bg">
          {coverBook.cover && <BgImage url={coverBook.cover} />}
        </div>
        <header class="topbar transparent">
          <button
            class="icon-btn glass"
            onClick={() => nav.back()}
            aria-label="Back"
          >
            <Icon name="back" />
          </button>
          <span />
          <div class="topbar-right">
            {/* Opened by the dice: roll again right here. */}
            {fromDice && (
              <button
                class="icon-btn glass dice-again"
                aria-label="Another pick"
                title="Another pick"
                disabled={rolling}
                onClick={() => {
                  setRolling(true);
                  import("../components/discover-tabs.jsx")
                    .then((m) => m.surprise(true))
                    .finally(() => setRolling(false));
                }}
              >
                {rolling ? <span class="spinner small" /> : "🎲"}
              </button>
            )}
            {book.source !== "pod" && (
              <button
                class="icon-btn glass"
                aria-label="More"
                onClick={() => setMenu(true)}
              >
                <Icon name="more" stroke={3.2} />
              </button>
            )}
          </div>
        </header>
        <div class="book-hero-content">
          <Cover book={coverBook} class="book-cover" eager hq />
          <h1>{splitTitle(book).main}</h1>
          {splitTitle(book).sub && <p class="book-sub">{splitTitle(book).sub}</p>}
          <HeroFacts book={book} rate={ident} tracks={tracks} />
          <HonourChips book={book} />
          {/* One line for who wrote it, who reads it and the publisher (owner, 28 Dec: the hero was crowded). */}
          {(book.author || narrator) && (
            <p class="bk-people">
              {book.author && (
                <span class="bk-who" title="Author">
                  <Icon name="user" size={13} /> <PeopleLinks names={book.author} role="author" />
                </span>
              )}
              {narrator && (
                <span class="bk-who" title="Narrator">
                  <Icon name="mic" size={13} /> <PeopleLinks names={narrator} role="narrator" />
                </span>
              )}
              {book.source !== "pod" && book.source !== "sum" && <Publisher book={book} facts={facts} />}
            </p>
          )}
          {/* One row of round buttons: love, like, not for me, read later, About, Details. */}
          <HeroPills book={book} narrator={narrator} fold={fold} setFold={setFold} />
          <WhereBadges book={book} />
          {!loading &&
            !book.cover &&
            book.source !== "pod" &&
            book.source !== "sum" && (
              <FixDetails
                book={book}
                onFixed={(f) => setBook((b) => ({ ...b, ...f }))}
              />
            )}
        </div>
      </div>

      <div class="book-body">
      {/* About / Book details, opened from beside the publisher's name: right at the top. */}
      {fold === "about" && (
        <Description text={bestDescription(ownDescription(book, found), gr?.description)} expanded={true} setExpanded={setExpanded} gr={gr}>
          {/* Its questions (What's it about? · 5 key ideas …) live inside About (owner, 28 Dec). */}
          {book.source !== "sum" && book.source !== "pod" && !comic && (
            <AskCard
              book={book}
              description={bestDescription(ownDescription(book, found), gr?.description)}
              genres={(gr?.genres || []).map((g) => g.name)}
              tags={!gr?.genres?.length ? (book.subjects || []).slice(0, 8) : []}
            />
          )}
        </Description>
      )}
      {fold === "details" && book.source !== "pod" && book.source !== "sum" && <BookInfo book={book} meta={found} facts={facts} tracks={tracks} />}
      {book.source !== "pod" && book.source !== "sum" && (
        <Available book={book} editions={editions} />
      )}
      {/* Your copies: right under the places it's available, small tiles in the same row style. */}
      {canListen && <CopiesCheck book={book} />}
      {/* The series right under your copies, where it always was (user, 28 Nov). */}
      {book.source !== "pod" && book.source !== "sum" && <SeriesCard book={book} />}
      {/* Server not answering: say so once, and the rest of the page is there anyway. */}
      {loading && slow && initial.source === "abs" && (
        <p class="muted pad">{otherCopy ? "Your server isn't answering — Listen plays your other copy." : "Your server isn't answering. Other places to get it are below."}</p>
      )}
      <div class="book-actions">
        {canListen && (
          <button
            class="btn primary big"
            disabled={loading && !book.tracks && initial.source !== "abs"}
            onClick={() => listen()}
          >
            {loading && !slow && !isCurrent ? (
              <span class="spinner" />
            ) : (
              <Icon
                name={playingThis && ps.playing ? "pause" : "play"}
                size={18}
              />
            )}
            {playingThis && ps.playing
              ? "Pause"
              : pct > 0 && !prog.finished
                ? prog.total > 0
                  ? `Resume · ${fmtDuration(Math.max(0, prog.total - (prog.global || 0)))} left`
                  : `Resume · ${pct}%`
                : "Listen now"}
          </button>
        )}
        {canRead && (
          <button
            class="btn primary big"
            onClick={() => nav.push("reader", { book: readBook })}
          >
            <Icon name="book" size={18} />{" "}
            {pct > 0 ? `Continue · ${pct}%` : "Read"}
          </button>
        )}
        {canRead && !comic && (
          <button
            class="btn secondary big"
            disabled={listenBusy}
            onClick={async () => {
              // Android: the native engine reads in the reader (keeps going screen-off);
              // elsewhere, without a voice set up, read along in the browser.
              if (nativeReader || !canNarrate())
                return nav.push("reader", { book: readBook, readAloud: true });
              setListenBusy(true);
              try {
                const audio = await narrate(readBook);
                nav.openOverlay("player");
                player.playBook(audio);
              } catch (e) {
                toast(e.message);
              } finally {
                setListenBusy(false);
              }
            }}
          >
            {listenBusy ? (
              <span class="spinner" />
            ) : (
              <Icon name="headphones" size={18} />
            )}{" "}
            Listen
          </button>
        )}
        {/* Quiet squares beside the main button: save to phone, your library, Kindle. */}
        {canListen && canDownload && book.source !== "tts" && book.source !== "loc" && (
          <button
            class={"btn secondary big sq" + (dl?.status === "done" ? " ok" : "")}
            aria-label={dl?.status === "done" ? "On this phone — remove" : dl?.status === "downloading" ? "Stop downloading" : "Download to this phone"}
            disabled={!dl && loading && !book.tracks && !book.resolveTracks}
            onClick={() => {
              if (dl?.status === "done") return confirm("Remove the download from this phone?") && removeDownload(book.uid).then(() => toast("Download removed"));
              if (dl?.status === "downloading") return confirm("Stop downloading?") && cancelDownload(book.uid);
              downloadBook(book, { resume: !!dl })
                .then(() => downloads.get()[book.uid]?.status === "done" && toast("Downloaded — plays offline now"))
                .catch((e) => e.message !== "cancelled" && toast(e.message));
            }}
          >
            <DownloadIcon dl={dl} size={20} />
          </button>
        )}
        {canSendToKindle(book) && (
          <button
            class="btn secondary big sq"
            aria-label="Send to Kindle"
            disabled={kindleBusy}
            onClick={async () => {
              setKindleBusy(true);
              try {
                await sendToKindle(book);
              } catch (e) {
                toast(e.message);
              } finally {
                setKindleBusy(false);
              }
            }}
          >
            {kindleBusy ? <span class="spinner small" /> : <Icon name="upload" size={20} />}
          </button>
        )}
      </div>
      {/* Sources where "Where to get it" was: open, tap the row to fold (owner, 28 Dec). */}
      {srcHere && (
        <section class={"src-fold" + (srcOpen ? " open" : "")}>
          <button class="src-fold-head" aria-expanded={srcOpen} onClick={() => setSrcOpen(!srcOpen)}>
            <span>
              <b>All copies</b>
              <small>{!srcCount ? "" : srcCount === "nothing found" ? "Nothing found in your services and addons" : `${srcCount}${srcOpen ? " · best first" : " · tap to see them"}`}</small>
            </span>
            <i aria-hidden="true">{srcOpen ? "▴" : "▾"}</i>
          </button>
          <div class="src-fold-body" hidden={!srcOpen}>
            <SourceResults title={srcTitle} author={srcAuthor} book={book} onCounts={setSrcCount} kindExtra={<StoryShotsChip book={book} compact />} compact />
          </div>
        </section>
      )}
      {/* Downloading: how far it is (the square beside Play starts and stops it). */}
      {dl?.status === "downloading" && (
        <div class="book-dl">
          <span>
            Saving to this phone · part {Math.min((dl.done || 0) + 1, dl.total || 1)} of {dl.total || "…"}
            {dl.currentTotal > 0 ? ` · ${Math.round((dl.current / dl.currentTotal) * 100)}%` : ""}
          </span>
          <span class="progress-bar">
            <span style={{ width: `${dl.total ? (((dl.done || 0) + (dl.currentTotal ? dl.current / dl.currentTotal : 0)) / dl.total) * 100 : 2}%` }} />
          </span>
        </div>
      )}
      {(dl?.status === "error" || dl?.status === "paused") && (
        <p class="book-dl-note">
          {dl.status === "error" ? dl.error || "The download stopped" : `${dl.done || 0} of ${dl.total || "?"} parts saved`} — tap <Icon name="download" size={13} /> to {dl.status === "error" ? "try again" : "carry on"}
        </p>
      )}
      {/* Where you are, in one place under Resume: the bar, then one line (before: a line, the
          bar and "Started 4 days ago…" were split around the file list). */}
      {pct > 0 && (
        <div class="book-prog">
          <div class="progress-bar book-progress">
            <div style={{ width: pct + "%" }} />
          </div>
          <small>
            <b>{prog.finished ? "Finished" : `${pct}% ${canRead ? "read" : "listened"}`}</b>
            {!prog.finished && !canRead && finishLine(initial.uid) ? ` · ${finishLine(initial.uid).replace(/^S/, "s")}` : ""}
          </small>
        </div>
      )}
      {book.partsCheck && <BookCheck check={book.partsCheck} />}
      {book.goneFrom && (
        <p class="muted pad">
          {book.goneFrom === "loc" ? "The copy that was on this phone is gone (deleted from its folder)." : book.goneFrom === "tb" ? neutral("This copy is no longer in your TorBox (removed, or TorBox let it expire).") : book.goneFrom === "rd" ? neutral("This copy is no longer in your Real-Debrid.") : "This copy is no longer there."} Get it again from the places below.
        </p>
      )}
      <AbsSending uid={initial.uid} />

      {/* Your server off: nothing to say when another copy plays instead (Listen uses it); only-on-server, one line. */}
      {error &&
        (book.source === 'abs' ? (
          !otherCopy && <p class="err pad">Your server isn't available right now.</p>
        ) : (
          <p class="err pad">Couldn't load details: {neutral(error)}</p>
        ))}

      {comic && <ComicVineInfo book={book} hasText={!!bestDescription(ownDescription(book, found), gr?.description)} />}

      {/* The people (round photos) and the book's details, under About. */}
      {/* The round-photo people row repeated the names at the top ("By / Read by"; user, 1 Dec): gone. */}

      {/* Files, home server and the summary side by side in one row of tiles (before: three
          different-looking rows between Resume and your place). */}
      <div class="book-tiles">
        {(tracks.length > 0 || cloudEbooks.length > 0) && (
          <button class={"tool" + (filesOpen ? " on" : "")} onClick={() => setFilesOpen(!filesOpen)}>
            <span class="tool-icon">
              <Icon name="headphones" size={18} />
            </span>
            <span class="tool-text">
              <b>Files</b>
              <small>{filesLine(tracks, cloudEbooks)}</small>
            </span>
          </button>
        )}
        {book.hash && (book.source === "tb" || book.source === "rd") && qb.available && (
          <button
                  class={"tool" + (qb.wasSent(book.hash) ? " done" : "")}
                  disabled={qbBusy}
                  onClick={async () => {
                    if (!qb.configured())
                      return toast(
                        "Set up your home server first (Settings → Home server)",
                      );
                    if (
                      qb.wasSent(book.hash) &&
                      !confirm("Already sent to your home server. Send it again?")
                    )
                      return;
                    const have =
                      !qb.wasSent(book.hash) &&
                      (await qb.onServer(book).catch(() => "down"));
                    if (
                      have === "down" &&
                      !confirm(
                        "Couldn't reach your Audiobookshelf to check whether you already have this. Send it home anyway?",
                      )
                    )
                      return;
                    if (
                      have &&
                      have !== "down" &&
                      !confirm(
                        `Your Audiobookshelf already has “${have.title}”. Send it home again anyway?`,
                      )
                    )
                      return;
                    setQbBusy(true);
                    try {
                      toast(await qb.send(book));
                    } catch (e) {
                      toast(e.message);
                    } finally {
                      setQbBusy(false);
                    }
                  }}
                >
                  <span class="tool-icon">
                    {qbBusy ? (
                      <span class="spinner small" />
                    ) : (
                      <Icon
                        name={qb.wasSent(book.hash) ? "check" : "server"}
                        size={18}
                      />
                    )}
                  </span>
                  <span class="tool-text">
                    <b>Home server</b>
                    <small>
                      {qb.wasSent(book.hash)
                        ? "Sent · tap to resend"
                        : "Send to qBittorrent"}
                    </small>
                  </span>
                </button>
        )}
        {!srcHere && <StoryShotsLink book={book} />}
      </div>
      {filesOpen && (
        <>
      {/* The audio files, then the ebook files — the same kind of row, together near the top. */}
      {tracks.length > 0 && (
        <section class="pad cloud-ebooks audio-files">
          <h3 class="section-label">
            <Icon name="headphones" size={16} /> {tracks.length} audio {tracks.length === 1 ? "file" : "files"}
          </h3>
          {tracks.map((t, i) => {
            // Many files: folded to the one you're on; "Show all" lists them.
            const here = isCurrent ? ps.index : prog?.track || 0;
            if (!partsOpen && tracks.length > 5 && i !== here) return null;
            const active = isCurrent && ps.index === i;
            const done = prog && (prog.track > i || prog.finished);
            const ext = (/\.([a-z0-9]{2,4})(?:$|\?)/i.exec(t.title || t.url || "")?.[1] || book.format || "Audio").toUpperCase();
            return (
              <button class={"cloud-ebook audio-file" + (active ? " active" : "") + (done ? " done" : "")} onClick={() => listen({ index: i, time: 0 })}>
                <span class="fmt-chip">
                  {active && ps.playing ? (
                    <span class="eq on">
                      <i />
                      <i />
                      <i />
                    </span>
                  ) : done ? (
                    <Icon name="check" size={12} />
                  ) : tracks.length > 1 ? (
                    i + 1
                  ) : (
                    ext
                  )}
                </span>
                <div class="cloud-ebook-name">
                  <b>{t.title}</b>
                  {(t.duration > 0 || t.size > 1e5) && <small>{[t.duration > 0 && fmtTime(t.duration), t.size > 1e5 && fmtBytes(t.size)].filter(Boolean).join(" · ")}</small>}
                </div>
                <Icon name="play" size={16} />
              </button>
            );
          })}
          {tracks.length > 5 && (
            <button class="link-btn" onClick={() => setShowParts(!partsOpen)}>
              {partsOpen ? "Show fewer" : `Show all ${tracks.length} files`}
            </button>
          )}
        </section>
      )}
      {cloudEbooks.length > 0 && (
        <CloudEbooks book={book} files={cloudEbooks} />
      )}
        </>
      )}
      {/* On screen (owner, 31 Dec): films and series of this book, played in the app — up here, not at the bottom. */}
      {book.source !== "pod" && book.source !== "sum" && !book.comic && <OnScreen book={book} />}
      {book.kind === "discover" && editions && !editions.pending && !srcHere && (
        <section class="pad" id="where-to-get">
          <h3 class="section-label">{book.comic ? "Where to read it" : "Where to listen or read"}</h3>
          {!editions ? (
            <p class="muted">
              Searching your server, cloud, addons and free sources…
            </p>
          ) : ["server", "cloud", "addons", "audio", "text"].every(
              (k) => !editions[k].length,
            ) && !sourceAddons().length ? (
            STORE ? (
              <NotInYourBooks title={mainTitle(book.title)} author={book.author || ""} />
            ) : (
            <>
              <p class="muted">
                Not found{editions.searched.length ? ` in ${editions.searched.join(", ")}` : ""}. Your TorBox and
                Real-Debrid search only covers files already in your account, so
                add the book there first (Settings → TorBox → add a magnet or
                link) or install an addon that searches for it.
              </p>
              <button
                class="btn ghost-wide"
                onClick={() => openSearch(mainTitle(book.title))}
              >
                <Icon name="search" size={16} /> Search everything for “
                {mainTitle(book.title)}”
              </button>
            </>
            )
          ) : null}
        </section>
      )}
      {((book.kind === "audio" && (OTHER_SOURCES.has(book.source) || (error && book.source !== "pod" && book.source !== "sum"))) ||
        book.kind === "text") &&
        sourceAddons().length > 0 &&
        settled && !srcHere && (
          <section class="pad">
            <SourceResults
              title={srcTitle}
              author={srcAuthor}
              book={book}
            />
          </section>
        )}
      {/* Free to stream without any addons installed (with addons it's inside Sources). */}
      {!STORE && !srcHere && settled && sourceAddons().length === 0 && !book.comic && book.kind !== "text" && book.source !== "pod" && book.source !== "sum" && srcTitle && (
        <section class="pad">
          <FreeStreams title={srcTitle} author={srcAuthor} />
        </section>
      )}
      {/* Usenet: Easynews and your indexers (Settings → Usenet). */}
      {!STORE && (book.kind === "discover" || book.kind === "text" || (book.kind === "audio" && OTHER_SOURCES.has(book.source))) && settled && !book.comic && (
        <section class="pad">
          <UsenetResults title={srcTitle} author={srcAuthor} book={book} />
        </section>
      )}
      {editions?.audio?.length > 0 && (
        <Row
          title="Free audiobooks"
          subtitle="LibriVox / Internet Archive"
          icon="headphones"
          items={editions.audio}
        />
      )}
      {editions?.text?.length > 0 && (
        <Row
          title="Free ebooks"
          subtitle="Project Gutenberg"
          icon="book"
          items={editions.text}
        />
      )}

      <BookBookmarks book={book} />


      {authorKey && sourceOf(book.uid) === "ia" && (
        <Row
          title={`More from ${authorKey}`}
          icon="sparkle"
          load={() =>
            ia
              .query(`creator:("${authorKey.replace(/"/g, "")}")`, { rows: 15 })
              .then((r) => r.filter((b) => b.uid !== book.uid))
          }
          deps={[book.uid, authorKey]}
        />
      )}
      {settled && <RelatedRows book={book} />}
      <div class="footer-space" />
      </div>
      {menu && (
        <BookMenu
          book={book}
          onClose={() => setMenu(false)}
          onFixed={(f) => setBook((b) => ({ ...b, ...f }))}
          hcStatus={hcStatus}
          setHcStatus={setHcStatus}
          onTool={(t) => (setMenu(false), setTool(t))}
        />
      )}
      {tool === "search" && (
        <div class="sheet-backdrop" onClick={() => setTool(null)}>
          <div class="sheet" onClick={(e) => e.stopPropagation()}>
            <div class="sheet-handle" />
            <SearchSheet book={book} close={() => setTool(null)} />
          </div>
        </div>
      )}
      {tool === "split" && <SplitSheet book={book} onClose={() => setTool(null)} />}
      {tool === "combine" && <CombineSheet book={book} onClose={() => setTool(null)} />}
    </div>
  );
}

/** The same summary as a small chip beside Audio / Ebook in Sources. */
function StoryShotsChip({ book }) {
  const ss = useStoryShots(book, { always: true });
  if (!ss) return null;
  return (
    <button class="ss-chip" onClick={() => chooseStoryShots(book, ss)} title="StoryShots summary">
      <span class="ss-ic">S</span> {ss.ep ? "Summary" : "Text summary"}
    </button>
  );
}

/** "Audio summary on StoryShots", when they have one: opens it in their app. */
function StoryShotsLink({ book }) {
  const ss = useStoryShots(book, { always: true });
  if (!ss) return null;
  return (
    <button class="tool ss-tile" onClick={() => chooseStoryShots(book, ss)}>
      <span class="tool-icon ss-ic">S</span>
      <span class="tool-text">
        <b>Summary</b>
        <small>{ss.ep ? "Audio · StoryShots" : "Text · StoryShots"}</small>
      </span>
    </button>
  );
}

/** "1 audio file · 3.0 GB", "14 audio files · 2 ebooks" — what the Files tile opens. */
function filesLine(tracks, ebooks) {
  const size = tracks.reduce((n, t) => n + (t.size || 0), 0);
  const parts = [];
  if (tracks.length) parts.push(`${tracks.length} ${tracks.length === 1 ? "file" : "files"}`);
  if (size > 1e5) parts.push(fmtBytes(size));
  if (ebooks.length) parts.push(`${ebooks.length} ebook${ebooks.length === 1 ? "" : "s"}`);
  return parts.join(" · ");
}

/** Ebook files in the user's TorBox / Real-Debrid item. */
function CloudEbooks({ book, files }) {
  const [busy, setBusy] = useState("");
  const share = async (f, i) => {
    setBusy("s" + i);
    try {
      await shareEbook(f, book);
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy("");
    }
  };
  return (
    <section class="pad cloud-ebooks">
      <h3 class="section-label">
        <Icon name="book" size={16} /> Ebook files
      </h3>
      {files.map((f, i) => (
        <div class="cloud-ebook">
          <span class="fmt-chip">{f.format}</span>
          <div class="cloud-ebook-name">
            <b>{f.name}</b>
            {f.size > 1e5 && <small>{fmtBytes(f.size)}</small>}
          </div>
          {(f.format === "EPUB" || f.format === "PDF") && (
            <button
              class="pill small"
              onClick={() =>
                nav.push("reader", { book: cloudReaderBook(book, f) })
              }
            >
              Read
            </button>
          )}
          <button
            class="pill small ghost"
            disabled={busy === "s" + i}
            onClick={() => share(f, i)}
            aria-label="Send to Kindle or open in another app"
          >
            {busy === "s" + i ? (
              <span class="spinner small" />
            ) : (
              <Icon name="upload" size={14} />
            )}{" "}
            Kindle / app
          </button>
        </div>
      ))}
      <p class="muted small">
        "Kindle / app" opens Android's share menu: pick Kindle to send it there,
        or any reader app (Play Books, ReadEra, Moon+).
      </p>
    </section>
  );
}

const fmtK = (n) =>
  n >= 1e6
    ? (n / 1e6).toFixed(1) + "M"
    : n >= 1000
      ? (n / 1000).toFixed(n >= 1e4 ? 0 : 1) + "k"
      : String(n);

/** Ratings across services and awards, as a row of badges: "4.6 (1.2k)"; tap one for its reviews. */
/** Rating · length · year in one strip, Apple Books style. Tap the rating for reviews. */
/**
 * Your copies of this book, side by side: where, narrator, length, format — each compared with
 * the full audiobook's length (Audible): FULL, ABRIDGED?, MAYBE INCOMPLETE, OTHER NARRATOR.
 * Tap the circle to choose the copy Play uses. Shown when there's more than one, or one is short.
 */
function CopiesCheck({ book }) {
  const local = useStore(phoneSrc.localCfg);
  const allProg = useStore(progress);
  const prefs = useStore(preferredCopy);
  const [owned, setOwned] = useState(null);
  const [full, setFull] = useState(null);
  useEffect(() => {
    let alive = true;
    setOwned(null);
    setFull(null);
    findOwned(book).then((o) => alive && setOwned(o), () => alive && setOwned({ server: [], cloud: [] }));
    lookup(book).then((m) => alive && setFull(m && m.runtime > 0 ? m : null), () => {});
    return () => (alive = false);
  }, [book.uid]);
  const t = mainTitle(book.title || "");
  const sn = surname(book.author || "");
  const same = (b) => b && b.kind !== "text" && matches(t, `${b.title || ""} ${b.rawName || ""}`) && (!sn || !b.author || surname(b.author) === sn);
  const seen = new Set();
  const copies = [book, ...(local.books || []).filter(same), ...(owned?.server || []).filter(same), ...(owned?.cloud || []).filter(same)].filter((c) => c?.uid && !seen.has(c.uid) && seen.add(c.uid));
  const judged = copies.map((c) => ({ c, j: judge(c, full) }));
  const short = judged.some(({ j }) => j.tag === "abridged" || j.tag === "incomplete");
  // Your copies now sit in Available with Listen and a ready dot (owner, 28 Dec); this list stays
  // only to warn about a shortened copy.
  const showing = short;
  useEffect(() => {
    copiesShown.set(showing ? book.uid : "");
    return () => copiesShown.get() === book.uid && copiesShown.set("");
  }, [book.uid, showing]);
  const [more, setMore] = useState(false);
  if (!showing) return null;
  const pref = prefs[workKey(book)]?.uid || "";
  // The copy you played last, lit — so you carry on there (see also Available).
  const last = lastOfWork(allProg, (b, uid) => uid === book.uid || matches(t, b.title || ""));
  const lastUid = last ? copyFor(copies.map((c) => c.uid), last.uid) : null;
  const WHERE = { loc: "On this phone", abs: "Audiobookshelf", tb: neutral("TorBox"), rd: neutral("Real-Debrid"), url: "Link" };
  const TAG = { full: ["FULL", "ok"], abridged: ["ABRIDGED?", "warn"], incomplete: ["MAYBE INCOMPLETE", "bad"] };
  const hm = (s) => fmtDuration(s);
  const isChosen = (c, k) => (pref ? pref === c.uid : k === 0);
  // One card per place: the chosen / last-played copy first, then one of each place; a second copy
  // in the same place (two on your server) waits under "Show more" with "2 copies" on the first.
  const ranked = judged.map((x, k) => ({ ...x, chosen: isChosen(x.c, k) }));
  const top = (x) => (x.chosen ? 0 : x.c.uid === lastUid ? 1 : 2);
  ranked.sort((a, b2) => top(a) - top(b2));
  const firstOf = new Map();
  const main = [];
  const extra = [];
  for (const x of ranked) {
    const where = x.c.source === "addon" || !x.c.source ? x.c.uid : x.c.source;
    if (firstOf.has(where) && !x.chosen && x.c.uid !== lastUid) {
      firstOf.get(where).n++;
      extra.push(x);
    } else {
      x.n = 1;
      firstOf.set(where, x);
      main.push(x);
    }
  }
  const SHOW = 3;
  const rest = [...main.slice(SHOW), ...extra];
  const list = more ? [...main, ...extra] : main.slice(0, SHOW);
  return (
    <section class="copies-check compact">
      <h4>
        Your copies · {copies.length}
        {full?.runtime > 0 && <small> · full audiobook {hm(full.runtime)}</small>}
      </h4>
      {list.map(({ c, j, chosen, n }) => {
        const note =
          j.tag === "abridged" ? `About ${Math.round(j.ratio * 100)}% of the full audiobook's length — probably a shortened edition.`
          : j.tag === "incomplete" ? `${hm(Math.max(0, full.runtime - j.len))} shorter than the full audiobook — parts may be missing.`
          : "";
        const where = WHERE[c.source] || c.addonName || SOURCES[c.source]?.short || SOURCES[c.source]?.name || "Copy";
        const meta = [c.narrator && c.source === "loc" ? c.narrator : "", j.len > 0 && hm(j.len), c.format].filter(Boolean).join(" · ") || "length not known yet";
        return (
          <div class={"cc-copy" + (chosen ? " on" : "") + (lastUid === c.uid ? " last" : "")}>
            {lastUid === c.uid && <span class="avail-last">Last played</span>}
            <div class="cc-top">
              <span class="cc-line">
                <b>{where}</b>
                <small class="cc-meta">{meta}</small>
              </span>
              <span class="cc-tags">
                {!more && n > 1 && <span class="cc-tag">{n} COPIES</span>}
                {TAG[j.tag] && <span class={"cc-tag " + TAG[j.tag][1]}>{TAG[j.tag][0]}</span>}
                {j.otherNarrator && <span class="cc-tag">OTHER NARRATOR</span>}
                {c.partsCheck?.missing?.length > 0 && <span class="cc-tag">PART{c.partsCheck.missing.length > 1 ? "S" : ""} {c.partsCheck.missing.slice(0, 3).join(", ")} MISSING</span>}
                {chosen && copies.length > 1 && !cantPlay(c) && <span class="cc-tag">PLAYS FIRST</span>}
                {cantPlay(c) && <span class="cc-tag bad">CAN'T PLAY · {cantPlay(c).toUpperCase()}</span>}
              </span>
              <button class={"cc-radio" + (chosen ? " on" : "")} aria-label="Play this copy first" onClick={() => (setPreferred(book, c), toast(`Play uses ${where} for this book`))} />
            </div>
            {note && <small class="cc-note">{neutral(note)}</small>}
          </div>
        );
      })}
      {rest.length > 0 && (
        <button class="cc-more" onClick={() => setMore(!more)}>
          {more ? "Show fewer ▴" : `Show ${rest.length} more ▾`}
        </button>
      )}
      {!full && copies.length > 1 && <small class="cc-foot">The full audiobook's length wasn't found, so copies aren't compared yet.</small>}
    </section>
  );
}

/**
 * Book check (multipart books): a part missing from the numbering, duplicate copies skipped,
 * parts put back in number order. Shown only when there's something to say.
 */
function BookCheck({ check }) {
  const items = [];
  const list = (ns) => (ns.length > 3 ? `${ns.slice(0, 3).join(", ")}…` : ns.join(ns.length === 2 ? " and " : ", "));
  if (check.missing?.length)
    items.push({
      warn: true,
      title: check.missing.length === 1 ? `Part ${check.missing[0]} seems to be missing` : `Parts ${list(check.missing)} seem to be missing`,
      sub: "The numbering skips them — the player says so when it gets there. Another copy (Available, Sources) may have them.",
    });
  if (check.dupes?.length)
    items.push({ title: `${check.dupes.length} duplicate part${check.dupes.length === 1 ? "" : "s"} skipped`, sub: check.dupes.slice(0, 3).map((n) => `“${n}”`).join(", ") });
  else if (check.dupesFound?.length && check.kept)
    items.push({ warn: true, title: `${check.dupesFound.length} duplicate part${check.dupesFound.length === 1 ? "" : "s"}`, sub: "Left as they are while you're in the middle of the book — skipped when you start it again" });
  if (check.reordered) items.push({ title: "Parts put back in order", sub: "By their numbers, not the file names' sort or dates" });
  else if (check.outOfOrder && check.kept) items.push({ warn: true, title: "Some parts are out of order", sub: "Left as they are while you're in the middle of the book — put in order when you start it again" });
  if (!items.length) return null;
  return (
    <section class="book-check">
      <h4>
        Book check <small>· when it opened</small>
      </h4>
      {items.map((x) => (
        <div class="bc-item">
          <span class={"bc-ic" + (x.warn ? " warn" : "")}>{x.warn ? "!" : <Icon name="check" size={13} />}</span>
          <div>
            <b>{x.title}</b>
            <small>{x.sub}</small>
          </div>
        </div>
      ))}
    </section>
  );
}

/** Under the title, two quiet lines: length · parts · year · language, then the ratings. */
/** Names that open the person's page (authors, narrators). */
function PeopleLinks({ names, role }) {
  const list = namesIn(names).slice(0, 2);
  if (!list.length) return <b>{names}</b>;
  return (
    <b>
      {list.map((n, i) => (
        <>
          {i > 0 && " & "}
          <a class="person-link" onClick={() => nav.push("person", { name: n, role })}>
            {n}
          </a>
        </>
      ))}
    </b>
  );
}

/** "Title: Subtitle" → { main, sub } (or the book's own subtitle). */
function splitTitle(book) {
  const t = String(book.title || "");
  if (book.subtitle) return { main: t, sub: book.subtitle };
  const m = /^(.{3,}?):\s+(.{3,})$/.exec(t);
  return m ? { main: m[1], sub: m[2] } : { main: t, sub: "" };
}

const stars = (r) => {
  const full = Math.floor(r);
  const half = r - full >= 0.25 && r - full < 0.75;
  const n = full + (r - full >= 0.75 ? 1 : 0);
  return "★".repeat(n) + (half ? "½" : "");
};

/** Where it plays from: the copy's own place, and wherever else you have it (phone, server, cloud). */
const CATALOG = /^(audible|itunes|apple|gr|goodreads|hc|hardcover|ol|openlibrary|gb|google|discover|sum)$/i;
function WhereBadges({ book }) {
  const catalog = book.kind === "discover" || CATALOG.test(String(book.source || ""));
  if (catalog) return null; // where you have it is on the facts line now
  return (
    <div class="book-meta">
      {!catalog && <SourceBadge uid={book.uid} book={book} />}
    </div>
  );
}

/** Under the cover: ♥ (keep it in your library), your thumbs (the verdict further down) and Read later. */
function HeroPills({ book, narrator = "", fold, setFold }) {
  const later = useStore(readLater);
  const on = !!later[book.uid];
  const saved = !!useStore(library)[book.uid];
  const verdict = useStore(myRatings)[rateKey(book)]?.verdict || "";
  const rated = book.source !== "pod" && book.source !== "sum";
  const Act = ({ icon, label, active, onClick }) => (
    <button class={"bk-act" + (active ? " on" : "")} aria-pressed={!!active} onClick={onClick}>
      <i>{icon}</i>
      <span>{label}</span>
    </button>
  );
  return (
    <div class="bk-acts">
      {book.source !== "pod" && (
        <Act
          icon={saved ? "❤️" : "♡"}
          label="Love"
          active={saved}
          onClick={(e) => {
            if (!saved) burst(e.currentTarget);
            toggleLibrary(book);
            toast(saved ? "Removed from your library" : "♥ Saved to your library");
          }}
        />
      )}
      {rated &&
        [
          ["like", "👍", "Like"],
          ["dislike", "👎", "Not for me"],
        ].map(([k, emoji, label]) => (
          <Act
            key={k}
            icon={emoji}
            label={label}
            active={verdict === k}
            onClick={() => {
              const off = verdict === k;
              rateBook(book, { verdict: off ? "" : k });
              toast(off ? "Rating removed" : k === "like" ? "👍 Liked — more like this" : "👎 Noted — fewer like this");
            }}
          />
        ))}
      {rated && (
        <Act
          icon={on ? "✓" : "＋"}
          label="Read later"
          active={on}
          onClick={(e) => {
            if (!on) burst(e.currentTarget);
            toggleReadLater(book);
            toast(on ? "Off Read later" : "Added to Read later");
          }}
        />
      )}
      <Act icon="⤴" label="Share" onClick={() => shareBook(narrator && !book.narrator ? { ...book, narrator } : book).then((r) => r === "copied" && toast("Copied — paste it anywhere"))} />
      <Act icon="≡" label="About" active={fold === "about"} onClick={() => setFold(fold === "about" ? "" : "about")} />
      {rated && <Act icon="ⓘ" label="Details" active={fold === "details"} onClick={() => setFold(fold === "details" ? "" : "details")} />}
    </div>
  );
}

// Things on the hero line that take you somewhere (owner, 28 Dec): the length → Discover's books of
// about that length; "in TorBox" → your TorBox books; "On this phone" → the books stored on it.
const discoverTab = (setup) => {
  setup();
  openSearch(""); // to Discover with its search box empty, so the books show (not old results)
  if (nav.state().stack.length) nav.tab("discover"); // a book open there: back to Discover itself
};
function heroLink(f, book) {
  if (book.duration > 0 && f === fmtDuration(book.duration)) {
    const h = book.duration / 3600;
    const hours = h < 5 ? "0-5" : h < 12 ? "5-12" : "12-";
    return () =>
      discoverTab(() => {
        moodPick.set((x) => ({ ...x, hours }));
        discTab.set("moods");
      });
  }
  const m = /^in (.+)$/.exec(String(f));
  if (!m) return null;
  const places = m[1].split(", ");
  const tb = places.find((x) => /torbox/i.test(x));
  const rd = places.find((x) => /real-debrid/i.test(x));
  if (tb) return () => nav.push("shelf", { title: tb, subtitle: "Ready in your account", load: torboxLibrary, kind: book.kind === "text" ? "text" : "" });
  if (rd) return () => nav.push("shelf", { title: rd, subtitle: "Ready in your account", load: realdebridLibrary, kind: book.kind === "text" ? "text" : "" });
  if (places.includes("On this phone"))
    return () => {
      libView.set((v) => ({ ...v, tab: book.kind === "text" ? "text" : "audio", where: "phone", open: true }));
      nav.tab("library");
      window.scrollTo(0, 0);
    };
  return null;
}
/** A genre tag → that category's page (Discover's own when it has one). */
function openGenre(name) {
  const g = GENRES.find((x) => x.match.test(name)) || { name, au: name, match: new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") };
  nav.push("browse", { genre: g });
}

function HeroFacts({ book, rate = book, tracks }) {
  const { goodreads, audible } = useRatings(book.comic ? null : rate);
  // Where you have it (phone, TorBox…) ends this line (owner, 28 Dec: it took a row of its own).
  const where = useWhere(book.uid);
  // When the lookups don't answer (busy, offline): the book's own catalogue stars (Audible results carry them).
  const own = !goodreads && !audible && book.rating > 0 ? { rating: Number(book.rating), count: Number(book.ratings) || 0 } : null;
  const kind = book.source === "pod" ? "Podcast" : isComicBook(book, savedEbooks.get()) ? (book.direction === "rtl" ? "Manga" : "Comic") : book.kind === "text" ? "Ebook" : "Audiobook";
  const facts = [
    kind,
    book.comic && book.size > 0 && `${Math.round(book.size / 1048576)} MB`,
    book.duration > 0 && fmtDuration(book.duration),
    tracks.length > 1 && `${tracks.length} parts`,
    book.series && String(book.series).slice(0, 40),
    book.year,
    where.length > 0 && `in ${where.join(", ")}`,
  ].filter(Boolean);
  const genres = (book.genres || book.subjects || []).map((g) => (typeof g === "string" ? g : g?.name)).filter(Boolean).slice(0, 3);
  // The main rating big, with stars; Goodreads under it.
  const main = audible || own || null;
  const second = goodreads;
  const big = main || second;
  return (
    <>
      <p class="book-facts">
        {facts.map((f, i) => (
          <>
            {i > 0 && " · "}
            {heroLink(f, book) ? (
              <button class="bk-link" onClick={heroLink(f, book)}>
                {f}
              </button>
            ) : (
              f
            )}
          </>
        ))}
      </p>
      {genres.length > 0 && (
        <p class="book-genres">
          {genres.map((g, i) => (
            <>
              {i > 0 && " · "}
              <button class="bk-link" onClick={() => openGenre(g)}>
                {g}
              </button>
            </>
          ))}
        </p>
      )}
      {big && (
        <button class="book-bigrate" onClick={() => big.url && openExternal(big.url)}>
          <b>{big.rating.toFixed(1)}</b> <span class="stars">{stars(big.rating)}</span>
          {big.count > 0 && <em>{fmtK(big.count)} ratings</em>}
          {(!main || main === audible || book.metaSource) && <small> on {!main ? "Goodreads" : main === audible ? "Audible" : book.metaSource}</small>}
        </button>
      )}
      {main && second && (
        <button class="book-grrate" onClick={() => second.url && openExternal(second.url)}>
          {second.rating.toFixed(1)} on Goodreads{second.count > 0 ? ` (${second.count.toLocaleString()} ratings)` : ""}
        </button>
      )}
    </>
  );
}

/** Your own verdict: how you found it, the story and the narration, and why if it didn't work. Feeds your picks. */
// Listings often carry a shortened blurb ("…and…"); Goodreads has the full description.
function bestDescription(own, fromGr) {
  const a = String(own || "").trim();
  const b = String(fromGr || "").trim();
  if (!b) return a;
  const cut = /(\.\.\.|…)\s*$/.test(a);
  return !a || cut || b.length > a.length * 1.15 ? b : a;
}

/** The description, 5 lines at first; "Read more" only when there's more to show. */
function Description({ text, expanded, setExpanded, gr = null, children }) {
  const ref = useRef(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (el && !expanded) setMore(el.scrollHeight > el.clientHeight + 4);
  }, [text, expanded]);
  if (!text && !children) return null;
  return (
    <section class="about-card">
      <h3 class="about-title">About</h3>
      {text && (
        <>
          <p
            ref={ref}
            class={"description" + (expanded ? " open" : more ? " fade" : "")}
            onClick={() => more && setExpanded(!expanded)}
          >
            {tidyDescription(text)}
          </p>
          {(more || expanded) && (
            <button class="link-btn about-more" onClick={() => setExpanded(!expanded)}>
              {expanded ? "Less" : "More"}
            </button>
          )}
        </>
      )}
      {gr && <GoodreadsCard gr={gr} inside={!!text} />}
      {children}
    </section>
  );
}

/**
 * Goodreads: the top genres, then one slim line — g · 4.17 ★★★★☆ · 75 ratings · 2 reviews ↗ —
 * that opens the book on Goodreads (user, 28 Nov: the three boxes looked hasty).
 */
function GoodreadsCard({ gr, inside = false }) {
  const full = gr.rating > 0 ? Math.round(gr.rating) : 0;
  const counts = [gr.count > 0 && `${fmtK(gr.count)} ratings`, gr.reviews > 0 && `${fmtK(gr.reviews)} reviews`].filter(Boolean).join(" · ");
  return (
    <section class={inside ? "about-gr" : "gr-card gr-tile"}>
      {gr.genres?.length > 0 && (
        <div class="gr-genres">
          {gr.genres.slice(0, 5).map((g) => (
            <button class="gr-genre" onClick={() => openExternal(g.url)}>
              {g.name}
            </button>
          ))}
        </div>
      )}
      <button class="gr-line" onClick={() => openExternal(gr.url)} aria-label="Open on Goodreads">
        <span class="gr-logo">g</span>
        {gr.rating > 0 ? (
          <>
            <b>{gr.rating.toFixed(2)}</b>
            <span class="gr-stars" aria-hidden="true">
              {"★".repeat(full)}
              <i>{"★".repeat(5 - full)}</i>
            </span>
            {counts && <small>{counts}</small>}
          </>
        ) : (
          <small>Reviews and ratings on Goodreads</small>
        )}
        <Icon name="external" size={15} />
      </button>
    </section>
  );
}

/** ⋯ More: the things you need now and then — fix details, Hardcover shelf, web page. */
/** The search sheet with the Back button closing it. */
function SearchSheet({ book, close }) {
  useBackClose(true, close);
  return <BookSearch book={book} close={close} />;
}

/** The details table (with where you have the book). */
function BookInfo({ book, meta, facts, tracks }) {
  const where = useWhere(book.uid);
  return <DetailsTable book={book} meta={meta} facts={facts} tracks={tracks} where={where} />;
}

function BookMenu({ book, onClose, onFixed, hcStatus, setHcStatus, onTool }) {
  useBackClose(true, onClose);
  const audio = book.kind !== "text" && book.source !== "pod" && book.source !== "sum";
  const made = madeBook(book.uid);
  const remake = audio && canRemake(book);
  return (
    <div class="sheet-backdrop" onClick={onClose}>
      <div class="sheet book-menu" onClick={(e) => e.stopPropagation()}>
        <div class="sheet-handle" />
        <h3>{mainTitle(book.title)}</h3>
        {book.source !== "sum" && (
          <div class="menu-block">
            <b>Cover & details</b>
            <FixDetails
              book={book}
              onFixed={(f) => {
                onFixed(f);
                onClose();
              }}
            />
          </div>
        )}
        {/* Your tags live here now; ♡ 👍 👎 under the cover are your verdict (user, 28 Nov). */}
        {book.source !== "sum" && book.source !== "pod" && (
          <div class="menu-block">
            <b>Your tags</b>
            <BookTags book={book} inline />
          </div>
        )}
        {hc.connected() && hcStatus !== null && (
          <div class="menu-block">
            <b>Hardcover shelf</b>
            <div class="chips">
              {[
                [hc.STATUS.want, "Want to read"],
                [hc.STATUS.reading, "Reading"],
                [hc.STATUS.read, "Read"],
              ].map(([code, label]) => (
                <button
                  class={"pill small" + (hcStatus === code ? " active" : "")}
                  onClick={async () => {
                    try {
                      setHcStatus(await hc.setStatus(book, code));
                      toast(`Hardcover: ${label}`);
                    } catch (e) {
                      toast(e.message);
                    }
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        {audio && (
          <button class="menu-item" onClick={() => onTool("search")}>
            <Icon name="search" size={18} /> Search in this book
          </button>
        )}
        {remake && (
          <button class="menu-item" onClick={() => onTool("combine")}>
            <Icon name="plus" size={18} /> Combine with other books…
          </button>
        )}
        {remake && (phoneTracks(book) || []).length > 1 && (
          <button class="menu-item" onClick={() => onTool("split")}>
            <Icon name="list" size={18} /> Split into books…
          </button>
        )}
        {made && made.how !== "rss" && (
          <button
            class="menu-item"
            onClick={() => {
              const back = phoneBook(made.from[0]);
              undoMade(book.uid);
              toast(made.how === "join" ? "Back to separate books" : "Back to one book");
              onClose();
              if (back) nav.replace("book", { book: back });
            }}
          >
            <Icon name="back" size={18} /> {made.how === "join" ? "Undo combine" : "Undo split (back to one book)"}
          </button>
        )}
        {book.link && (
          <button
            class="menu-item"
            onClick={() => {
              openExternal(book.link);
              onClose();
            }}
          >
            <Icon name="external" size={18} /> Open the web page
          </button>
        )}
        <button class="menu-item quiet" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

/** Missing or wrong cover / title? Search Audible and Google Books and pick the right one. */
/** Ask AI about this book: one slim row of one-tap questions, and "Ask…" for your own. */
function AskCard({ book, description, genres, tags = [] }) {
  const open = (extra = {}) =>
    nav.push("ask", { book, description, genres, ...extra });
  const QUICK = [
    ["What's it about?", STARTERS[0]],
    ["5 key ideas", STARTERS[1]],
    ["Worth my time?", STARTERS[2]],
  ];
  return (
    <div class="ask-chips pad">
      {QUICK.map(([label, q]) => (
        <button class="pill small" onClick={() => open({ question: q, askId: `${Date.now()}` })}>
          {label}
        </button>
      ))}
      <button class="pill small" onClick={() => open()}>
        Ask…
      </button>
      {/* The book's own subjects ("Other", "Self-help") at the end of the same row, when there's no
          Goodreads genre row (user, 28 Nov: not a line of their own). */}
      {tags.map((t) => (
        <span class="pill small ask-tag">{t}</span>
      ))}
    </div>
  );
}

/** Your copies side by side in one row — server, cloud, addons — each labelled where it is. */

// On screen: loaded only in the full edition (the store build leaves it out altogether).
function OnScreen(props) {
  const [C, setC] = useState(null);
  useEffect(() => {
    // Written out (not STORE) so the build can drop the import from the store edition.
    if (import.meta.env.VITE_EDITION !== "store") import("../components/on-screen.jsx").then((m) => setC(() => m.OnScreen)).catch(() => {});
  }, []);
  return C ? <C {...props} /> : null;
}
