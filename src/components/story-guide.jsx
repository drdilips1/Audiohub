// Story guide without an AI key: people and places from the text up to your place (lib/storyguide.js).
// "So far" offers the AI recap when a key is on.
import { useEffect, useState } from 'preact/hooks';
import { storyGuide } from '../lib/storyguide.js';
import { hashHue } from '../lib/format.js';

/** `load()` → { texts, starts } (only what you've reached); `upTo`: "Up to ch. 8"; `soFar`: the AI recap, or null. */
export function StoryGuide({ load, upTo = '', soFar = null }) {
  const [tab, setTab] = useState('people');
  const [g, setG] = useState(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    // After the panel has drawn: long books take a moment.
    const t = setTimeout(() => {
      try {
        const { texts, starts } = load();
        setG(storyGuide(texts, { starts }));
      } catch {
        setG({ people: [], places: [] });
      }
    }, 30);
    return () => clearTimeout(t);
  }, []);
  const list = tab === 'places' ? g?.places : g?.people;
  const shown = (list || []).filter((e) => !q || `${e.name} ${e.aka.join(' ')}`.toLowerCase().includes(q.toLowerCase()));
  const where = (e) => (e.firstChapter ? `First seen ch. ${e.firstChapter}` : '');
  return (
    <div class="guide">
      <div class="guide-tabs">
        <button class={'pill small' + (tab === 'people' ? ' active' : '')} onClick={() => setTab('people')}>
          People
        </button>
        <button class={'pill small' + (tab === 'places' ? ' active' : '')} onClick={() => setTab('places')}>
          Places
        </button>
        {soFar && (
          <button class="pill small" onClick={soFar}>
            So far
          </button>
        )}
        {upTo && <span class="guide-upto">{upTo}</span>}
      </div>
      {!g ? (
        <p class="muted">
          <span class="spinner small" /> Reading the names in the book so far…
        </p>
      ) : !list.length ? (
        <p class="muted">{tab === 'places' ? 'No places stand out yet.' : 'No names stand out yet — read a little further.'}</p>
      ) : (
        <>
          {list.length > 12 && <input class="notes-search" type="search" placeholder={tab === 'places' ? 'Find a place' : 'Find someone'} value={q} onInput={(e) => setQ(e.currentTarget.value)} />}
          <div class="guide-list">
            {shown.map((e) => (
              <div class="guide-row">
                <span class="guide-av" style={{ '--h': hashHue(e.name) }} aria-hidden="true">
                  {e.name.replace(/^(Mr|Mrs|Ms|Dr|St)\.\s+/, '')[0]}
                </span>
                <span>
                  <b>
                    {e.name} <span class="guide-n">{e.count}×</span>
                  </b>
                  <small>{[where(e), e.aka.length && `also “${e.aka.join('”, “')}”`, e.with.length && `often with ${e.with.join(', ')}`].filter(Boolean).join(' · ')}</small>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
      <p class="muted small">Found on the phone from the names in the text up to your place — nothing later, no AI needed.</p>
    </div>
  );
}
