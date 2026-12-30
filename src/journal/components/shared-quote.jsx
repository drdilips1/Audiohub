// A quote someone shared with you (an audiohub link): read it, or go to that moment in
// your copy of the book. Without the book, find it first — once it plays, the app offers
// to jump to the quote.
import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../../components/icons.jsx';
import { Cover, toast } from './common.jsx';
import { useStore } from '../../lib/store.js';
import { shareRequest, cardStyle, quoteCard, sendQuote, CARD_STYLES } from '../lib/quoteshare.js';
import { nav } from '../lib/nav.js';
import * as player from '../lib/player.js';
import { getDetails, findOwnedQuick } from '../sources/index.js';
import { sameWork } from '../lib/works.js';
import { sharedQuote, findMine, atLabel, pendingFor, clearPending } from '../lib/quoteshare.js';

export function SharedQuoteSheet() {
  const { open, pending } = useStore(sharedQuote);
  const [busy, setBusy] = useState(false);
  const [offer, setOffer] = useState(null); // the pending quote, when its book starts playing
  const [found, setFound] = useState(null); // your copy on Audiobookshelf / TorBox / Real-Debrid
  const [step, setStep] = useState('');
  // Book playing that a shared quote was waiting for: straight to the quote when it was asked for
  // from this sheet (auto), else offer to jump there.
  useEffect(
    () =>
      player.subscribe((s) => {
        if (!s.book || !s.tracks?.length) return;
        const p = pendingFor(s.book);
        if (!p || p.kind !== 'audio' || p.global == null) return;
        if (p.auto) {
          clearPending();
          setTimeout(() => player.seekGlobal(p.global), 400);
        } else setOffer((o) => o || p);
      }),
    [pending]
  );
  const close = () => (setStep(''), sharedQuote.set((s) => ({ ...s, open: null })));
  const q = open;
  // Opening the link already looks for your copy on your services (it used to wait for a tap,
  // then send you to a search — user, 1 Dec: "takes a lot of time to play from there").
  useEffect(() => {
    setFound(null);
    if (!q || findMine(q)) return;
    let alive = true;
    findOwnedQuick({ title: q.title, author: q.author })
      .then((o) => {
        const want = { title: q.title, author: q.author };
        const list = [...(o?.server || []), ...(o?.cloud || [])].filter((b) => (q.kind === 'text' ? b.kind === 'text' : b.kind !== 'text') && sameWork(b, want));
        if (alive) setFound(list[0] || null);
      })
      .catch(() => {});
    return () => (alive = false);
  }, [q]);
  const mine = q ? findMine(q) || found : null;
  const at = q ? atLabel(q) : '';
  const go = async () => {
    if (!mine) {
      // Not yours yet: get it and play it in one go (your sources through TorBox / Real-Debrid),
      // straight at the quote — an ebook quote is placed from its words.
      setBusy(true);
      try {
        const { getAndPlay } = await import('../lib/getplay.js');
        if (q.kind !== 'text' && q.global != null) sharedQuote.set((s) => ({ ...s, pending: { ...q, auto: true } }));
        const r = await getAndPlay({ title: q.title, author: q.author, ...(q.kind === 'text' ? { quote: q.quote } : {}) }, setStep);
        if (r.playing) return close();
        if (r.message) toast(r.message);
        if (r.none) {
          // Nothing found to play: its page, where ebooks and other ways are.
          sharedQuote.set({ open: null, pending: q });
          nav.tab('discover');
          setTimeout(() => import('../screens/Discover.jsx').then((m) => m.openSearch(`${q.title} ${q.author}`.trim())), 200);
        }
      } catch (e) {
        toast(e.message);
      } finally {
        setBusy(false);
        setStep('');
      }
      return;
    }
    if (q.kind === 'text') {
      sharedQuote.set({ open: null, pending: q });
      return nav.push('reader', { book: mine });
    }
    setBusy(true);
    try {
      const details = await getDetails(mine);
      close();
      nav.openOverlay('player');
      await player.playBook(details, { globalStart: q.global ?? undefined });
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {q && (
        <div class="sheet-backdrop" onClick={close}>
          <div class="sheet shared-quote" onClick={(e) => e.stopPropagation()}>
            <div class="sheet-handle" />
            <small class="sq-kicker">Shared quote{q.chapter ? ` · ${q.chapter}` : ''}{at ? ` · ${at}` : ''}</small>
            <p class="sq-quote">“{q.quote}”</p>
            {q.note && <p class="sq-note">{q.note}</p>}
            <div class="sq-book">
              <Cover book={{ title: q.title, author: q.author, cover: q.cover }} />
              <span>
                <b>{q.title}</b>
                <small>
                  {q.author}
                  {q.kind === 'text' ? ' · ebook' : at ? ` · audiobook at ${at}` : ''}
                </small>
              </span>
            </div>
            <div class="sq-actions">
              <button class="btn primary" disabled={busy} onClick={go}>
                {busy ? <span class="spinner" /> : <Icon name={mine && q.kind === 'text' ? 'book' : 'play'} size={16} />}{' '}
                {busy && step ? step : mine ? (q.kind === 'text' ? 'Open at this passage' : `Play from ${at || 'here'}`) : q.kind === 'text' ? 'Listen from here' : `Get and play from ${at || 'here'}`}
              </button>
              <button class="btn secondary" onClick={close}>
                Just read
              </button>
            </div>
            {mine && found === mine && <p class="sq-hint">Your copy · {mine.source === 'abs' ? 'Audiobookshelf' : mine.source === 'rd' ? 'Real-Debrid' : 'TorBox'}</p>}
          </div>
        </div>
      )}
      {offer && (
        <div class="sheet-backdrop" onClick={() => setOffer(null)}>
          <div class="sheet shared-quote" onClick={(e) => e.stopPropagation()}>
            <div class="sheet-handle" />
            <small class="sq-kicker">Shared quote · {atLabel(offer)}</small>
            <p class="sq-quote small">“{offer.quote}”</p>
            <div class="sq-actions">
              <button
                class="btn primary"
                onClick={() => {
                  player.seekGlobal(offer.global);
                  clearPending();
                  setOffer(null);
                }}
              >
                <Icon name="play" size={16} /> Jump to the shared quote
              </button>
              <button
                class="btn secondary"
                onClick={() => {
                  clearPending();
                  setOffer(null);
                }}
              >
                Not now
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const STYLE_NAMES = { paper: 'Paper', cover: 'Cover colours', night: 'Night' };

/** Sharing a quote: pick the card's look (a live preview), then share the picture — or just the text. */
export function ShareQuoteSheet() {
  const asked = useStore(shareRequest);
  const style = useStore(cardStyle);
  const [card, setCard] = useState(null); // { data, cut } for the look shown
  const [busy, setBusy] = useState(false);
  // Your reaction (the postcard's note): starts as the bookmark's / highlight's note, editable here.
  const [note, setNote] = useState('');
  const [shown, setShown] = useState(''); // the note on the preview (follows your typing after a pause)
  useEffect(() => {
    setNote(asked?.note || '');
    setShown(asked?.note || '');
  }, [asked]);
  useEffect(() => {
    const t = setTimeout(() => setShown(note), 500);
    return () => clearTimeout(t);
  }, [note]);
  const q = asked ? { ...asked, note: note.trim() } : null;
  useEffect(() => {
    if (!asked) return;
    let live = true;
    setCard(null);
    quoteCard({ ...asked, note: shown.trim() }, style)
      .then((c) => live && setCard(c))
      .catch(() => live && setCard({ data: '', cut: true }));
    return () => (live = false);
  }, [asked, style, shown]);
  if (!q) return null;
  const close = () => shareRequest.set(null);
  const send = async (withPicture) => {
    setBusy(true);
    try {
      const r = await sendQuote(q, withPicture && card?.data ? card : null);
      if (r === 'copied') toast('Copied — paste it anywhere');
      close();
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="sheet-backdrop" onClick={close}>
      <div class="sheet share-quote" onClick={(e) => e.stopPropagation()}>
        <div class="sheet-handle" />
        <h3>Share quote</h3>
        <div class="sq-preview">{card?.data ? <img src={`data:image/jpeg;base64,${card.data}`} alt="Quote card" /> : <span class="spinner" />}</div>
        <div class="chips sq-styles">
          {CARD_STYLES.map((k) => (
            <button class={'pill small' + (style === k ? ' active' : '')} onClick={() => cardStyle.set(k)}>
              {STYLE_NAMES[k]}
            </button>
          ))}
        </div>
        <textarea class="sq-reaction" rows="2" maxLength={300} placeholder="Your reaction (optional) — e.g. “This line got me”" value={note} onInput={(e) => setNote(e.currentTarget.value)} />
        {card?.cut && <p class="sq-hint">Too long for the picture, so it's shortened there — the full text goes with it in the message.</p>}
        <div class="sq-actions">
          <button class="btn primary" disabled={busy || !card?.data} onClick={() => send(true)}>
            {busy ? <span class="spinner" /> : <Icon name="upload" size={16} />} Share picture
          </button>
          <button class="btn secondary" disabled={busy} onClick={() => send(false)}>
            Share as text
          </button>
        </div>
      </div>
    </div>
  );
}
