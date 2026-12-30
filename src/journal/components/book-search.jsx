// "Search in this book": its chapter names, what has been heard of it (live text, exact
// times) and its ebook (Read there, or listen from about there). Opened from the player's
// More and the book page's ⋯ menu. Only the sheet's content — the caller gives the sheet.
import { useEffect, useMemo, useState } from 'preact/hooks';
import * as player from '../lib/player.js';
import { nav } from '../lib/nav.js';
import { fmtTime } from '../../lib/format.js';
import { toast } from './common.jsx';
import { heardLines } from '../lib/transcript.js';
import { ebookFor, textOfEbook } from '../lib/booktext.js';
import { searchChapters, searchLines, searchWords, queryWords } from '../../lib/booksearch.js';

const Snip = ({ p }) => (
  <span class="bs-text">
    {p.before}
    <mark>{p.hit}</mark>
    {p.after}
  </span>
);

export function BookSearch({ book, close, inPlayer = false }) {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [text, setText] = useState(null); // { tokens, eb } once the ebook's words are read
  const [textState, setTextState] = useState('loading'); // loading | none | error | ''
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    const eb = ebookFor(book);
    if (!eb) return setTextState('none');
    let alive = true;
    textOfEbook(eb).then(
      (t) => alive && (setText({ tokens: t.tokens, eb }), setTextState('')),
      () => alive && setTextState('error')
    );
    return () => (alive = false);
  }, [book.uid]);

  const playing = player.getState().book?.uid === book.uid;
  const chapters = useMemo(
    () => (playing ? player.chapters() : book.chaptersMeta?.length ? book.chaptersMeta : (book.tracks || []).map((t, i) => ({ title: t.title, track: i }))),
    [book.uid, playing]
  );
  const lines = useMemo(() => heardLines(book.uid), [book.uid]);
  const total = playing ? player.totalDuration() : Number(book.duration) || 0;
  const ready = queryWords(query).length > 0;
  const found = useMemo(
    () => (ready ? { ch: searchChapters(chapters, query), heard: searchLines(lines, query), words: text ? searchWords(text.tokens, query) : [] } : null),
    [query, chapters, lines, text]
  );

  // Play from a place: { track, time } in a part, or { global } from the book's start.
  const play = async (at) => {
    close();
    try {
      if (playing) {
        if (at.global != null) player.seekGlobal(at.global);
        else player.jumpTo(at.track, at.time || 0);
        if (!player.getState().playing) player.toggle();
      } else {
        const { getDetails } = await import('../sources/index.js');
        const d = await getDetails(book);
        player.playBook(d, at.global != null ? { globalStart: at.global, exact: true } : { index: at.track, time: at.time || 0, exact: true });
      }
      if (!inPlayer) nav.openOverlay('player');
    } catch (e) {
      toast(e.message);
    }
  };
  const chapterAt = (c) => (c.start != null && (book.chaptersMeta?.length || c.track == null) ? { global: c.start } : { track: c.track ?? c.i, time: 0 });
  const read = (r) => {
    close();
    if (inPlayer) nav.closeOverlay();
    nav.push('reader', { book: text.eb, find: r.quote });
  };

  return (
    <div class="book-search">
      <h3>Search in this book</h3>
      <input class="input bs-input" type="search" placeholder="A name, a place, a phrase…" value={q} onInput={(e) => setQ(e.currentTarget.value)} autoFocus />
      {!ready && (
        <p class="muted small">
          Looks through the chapter names{lines.length ? ', what you have heard so far' : ''}
          {textState === 'none' ? '' : ' and the ebook'}.
          {textState === 'none' && ' With its ebook linked (Text), the whole book can be searched.'}
          {textState === 'loading' && ' Opening the ebook…'}
          {textState === 'error' && " The ebook couldn't be opened."}
        </p>
      )}
      {found && (
        <div class="bs-results">
          {found.ch.length > 0 && (
            <>
              <div class="bs-label">Chapters · {found.ch.length}</div>
              {found.ch.map((c) => (
                <div class="bs-row">
                  <Snip p={c.parts} />
                  <button class="btn primary small" onClick={() => play(chapterAt(c))}>
                    ▶ Play
                  </button>
                </div>
              ))}
            </>
          )}
          {found.heard.length > 0 && (
            <>
              <div class="bs-label">Heard · exact time · {found.heard.length}</div>
              {found.heard.map((l) => (
                <div class="bs-row">
                  <Snip p={l.parts} />
                  <button class="btn primary small" onClick={() => play({ track: l.track, time: Math.max(0, l.start - 2) })}>
                    ▶ {fmtTime(l.start)}
                  </button>
                  {(book.tracks?.length > 1 || chapters.length > 1) && <small>Part {l.track + 1}</small>}
                </div>
              ))}
            </>
          )}
          {found.words.length > 0 && (
            <>
              <div class="bs-label">In the ebook · {found.words.length}{found.words.length >= 40 ? '+' : ''}</div>
              {found.words.map((w) => (
                <div class="bs-row">
                  <Snip p={w.parts} />
                  <span class="bs-btns">
                    <button class="btn secondary small" onClick={() => read(w)}>
                      Read
                    </button>
                    {total > 0 && (
                      <button class="btn primary small" onClick={() => play({ global: Math.max(0, w.share * total - 20) })}>
                        ▶ ~{fmtTime(w.share * total)}
                      </button>
                    )}
                  </span>
                  <small>About {Math.round(w.share * 100)}% in</small>
                </div>
              ))}
            </>
          )}
          {!found.ch.length && !found.heard.length && !found.words.length && (
            <p class="muted small">{textState === 'loading' ? 'Nothing yet — still opening the ebook…' : `Nothing found for “${query}”.`}</p>
          )}
        </div>
      )}
    </div>
  );
}
