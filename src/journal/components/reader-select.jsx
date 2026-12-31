import { useEffect, useState } from 'preact/hooks';
import { askAi, aiReady, aiHint, aiOn } from '../lib/ai.js';
import { toast } from './common.jsx';
import { spoilerRule } from '../lib/askbook.js';
import { Answer } from '../screens/Ask.jsx';
import { LANGS, lang, trCfg, targetFor, translateText, speakText, stopSpeakingText } from '../lib/translate.js';
import { useStore, settings } from '../../lib/store.js';
import { HL_COLORS, colorOf } from '../../lib/highlights.js';
import { lookUp } from '../../lib/dictionary.js';

/** The four highlight colours as dots; `on` is the chosen one. */
export function HlDots({ on, onPick }) {
  return (
    <span class="hl-dots" role="group" aria-label="Highlight colour">
      {HL_COLORS.map(([c, name]) => (
        <button class={`hl-dot c-${c}` + (on === c ? ' on' : '')} aria-label={name} aria-pressed={on === c} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(c)} />
      ))}
    </span>
  );
}

const clip = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);

/** What each AI button asks, given the selected words and their sentence/paragraph. */
const PROMPTS = {
  explain: ({ text, context, book }) =>
    `From the book "${book.title}"${book.author ? ` by ${book.author}` : ''}. Explain this passage in simple, plain language, under 120 words. If it depends on something earlier in the book, say so briefly.\n\nPassage: """${clip(text, 1500)}"""`,
  define: ({ text, context, book }) =>
    `Define "${clip(text, 80)}" as it is used here (from "${book.title}"): """${clip(context, 500)}"""\nGive the meaning in this context, the part of speech, and one simple example sentence. Under 70 words. Answer in the same language as the word.`,
  ask: ({ text, book, question }) =>
    `From the book "${book.title}"${book.author ? ` by ${book.author}` : ''}, this passage: """${clip(text, 1500)}"""\n\nQuestion: ${question}\nAnswer clearly in under 150 words. Say when something isn't in the passage and comes from general knowledge.`,
};
const TITLES = { explain: 'Explain', define: 'Meaning here', dict: 'Dictionary', translate: 'Translate', ask: 'Ask about this' };

/**
 * The bar for selected words, fixed at the bottom (it doesn't move about or cover the
 * words): snap the selection to the sentence / paragraph or add the next sentence, then
 * Highlight or ask the AI.
 */
