import { fmtDuration } from '../lib/format.js';
import { neutral } from '../lib/edition.js';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { toast } from './common.jsx';
import { useStore, progress } from '../lib/store.js';
import { lastOfWork, copyFor } from '../lib/lastplayed.js';
import { nav } from '../lib/nav.js';
import * as player from '../lib/player.js';
import { useFreeHits, freeSite } from './free-streams.jsx';
import { getDetails, findOwned, localSrc, absSrc } from '../sources/index.js';
import * as qb from '../sources/qbit.js';
import { downloads } from '../lib/downloads.js';
import { savedEbooks, cloudReaderBook, badEbooks, isBadEbook, isCloudEbook, loadCloudEbook } from '../lib/epub.js';
import { preload } from '../lib/reader-preload.js';
import { onDownloadProgress } from '../lib/http.js';
import { gb } from '../sources/index.js';
import { mainTitle, matches, otherBook } from '../lib/match.js';
import { useQuickSources, quickPlay, readerBookFor } from './source-results.jsx';
import { wait } from '../lib/waitlist.js';
import { surname } from '../lib/match.js';
import { langFits, bookLang } from '../lib/booklang.js';
import { canPlay } from '../lib/playable.js';
import { friendlyError } from '../lib/formaterror.js';
import { logError } from '../lib/report.js';
import { localCfg } from '../sources/local.js';
import { firstFitting, knownPair } from '../lib/pairing.js';

// A copy you can open on THIS phone: a phone copy (loc:) only when it's in this phone's folders —
// places sync between phones, so the last copy played may be a file on your other phone (user,
// 1 Dec: iPhone Get both said "This book is no longer in your folder" for an Android copy).
export const openHere = (uid) => !String(uid || '').startsWith('loc:') || localCfg.get().books.some((b) => b.uid === uid && (b.files?.length || b.kind === 'text'));

// A failed play / ebook download: which place didn't answer (iPhone just said "Load failed",
// 1 Dec), and the details kept for Settings → Report a problem.
function failed(e, what, source, book) {
  const msg = e?.message || String(e);
  logError('available', `${what} · ${source || '?'} · “${book?.title || ''}”: ${msg}`);
  return friendlyError(msg, { source });
}

const fmtMb = (b) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : `${Math.round(b / 1048576)} MB`);

const SVC = { tb: neutral('TorBox'), rd: neutral('Real-Debrid'), abs: 'Audiobookshelf', torbox: neutral('TorBox'), realdebrid: neutral('Real-Debrid') };

/**
 * "Available": every way to listen to or read this book right now, as one row of
 * buttons under length / year / language — the book on your phone, downloaded, kept
 * ebooks, your Audiobookshelf and TorBox / Real-Debrid files, and source results that
 * play at once. Audiobook pages show ebooks too, and the other way round.
 */
// Where you have this book (phone, Audiobookshelf, TorBox…), for the label under the title.
const whereSubs = new Set();
let whereNow = {};
export function useWhere(uid) {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((x) => x + 1);
    whereSubs.add(f);
    return () => whereSubs.delete(f);
  }, []);
  return whereNow[uid] || [];
}
const placeOf = (c) => {
  const sub = String(c.sub || '').toLowerCase();
  if (/on this phone|downloaded|saved on phone|in this folder/.test(sub)) return 'On this phone';
  if (/audiobookshelf/.test(sub)) return 'Audiobookshelf';
  if (/torbox/.test(sub)) return neutral('TorBox');
  if (/real-debrid/.test(sub)) return neutral('Real-Debrid');
  if (/your cloud/.test(sub)) return 'Your cloud';
  return '';
};

// The book whose "Your copies" list is showing: its own copies then aren't repeated here as Listen chips.
const copiesSubs = new Set();
let copiesUid = '';
export const copiesShown = {
  get: () => copiesUid,
  set(v) {
    if (v === copiesUid) return;
    copiesUid = v;
    copiesSubs.forEach((f) => f(v));
  },
  subscribe(f) {
    copiesSubs.add(f);
    return () => copiesSubs.delete(f);
  },
};

