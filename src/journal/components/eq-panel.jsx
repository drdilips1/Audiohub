import { useState } from 'preact/hooks';
import * as player from '../lib/player.js';
import { settings, useStore } from '../../lib/store.js';
import { EQ_BANDS, EQ_MAX, EQ_PRESETS, FLAT, cleanEq, presetOf } from '../../lib/lockbuttons.js';

/**
 * The 10-band equalizer (Android), in the speed sheet: presets, ten sliders (−12…+12 dB) and
 * where the change goes — this book, or every book without its own curve. Podcasts use "All books".
 */
export function EqPanel({ book }) {
  useStore(player.bookPrefs);
  const st = useStore(settings);
  const pod = book?.source === 'pod';
  const [scope, setScope] = useState(pod ? 'all' : 'book');
  const gains = scope === 'all' ? cleanEq(st.eq) : player.eqFor(book);
  const preset = presetOf(gains);
  const set = (g) => player.setEq(g, scope === 'all');
  const band = (i, v) => set(gains.map((x, j) => (j === i ? v : x)));

  return (
    <div class="eq-panel">
      <div class="set-row">
        <div>
          <b>Equalizer · {scope === 'all' ? 'all books' : 'this book'}</b>
          <small>{preset || 'Your own'} · −12 to +12 dB</small>
        </div>
      </div>
      <div class="chips">
        {EQ_PRESETS.map(([name, g]) => (
          <button class={'pill small' + (preset === name ? ' active' : '')} onClick={() => set(g)}>
            {name}
          </button>
        ))}
      </div>
      <div class="eq-bands" role="group" aria-label="Equalizer bands">
        {EQ_BANDS.map((f, i) => (
          <label class="eq-band">
            <input
              type="range"
              min={-EQ_MAX}
              max={EQ_MAX}
              step="1"
              value={gains[i]}
              aria-label={`${f}Hz`}
              aria-valuetext={`${gains[i] > 0 ? '+' : ''}${gains[i]} dB`}
              onInput={(e) => band(i, +e.currentTarget.value)}
            />
            <span>{f}</span>
          </label>
        ))}
      </div>
      <div class="eq-scale">
        <span>bass</span>
        <span>voice</span>
        <span>treble</span>
      </div>
      <div class="eq-seg">
        {!pod && (
          <button class={scope === 'book' ? 'active' : ''} onClick={() => setScope('book')}>
            This book
          </button>
        )}
        <button class={scope === 'all' ? 'active' : ''} onClick={() => setScope('all')}>
          All books
        </button>
        <button onClick={() => set(FLAT)}>Reset</button>
      </div>
    </div>
  );
}
