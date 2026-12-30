// The comic reader's extras: "This page" (ask your AI about the page on screen, or save it as a
// panel memory) and "Previously, in …" (a recap of the series up to where you are).
import { useState } from 'preact/hooks';
import { Icon } from '../../components/icons.jsx';
import { toast } from './common.jsx';
import { askPage, recapSoFar } from '../lib/comicai.js';
import { addMemory, snapshot } from '../../lib/memories.js';

const ASKS = [
  ['translate', 'Translate'],
  ['explain', 'Explain'],
  ['who', "Who's who?"],
];

/**
 * The page on screen: Translate / Explain / Who's who? (your AI key looks at the page) or your own
 * question, and Save panel (the page, or what's on screen when zoomed in).
 */
export function PageSheet({ src, book, where, chapter, chapterTitle, page, crop, onClose }) {
  const [busy, setBusy] = useState('');
  const [answer, setAnswer] = useState('');
  const [q, setQ] = useState('');
  const ask = async (kind, question = '') => {
    setBusy(kind);
    setAnswer('');
    try {
      setAnswer(await askPage({ kind, question, src, book, where }));
    } catch (e) {
      setAnswer('');
      toast(e.message);
    } finally {
      setBusy('');
    }
  };
  const save = async () => {
    setBusy('save');
    try {
      const pic = (await snapshot(src, crop)) || src;
      addMemory({ book, chapter, chapterTitle, page, pic, note: answer.split('\n')[0] || '' });
      toast('Saved to your panel memories — Library → Comics');
      onClose();
    } finally {
      setBusy('');
    }
  };
  return (
    <div class="comic-sheet comic-page-sheet" role="dialog" aria-label="This page">
      <h3>This page</h3>
      <div class="chips">
        {ASKS.map(([k, label]) => (
          <button key={k} class="pill small" disabled={!!busy} onClick={() => ask(k)}>
            {busy === k ? <span class="spinner small" /> : null} {label}
          </button>
        ))}
        <button class="pill small ghost" disabled={!!busy} onClick={save}>
          {busy === 'save' ? <span class="spinner small" /> : <Icon name="bookmark" size={13} />} Save panel
        </button>
      </div>
      {answer && <div class="comic-answer">{answer}</div>}
      <form
        class="comic-ask"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) ask('own', q.trim());
        }}
      >
        <input value={q} placeholder="Ask something about this page…" onInput={(e) => setQ(e.currentTarget.value)} />
        <button class="pill small" disabled={!!busy || !q.trim()}>
          {busy === 'own' ? <span class="spinner small" /> : 'Ask'}
        </button>
      </form>
      <p class="muted small">Only this page and the story so far — no spoilers. Uses your AI key from Settings → AI.</p>
      <button class="btn secondary" onClick={onClose}>
        Done
      </button>
    </div>
  );
}

/** "Previously, in …": coming back to a comic after a while, or asked for from the reader. */
export function RecapCard({ book, upTo, onClose, auto = false }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      setText(await recapSoFar({ book, upTo }));
    } catch (e) {
      toast(e.message);
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="comic-sheet comic-recap" role="dialog" aria-label="Recap so far">
      <h3>Previously, in {book.title}</h3>
      {text ? <div class="comic-answer">{text}</div> : <p class="muted">{auto ? `It's been a while. A short recap of the story up to ${upTo}?` : `A short recap of the story up to ${upTo}.`}</p>}
      <p class="muted small">Up to {upTo} only — nothing from later chapters.</p>
      {!text && (
        <button class="btn primary" disabled={busy} onClick={go}>
          {busy ? <span class="spinner small" /> : <Icon name="sparkle" size={15} />} Recap so far
        </button>
      )}
      <button class="btn secondary" onClick={onClose}>
        {text ? `Continue · ${upTo}` : 'Not now'}
      </button>
    </div>
  );
}