export function SelectionBar({ sel, onAction, onGrow, audio = false }) {
  const single = !/\s/.test(sel.text.trim());
  const words = sel.text.trim().split(/\s+/).length;
  const keep = (e) => e.preventDefault(); // tapping the bar mustn't clear the selection
  const color = useStore(settings).hlColor || 'yellow';
  return (
    <div class="sel-dock" onMouseDown={keep} onTouchStart={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      <div class="sel-grow">
        <small>{words} word{words > 1 ? 's' : ''}</small>
        <button onMouseDown={keep} onClick={() => onGrow('sentence')}>Sentence</button>
        <button onMouseDown={keep} onClick={() => onGrow('paragraph')}>Paragraph</button>
        <button onMouseDown={keep} onClick={() => onGrow('more')}>+ Next</button>
      </div>
      <div class="sel-bar">
        {/* A dot highlights in that colour at once (and is remembered for the Highlight button). */}
        <HlDots on={color} onPick={(c) => (settings.patch({ hlColor: c }), onAction('highlight', c))} />
        <button class={`hl-btn c-${color}`} onClick={() => onAction('highlight', color)}>
          Highlight
        </button>
        {/* Play from here (owner, 31 Dec, after AudioBooth): the audiobook from the selected words. */}
        {audio && <button onClick={() => onAction('listen')}>▶ Play from here</button>}
        {/* One word: the free dictionary (no AI key needed); the AI's meaning-in-context is a tap away there. */}
        {single && <button onClick={() => onAction('dict')}>Define</button>}
        {aiOn() && (
          <>
            <button onClick={() => onAction('explain')}>Explain</button>
            {!single && <button onClick={() => onAction('define')}>Meaning</button>}
            <button onClick={() => onAction('ask')}>Ask</button>
            <button onClick={() => onAction('translate')}>Translate</button>
          </>
        )}
      </div>
    </div>
  );
}

/** The AI answer for a selection (or a question box for Ask). */
export function AiSheet({ kind: firstKind, text, context, book, onClose, onKeep }) {
  const [kind, setKind] = useState(firstKind);
  const [entries, setEntries] = useState(null); // the dictionary's meanings
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const tr = useStore(trCfg);
  const [to, setTo] = useState(() => targetFor(text));
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => () => speaking && stopSpeakingText(), [speaking]);
  const run = async (q = '', into = to, k = kind) => {
    if (k === 'dict') {
      setBusy(true);
      try {
        const found = await lookUp(text, String(book.language || 'en').slice(0, 2).toLowerCase());
        setEntries(found);
        setAnswer(found.map((e) => `${e.pos ? e.pos.toLowerCase() + ': ' : ''}${e.defs.map((d) => d.text).join('; ')}`).join('\n'));
      } catch (e) {
        setEntries([]);
        toast(e.message);
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!aiReady()) return toast(aiHint());
    setBusy(true);
    try {
      if (kind === 'translate') return setAnswer(await translateText(text, into));
      const rule = spoilerRule(book);
      setAnswer((await askAi(PROMPTS[k]({ text, context, book, question: q }) + (rule ? `\n\n${rule}` : ''))).trim());
    } catch (e) {
      setAnswer('');
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };
  // Explain / Define / Translate answer straight away.
  useEffect(() => {
    if (kind !== 'ask') run();
  }, []);
  return (
    <div class="reader-panel sel-sheet">
      <div class="sel-sheet-head">
        <h3>{TITLES[kind]}</h3>
        <button class="link-btn" onClick={onClose}>
          Close
        </button>
      </div>
      <blockquote class="sel-quote">{clip(text, 300)}</blockquote>
      {kind === 'translate' && (
        <div class="tr-langs one-row">
          {LANGS.map(([code, name, own]) => (
            <button
              class={'pill small' + (code === to ? ' active' : '')}
              onClick={() => {
                if (code === to) return;
                setTo(code);
                if (code !== 'en') trCfg.patch({ to: code }); // remembered for next time
                setAnswer('');
                run('', code);
              }}
            >
              {own}
            </button>
          ))}
        </div>
      )}
      {kind === 'ask' && !answer && (
        <form
          class="sel-ask"
          onSubmit={(e) => {
            e.preventDefault();
            if (question.trim()) run(question.trim());
          }}
        >
          <input value={question} onInput={(e) => setQuestion(e.currentTarget.value)} placeholder="What would you like to know?" autofocus />
          <button class="btn primary" disabled={!question.trim() || busy}>
            Ask
          </button>
        </form>
      )}
      {busy ? (
        <p class="muted">
          <span class="spinner small" /> {kind === 'dict' ? 'Looking it up…' : 'Thinking…'}
        </p>
      ) : kind === 'dict' && !answer ? (
        <>
          <p class="muted">{entries ? 'Not in the free dictionary.' : ''}</p>
          {aiOn() && entries && (
            <button class="btn secondary" onClick={() => (setKind('define'), setAnswer(''), run('', to, 'define'))}>
              Meaning here (AI)
            </button>
          )}
        </>
      ) : answer ? (
        <>
          {kind === 'dict' ? (
            <div class="sel-answer dict">
              {entries.map((e) => (
                <div class="dict-part">
                  <small class="muted">
                    {e.pos}
                    {e.language && e.language !== 'English' ? ` · ${e.language}` : ''}
                  </small>
                  <ol>
                    {e.defs.map((d) => (
                      <li>
                        {d.text}
                        {d.refDefs && (
                          <span class="dict-ref">
                            <b>{d.ref}</b>: {d.refDefs.join(' · ')}
                          </span>
                        )}
                        {d.example && <i class="dict-ex"> “{d.example}”</i>}
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
              <small class="muted">From Wiktionary</small>
            </div>
          ) : (
            <div class="sel-answer">
              <Answer text={answer} />
            </div>
          )}
          {kind === 'dict' && aiOn() && (
            <button class="link-btn" onClick={() => (setKind('define'), setAnswer(''), run('', to, 'define'))}>
              Meaning here (AI)
            </button>
          )}
          <div class="btn-row">
            {kind === 'translate' && (
              <button
                class="btn primary"
                onClick={() => {
                  if (speaking) return stopSpeakingText(), setSpeaking(false);
                  setSpeaking(true);
                  speakText(answer, to).catch((e) => (toast(e.message), setSpeaking(false)));
                }}
              >
                {speaking ? '■ Stop' : `🔊 Listen in ${lang(to)[1]}`}
              </button>
            )}
            {kind === 'translate' && (
              <button class="pill small" onClick={() => trCfg.patch({ male: !tr.male })} title="Voice">
                {tr.male ? '♂ Male voice' : '♀ Female voice'}
              </button>
            )}
            <button class="btn secondary" onClick={() => onKeep(answer)}>
              Highlight + keep this as a note
            </button>
            <button
              class="link-btn"
              onClick={() => navigator.clipboard?.writeText(answer).then(() => toast('Copied'), () => toast('Couldn’t copy'))}
            >
              Copy
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

/** Tapping a highlight: its colour and note (editable), Ask AI, remove. */
export function HighlightSheet({ h, onSave, onRemove, onAi, onClose, onColor }) {
  const [note, setNote] = useState(h.note || '');
  const [color, setColor] = useState(colorOf(h));
  return (
    <div class="reader-panel sel-sheet">
      <div class="sel-sheet-head">
        <h3>Highlight</h3>
        <button class="link-btn" onClick={onClose}>
          Close
        </button>
      </div>
      <blockquote class={`sel-quote hl-edge c-${color}`}>{clip(h.text, 400)}</blockquote>
      <HlDots on={color} onPick={(c) => (setColor(c), onColor(c))} />
      <textarea class="hl-note" rows={3} placeholder="Add a note…" value={note} onInput={(e) => setNote(e.currentTarget.value)} />
      <div class="btn-row">
        <button class="btn primary" onClick={() => onSave(note.trim())}>
          Save
        </button>
        <button class="btn secondary" onClick={onAi}>
          Explain
        </button>
        <button class="link-btn danger" onClick={onRemove}>
          Remove
        </button>
      </div>
    </div>
  );
}
