// Reader presets: font, size, spacing, margins, justify and theme saved under a name and
// switched in one tap (the reader's Text panel). Day, In bed and Big print to start.

export const PRESET_KEYS = ['readerFont', 'readerSize', 'readerLine', 'readerMargin', 'readerJustify', 'readerTheme', 'nightLight'];

export const DEFAULT_PRESETS = [
  { name: 'Day', readerFont: 'serif', readerSize: 19, readerLine: 1.72, readerMargin: 24, readerJustify: true, readerTheme: 'paper', nightLight: false },
  { name: 'In bed', readerFont: 'serif', readerSize: 20, readerLine: 1.95, readerMargin: 24, readerJustify: true, readerTheme: 'night', nightLight: true },
  { name: 'Big print', readerFont: 'sans', readerSize: 24, readerLine: 1.95, readerMargin: 12, readerJustify: false, readerTheme: 'paper', nightLight: false },
];

const DEFAULTS = { readerFont: 'serif', readerSize: 19, readerLine: 1.72, readerMargin: 24, readerJustify: true, readerTheme: 'night', nightLight: false };
const val = (st, k) => (st[k] ?? DEFAULTS[k]);

export const presetsOf = (st) => st.readerPresets || DEFAULT_PRESETS;

/** The look now, as a preset (without a name). */
export const lookOf = (st) => Object.fromEntries(PRESET_KEYS.map((k) => [k, val(st, k)]));

/** The preset that matches the look now, or -1. */
export function presetIndex(st) {
  const same = (p, k) => (k === 'readerLine' ? Math.abs(val(p, k) - val(st, k)) < 0.01 : typeof DEFAULTS[k] === 'boolean' ? !!val(p, k) === !!val(st, k) : val(p, k) === val(st, k));
  return presetsOf(st).findIndex((p) => PRESET_KEYS.every((k) => same(p, k)));
}

/** Settings patch to apply a preset (also leaves "off until morning" behind). */
export const applyPreset = (p) => ({ ...Object.fromEntries(PRESET_KEYS.map((k) => [k, val(p, k)])), nightLightSkip: 0 });

/** One line for a preset card: "Literata 18". */
export const presetLine = (p, fonts) => `${(fonts.find(([f]) => f === val(p, 'readerFont')) || [, 'Serif'])[1].split(' ')[0]} ${val(p, 'readerSize')}${val(p, 'nightLight') ? ' · warm' : ''}`;
