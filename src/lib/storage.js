// Settings → Storage: what AudioYam keeps on the phone, grouped and biggest first, so you can see
// where 1.6 GB went (comics kept for offline reading, voices, Live Text models…) and remove what
// you don't need. Pure: the sizes come from the phone (InkwellWeb.storageUsage) and the app's own
// lists (kept ebooks, offline chapters, added files).

/** A voice or Live Text model folder's name, as a person would say it. */
export function voiceLabel(id = '') {
  const s = String(id);
  const whisper = /whisper[-_.]?([a-z0-9.]+)/i.exec(s);
  if (whisper) return `Live Text model (${whisper[1].replace(/^[-_.]/, '')})`;
  if (/sense-?voice|zipformer|paraformer|moonshine|transducer|asr/i.test(s)) return 'Live Text model';
  const piper = /piper-([a-z]{2})_([A-Z]{2})-([a-z0-9_]+?)-(x_low|low|medium|high)/i.exec(s);
  if (piper) return `Voice: ${piper[3].replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())} (${piper[1]}-${piper[2]})`;
  return `Voice: ${s.replace(/^(vits|kokoro|matcha)-/i, '').replace(/[-_]+/g, ' ')}`;
}

/**
 * The Storage screen's groups, biggest first: [{ key, label, note, bytes, items }].
 * `parts`: { native: storageUsage() answer, ebooks: [{ uid, title, format, bytes }], chapters:
 * [{ id, title, bytes }], imported: [{ uid, title, name }] }. Empty groups are left out.
 */
export function storageGroups({ native = {}, ebooks = [], chapters = [], imported = [] } = {}) {
  const byName = new Map((native.books || []).map((b) => [b.name, Number(b.bytes) || 0]));
  const sum = (list) => list.reduce((a, x) => a + (Number(x.bytes) || 0), 0);
  // In Downloads/Audiohub (the phone's own storage, not the app's): a group of their own.
  const all = ebooks.map((e) => ({ id: e.uid, label: e.title || 'Ebook', sub: e.format || '', bytes: Number(e.bytes) || 0, shared: !!e.shared, kind: 'kept' }));
  const kept = all.filter((e) => !e.shared);
  const comics = kept.filter((e) => /^CB[ZR]$/.test(e.sub));
  const books = kept.filter((e) => !/^CB[ZR]$/.test(e.sub));
  const allAdded = imported.map((b) => ({ id: b.uid, label: b.title || b.name, sub: b.format || '', bytes: b.shared ? Number(b.bytes) || 0 : byName.get(b.name) || 0, shared: !!b.shared, kind: 'added' }));
  const added = allAdded.filter((b) => !b.shared);
  const shared = [...all.filter((e) => e.shared), ...allAdded.filter((b) => b.shared)];
  const voices = (native.voices || []).map((v) => ({ id: v.id, label: voiceLabel(v.id), bytes: Number(v.bytes) || 0 }));
  const chap = chapters.map((c) => ({ id: c.id, label: c.title || 'Chapter', bytes: Number(c.bytes) || 0 }));
  const groups = [
    { key: 'comics', label: 'Comics kept to read offline', note: 'Opened or saved in the app. Removing one: it downloads again next time you open it.', items: comics },
    { key: 'ebooks', label: 'Ebooks kept to read offline', note: 'Opened or saved in the app. Removing one: it downloads again next time you open it.', items: books },
    { key: 'chapters', label: 'Manga chapters downloaded', note: 'Read without internet. Removing one: it reads online again.', items: chap },
    { key: 'added', label: 'Files you added', note: 'Copies of EPUB / PDF / comic files you added or saved (the app keeps its own copy).', items: added },
    { key: 'voices', label: 'Voices and Live Text models', note: 'Downloaded for read-aloud and Live Text. Removing one: download it again in Settings when you want it.', items: voices },
    { key: 'temp', label: 'Temporary files', note: 'Read-aloud audio, pictures for sharing, download cache — made again when needed.', bytes: Number(native.temp) || 0, clear: 'temp' },
    { key: 'update', label: 'Old app updates', note: 'Downloaded updates, already installed (now removed by themselves at start).', bytes: Number(native.update) || 0, clear: 'update' },
    { key: 'shared', label: 'Comics & ebooks in Downloads/Audiohub', note: "In your phone's own storage (Files app → Downloads → Audiohub), not the app's — one copy, opened by other apps too. Remove deletes the file.", items: shared, outside: true },
    { key: 'downloads', label: 'Audiobooks downloaded (older phones)', note: 'On Android 9 and older, downloads are kept inside the app: remove them on each book page.', bytes: Number(native.downloads) || 0 },
  ]
    .map((g) => ({ ...g, items: (g.items || []).sort((a, b) => b.bytes - a.bytes), bytes: g.items ? sum(g.items) : g.bytes }))
    .filter((g) => g.bytes > 0 || g.items?.length);
  return groups.sort((a, b) => b.bytes - a.bytes);
}

/** "1.6 GB", "240 MB", "12 KB". */
export function fmtBytes(n = 0) {
  n = Number(n) || 0;
  if (n >= 1e9) return `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)} GB`;
  if (n >= 1e6) return `${Math.round(n / 1e6)} MB`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} KB`;
  return `${n} B`;
}