export function Available({ book, editions }) {
  const local = useStore(localSrc.localCfg);
  const dls = useStore(downloads);
  const kept = useStore(savedEbooks);
  const bad = useStore(badEbooks);
  const quick = useQuickSources(book.uid);
  const freeHits = useFreeHits(book.title, book.author);
  const [owned, setOwned] = useState(null);
  const [onAbs, setOnAbs] = useState(null);
  const [busy, setBusy] = useState('');

  // Your Audiobookshelf, checked the same careful way as before sending a book home
  // (your whole library list, then the server's own search) — works whatever the book's source.
  useEffect(() => {
    setOnAbs(null);
    if (book.source === 'abs' || !book.title || !absSrc.connected()) return;
    let alive = true;
    qb.onServer({ title: book.title, author: book.author || '' })
      .then((hit) => alive && setOnAbs(hit || null))
      .catch(() => {});
    return () => (alive = false);
  }, [book.uid]);

  // Your own services, for books that aren't a search result (those have `editions`).
  useEffect(() => {
    setOwned(null);
    if (book.kind === 'discover' || !book.title) return;
    let alive = true;
    findOwned(book).then((o) => alive && setOwned(o));
    return () => (alive = false);
  }, [book.uid]);

  const chips = useMemo(() => {
    const t = mainTitle(book.title || '');
    if (!t) return [];
    const sn = surname(book.author);
    // Not another book that contains this title: "The Greatest Secret" was linked for "The Secret" (30 Nov).
    const same = (b) => b && b.uid !== book.uid && matches(t, `${b.title || ''} ${b.rawName || ''}`) && !otherBook(b.title || b.rawName || '', t, book.author || '') && (!sn || !b.author || surname(b.author) === sn || String(b.author).toLowerCase().includes(sn));
    const out = [];
    // Never a copy that can't play here (WMA, Audible files, one that failed before).
    const add = (c) => !out.some((x) => x.key === c.key) && !isBadEbook(c.act?.book) && !(c.act?.kind === 'listen' && !canPlay(c.act.book)) && out.push(c);
    const listen = (b) => ({ kind: 'listen', book: b });
    const read = (b) => ({ kind: 'read', book: b });

    // The book's own ebook files (an audiobook folder in your cloud that has the EPUB too).
    for (const f of book.ebooks || [])
      if (f.format === 'EPUB' || f.format === 'PDF') add({ key: 'own:' + f.name, icon: 'book', label: `Read ${f.format}`, sub: 'in this folder', act: read(cloudReaderBook(book, f)) });
    for (const b of local.books || [])
      if (same(b)) add(b.kind === 'text' ? { key: b.uid, icon: 'book', label: `Read ${b.ebookFormat || 'ebook'}`, sub: 'on this phone', act: read(b) } : { key: b.uid, icon: 'headphones', label: 'Listen', sub: 'on this phone', act: listen(b) });
    for (const d of Object.values(dls || {}))
      if (d?.status === 'done' && (d.book?.uid === book.uid ? false : same(d.book))) add({ key: 'dl:' + d.book.uid, icon: 'headphones', label: 'Listen', sub: 'downloaded', act: listen(d.book) });
    for (const x of Object.values(kept || {}))
      if (x?.book && (x.book.uid === `${book.uid.replace(/#ebook$/, '')}#ebook` || same(x.book))) add({ key: 'kept:' + x.book.uid, icon: 'book', label: `Read ${x.format || ''}`.trim(), sub: 'saved on phone', act: read(x.book) });
    const mine = editions || owned;
    if (onAbs && onAbs.uid !== book.uid) add({ key: onAbs.uid, icon: 'headphones', label: 'Listen', sub: 'Audiobookshelf', act: listen(onAbs) });
    for (const b of mine?.server || []) if (same(b)) add({ key: b.uid, icon: 'headphones', label: 'Listen', sub: 'Audiobookshelf', act: listen(b) });
    for (const b of mine?.cloud || [])
      if (same(b))
        add(
          b.kind === 'text'
            ? { key: b.uid, icon: 'book', label: 'Ebook', sub: SVC[b.source] || 'your cloud', act: { kind: 'open', book: b } }
            : { key: b.uid, icon: 'headphones', label: 'Listen', sub: SVC[b.source] || 'your cloud', act: listen(b) }
        );
    // Your addons' copies (were a separate "Your copies" row on search results).
    for (const b of mine?.addons || []) if (same(b) && b.kind !== 'text') add({ key: b.uid, icon: 'headphones', label: 'Listen', sub: b.addonName || 'your addon', act: listen(b) });
    // Source results that play at once / open in the reader.
    for (const { r, via } of quick?.instant || []) add({ key: 'q:' + r.key, icon: 'play', label: 'Play now', sub: `instant · ${SVC[via]}`, act: { kind: 'quick', r, via } });
    // Not ready yet: fetched through TorBox / Real-Debrid, plays when it's there.
    for (const { r, via } of quick?.fetch || []) add({ key: 'f:' + r.key, icon: 'download', label: 'Get & play', sub: `${SVC[via]}${r.seeders == null ? '' : ` · ${r.seeders} seed${r.seeders === 1 ? '' : 's'}`}${r.size ? ` · ${fmtMb(r.size)}` : ''}`, act: { kind: 'fetch', r, via } });
    for (const r of quick?.readable || []) {
      if (!langFits(r.language, bookLang(book))) continue; // an edition in another language
      const rb = readerBookFor(r, book);
      if (rb) add({ key: 'qr:' + r.key, icon: 'book', label: `Read ${rb.ebookFormat || ''}`.trim(), sub: 'from sources', act: read(rb) });
    }
    // An audiobook app: ways to listen first, then ebooks to read.
    const reading = (c) => c.icon === 'book';
    return [...out.filter((c) => !reading(c)), ...out.filter(reading)].slice(0, 8);
  }, [book, editions, owned, local, dls, kept, quick, onAbs, bad]);

  const run = async (c) => {
    const a = c.act;
    if (a.kind === 'read') {
      // Already on the phone (or a summary): open at once. Otherwise fetch it here, the ring showing how far.
      if (/on this phone|saved on phone|in this folder/.test(c.sub || '') && !isCloudEbook(a.book)) return nav.push('reader', { book: a.book });
      if (/^(sum|ss)$/.test(a.book.source || '')) return nav.push('reader', { book: a.book });
      setBusy(c.key);
      setDl({ got: 0, total: 0 });
      const off = onDownloadProgress((x) => !x.done && setDl({ got: x.got, total: x.total }));
      try {
        await preload(a.book, (b) => (isCloudEbook(b) ? loadCloudEbook(b) : gb.loadText(b)));
      } catch {
        // The reader tries again, or finds another copy, and says what went wrong.
      } finally {
        off();
        setBusy('');
        setDl(null);
      }
      return nav.push('reader', { book: a.book });
    }
    if (a.kind === 'open') return nav.push('book', { book: a.book });
    if (a.kind === 'free') {
      toast('Getting its parts…');
      return player.openAndPlay(a.h, getDetails).catch((e) => toast(e.message));
    }
    setBusy(c.key);
    try {
      if (a.kind === 'quick') await quickPlay(a.r, a.via, book, (text) => toast(text));
      else if (a.kind === 'fetch') {
        try {
          await quickPlay(a.r, a.via, book, (text) => toast(text));
        } catch (e) {
          if (!e.pending) throw e;
          // Still downloading on the service: it starts playing by itself when it's ready.
          wait({ ...e.pending, magnet: a.r.magnet, title: a.r.title, bookTitle: book.title || '', author: book.author || a.r.author || '', cover: book.cover || '' });
          toast(`${e.message} — it will start playing when it's ready`);
        }
      }
      else {
        const d = await getDetails(a.book);
        nav.openOverlay('player');
        player.playBook(d, { exact: true }); // the copy you tapped, not the phone's
      }
    } catch (e) {
      toast(failed(e, a.kind === 'fetch' || a.kind === 'quick' ? 'play from service' : 'play', a.via || a.book?.source, book));
    } finally {
      setBusy('');
    }
  };

  useEffect(() => {
    const places = [...new Set(chips.map(placeOf).filter(Boolean))];
    if ((whereNow[book.uid] || []).join() === places.join()) return;
    whereNow = { ...whereNow, [book.uid]: places };
    whereSubs.forEach((f) => f());
  }, [chips, book.uid]);

  // The copy you played last: first in the row, lit, labelled — so you carry on there instead
  // of tapping another copy that starts from the beginning.
  const prog = useStore(progress);
  const last = lastOfWork(prog, (b, uid) => uid === book.uid || matches(mainTitle(book.title || ''), b.title || ''));
  // This page's own copy played last: Your copies marks it (it has no tile here).
  const lastUid = last && last.uid !== book.uid ? copyFor(chips.map((c) => c.act?.book?.uid), last.uid) : null;
  const copiesOn = useStore(copiesShown) === book.uid;
  const ordered = lastUid ? [...chips.filter((c) => c.act?.book?.uid === lastUid), ...chips.filter((c) => c.act?.book?.uid !== lastUid)] : chips;
  let shown = copiesOn ? ordered.filter((c) => c.act.kind !== 'listen') : ordered;
  // Audiobook + ebook together: a way to listen and an ebook to read were both found — one tap
  // plays the audiobook and links the ebook to it, so Read along and Follow the audio just work.
  // The ebook is checked first (downloaded, then its title / author / details compared): the row
  // shows "checking" meanwhile, is offered only with an ebook that fits, and isn't shown at all when
  // none does — never a button that then fails. Pairs that worked sync to your other devices.
  const hearChip = book.kind === 'text' || book.source === 'pod' ? null : shown.find((c) => c.act.kind === 'listen' || c.act.kind === 'quick' || c.act.kind === 'fetch');
  const readChips = hearChip ? shown.filter((c) => c.act.kind === 'read') : [];
  const readKey = readChips.map((c) => c.act.book?.uid).join('|');
  const [pair, setPair] = useState(null); // { key, status: 'checking' | 'ready' | 'none', eb }
  useEffect(() => {
    if (!hearChip || !readChips.length) return setPair(null);
    const key = book.uid + '#' + readKey;
    if (pair?.key === key) return;
    let alive = true;
    const cands = readChips.map((c) => c.act.book).filter(Boolean);
    (async () => {
      const bt = await import('../lib/booktext.js');
      const uids = [book.uid, hearChip.act.book?.uid].filter(Boolean);
      const known = knownPair(bt.ebookLinks.get(), uids, cands);
      // Your own files (on this phone) and a pair already settled: no download needed.
      if (known) return alive && setPair({ key, status: 'ready', eb: known });
      const own = cands.find((eb) => String(eb.uid).startsWith('loc:'));
      if (own) return alive && setPair({ key, status: 'ready', eb: own });
      setPair({ key, status: 'checking', eb: null });
      const { loadCloudEbook } = await import('../lib/epub.js');
      const notFor = (await import('../lib/ebooklinks.js')).ebookNotFor.get()[book.uid] || [];
      const { eb } = await firstFitting(
        cands,
        (c) =>
          loadCloudEbook(c, { forBook: book }).then(
            () => true,
            (e) => {
              if (e?.mismatch) bt.turnDown(book.uid, c);
              return false;
            }
          ),
        { skip: (c) => notFor.includes(c.uid), alive: () => alive }
      );
      if (alive) setPair({ key, status: eb ? 'ready' : 'none', eb });
    })().catch(() => alive && setPair({ key, status: 'none', eb: null }));
    return () => (alive = false);
  }, [book.uid, readKey, !!hearChip]);
  const bundle = hearChip && pair && pair.status !== 'none' ? { hear: hearChip, text: readChips.find((c) => c.act.book?.uid === pair.eb?.uid) || { act: { book: pair.eb }, label: 'ebook', sub: '' }, checking: pair.status === 'checking' } : null;
  // Already listening to this book (any copy)? Get both carries on from your last place in the
  // copy you played last — it never starts another copy from the beginning (user, 29 Nov).
  const lastPlace = last && openHere(last.uid) && prog[last.uid] && !prog[last.uid].finished && prog[last.uid].book ? prog[last.uid] : null;
  const getBoth = async () => {
    if (bundle.checking) return;
    const eb = bundle.text.act.book;
    const { linkEbook, ebookLinks } = await import('../lib/booktext.js');
    const uids = [...new Set([book.uid, bundle.hear.act.book?.uid, lastPlace && last.uid].filter(Boolean))];
    for (const uid of uids) linkEbook(uid, eb);
    // Downloaded now, not when you tap Read (it said "attached" and then sat on "Opening…").
    // Its own details (title / author / ISBN) must be this book's, else it's unlinked again.
    import('../lib/epub.js')
      .then((m) => m.loadCloudEbook(eb, { forBook: book }))
      .then(() => {})
      .catch((e) => {
        if (e?.mismatch) ebookLinks.set((all) => Object.fromEntries(Object.entries(all).filter(([uid, x]) => !(uids.includes(uid) && x?.uid === eb.uid))));
        toast(`${e?.mismatch ? e.message : `The ebook didn't download (${failed(e, 'get both: ebook', eb.source, book)})`} — in the player, Text → Change picks another`);
      });
    // The copy the card offers (its place switch), else the first way to listen.
    const hear = best && best.act.kind !== 'read' ? best : bundle.hear;
    if (!lastPlace) return run(hear);
    setBusy(hear.key);
    try {
      const d = await getDetails(lastPlace.book);
      nav.openOverlay('player');
      await player.playBook(d); // your saved place in that copy
    } catch (e) {
      toast(failed(e, 'get both: carry on', lastPlace.book.source, book));
    } finally {
      setBusy('');
    }
  };
  // Ready for you (owner, 28 Dec — sample 1): one card. Started → the copy you played last (Resume).
  // Otherwise the best ready copy: on this phone, then your server / cloud / addon, then one a service
  // plays at once, then one it fetches first. A switch picks another place; Read beside Play.
  const [choose, setChoose] = useState(false);
  const [dl, setDl] = useState(null); // the Read tile's download: { got, total }
  // Free copies (LibriVox, Parable…) the Free to stream list found play from here too (owner, 28 Dec:
  // a book with only a free copy and ebooks had no Play).
  const freeChips = book.kind === 'text' || book.source === 'pod' ? [] : (freeHits || []).slice(0, 2).map((h) => ({ key: 'free:' + (h.uid || h.link || h.title), icon: 'play', label: 'Play free', sub: freeSite(h), act: { kind: 'free', h } }));
  if (freeChips.length) shown = [...shown, ...freeChips];
  const [place, setPlace] = useState('');
  const rank = (c) => (lastUid && c.act?.book?.uid === lastUid ? 0 : c.act.kind === 'listen' ? (/on this phone|downloaded/.test(c.sub) ? 1 : 2) : c.act.kind === 'quick' ? 3 : c.act.kind === 'free' ? 3.5 : c.act.kind === 'fetch' ? 4 : 9);
  const placeName = (c) => (/on this phone|downloaded/.test(c.sub) ? 'On this phone' : placeOf(c) || c.sub.replace(/^instant · /, '').split(' · ')[0]);
  const hearable = shown.filter((c) => rank(c) < 9).sort((a, b) => rank(a) - rank(b));
  const places = [...new Set(hearable.filter((c) => rank(c) < 4).map(placeName))].slice(0, 3);
  const best = (place && hearable.find((c) => placeName(c) === place)) || hearable[0] || null;
  const resume = best && rank(best) === 0 && lastPlace;
  // The ebook checked to be this book (already downloaded by that check) is the one Read opens.
  const readTile = best ? (bundle && !bundle.checking && bundle.text.key ? bundle.text : null) || shown.find((c) => c.act.kind === 'read') : null;
  // Get both, merged into Play (owner, 28 Dec): once the ebook is checked, one tap plays and links it.
  const both = !!(bundle && !bundle.checking && best && best.act.kind !== 'read');
  const others = best ? shown.filter((c) => c !== best && c !== readTile) : shown;
  const moreReady = others.filter((c) => rank(c) < 4);
  const restPills = others.filter((c) => rank(c) >= 4);
  // Still looking and nothing found yet: nothing shown — it searches in the background (owner, 28 Dec).
  if (!shown.length) return null;
  return (
    <div class="available">
      {bundle && !best && (
        <button class="avail-bundle" disabled={!!busy || bundle.checking} onClick={getBoth}>
          <span class="ab-icons">
            <Icon name="headphones" size={16} />
            <Icon name="book" size={16} />
          </span>
          <span class="ab-text">
            <b>Audiobook + ebook</b>
            <small>
              {bundle.checking
                ? 'Checking the ebook is this book…'
                : `${lastPlace ? `Carry on where you were · ${lastPlace.book.source === 'abs' ? 'Audiobookshelf' : SVC[lastPlace.book.source] || 'last played'}` : bundle.hear.sub} · Read along ready`}
            </small>
          </span>
          <span class="ab-go">{busy === bundle.hear.key || bundle.checking ? <span class="spinner small" /> : 'Get both'}</span>
        </button>
      )}
      {best && (
        <div class="rfy">
          <div class="rfy-head">
            <span class="rfy-label">{resume ? 'Carry on' : 'Ready for you'}</span>
            {places.length > 1 && (
              <div class="rfy-seg">
                {places.map((pl) => (
                  <button class={placeName(best) === pl ? 'on' : ''} onClick={() => setPlace(pl)}>
                    {pl}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div class="rfy-main">
            <button class="rfy-play" disabled={!!busy} onClick={() => (both ? getBoth() : run(best))}>
              <span class="rfy-tri">{busy === best.key ? <span class="spinner small" /> : best.act.kind === 'fetch' ? '⤓' : '▶'}</span>
              <span class="rfy-text">
                <b>{resume ? (best.act.kind === 'read' ? 'Resume ebook' : both ? 'Resume · read along' : 'Resume audiobook') : both ? 'Get both & play' : best.act.kind === 'fetch' ? 'Get & play' : 'Play now'}</b>
                <small>
                  <i class={'avail-dot' + (best.act.kind === 'fetch' ? ' wait' : '')} />
                  {[resume ? 'where you left off' : '', best.sub, !resume && book.duration > 0 ? fmtDuration(book.duration) : '', both ? '+ ebook' : bundle?.checking ? 'ebook getting ready…' : ''].filter(Boolean).join(' · ')}
                </small>
              </span>
            </button>
            {readTile && (
              <button class="rfy-read" disabled={!!busy} onClick={() => run(readTile)}>
                {busy === readTile.key && dl ? (
                  <>
                    <Ring got={dl.got} total={dl.total} />
                    <small>{dl.total ? `${Math.round((dl.got / dl.total) * 100)}% · opens when it’s here` : `${(dl.got / 1048576).toFixed(1)} MB · opens when it’s here`}</small>
                  </>
                ) : (
                  <>
                    <b>📖 Read</b>
                    <small>{readTile.label.replace(/^Read\s*/, '') || 'ebook'} · {readTile.sub.replace('saved on phone', 'on phone')}</small>
                  </>
                )}
              </button>
            )}
          </div>
          {moreReady.length > 0 && (
            <button class="rfy-alt" onClick={() => setChoose(!choose)}>
              +{moreReady.length} more ready · <b>Choose {choose ? '▴' : '▾'}</b>
            </button>
          )}
          {(restPills.length > 0 || (choose && moreReady.length > 0)) && (
            <div class="rfy-pills">
              {[...(choose ? moreReady : []), ...restPills].map((c) => (
                <button disabled={!!busy} onClick={() => run(c)}>
                  {busy === c.key ? <span class="spinner small" /> : null}
                  {c.label} · {c.sub}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {!best && <span class="available-label">Available</span>}
      <div class="available-row" hidden={!!best}>
        {(best ? [] : shown).map((c) => (
          <button class={'avail-chip ' + c.act.kind + (c.act.kind === 'listen' || c.act.kind === 'quick' ? ' ready' : '') + (lastUid && c.act?.book?.uid === lastUid ? ' last' : '')} disabled={!!busy} onClick={() => run(c)}>
            {lastUid && c.act?.book?.uid === lastUid && <span class="avail-last">Last played</span>}
            {busy === c.key ? <span class="spinner small" /> : <Icon name={c.icon} size={16} />}
            <span>
              <b>{c.label}</b>
              <small>
                {(c.act.kind === 'listen' || c.act.kind === 'quick') && <i class="avail-dot" aria-label="Ready to play" />}
                {c.act.kind === 'fetch' && <i class="avail-dot wait" aria-label="Not ready yet" />}
                {c.sub}
              </small>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** How far an ebook's download has got, as a ring (spinning when the size isn't known). */
function Ring({ got, total }) {
  const pct = total ? Math.min(1, got / total) : 0;
  const c = 2 * Math.PI * 15;
  return (
    <svg class={'rfy-ring' + (total ? '' : ' spin')} viewBox="0 0 36 36" width="34" height="34" aria-hidden="true">
      <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" stroke-opacity=".15" stroke-width="3" />
      <circle cx="18" cy="18" r="15" fill="none" stroke="#c9a76a" stroke-width="3" stroke-linecap="round" stroke-dasharray={c} stroke-dashoffset={total ? c * (1 - pct) : c * 0.7} transform="rotate(-90 18 18)" />
    </svg>
  );
}
