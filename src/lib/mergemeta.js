// A source's own details + what the details lookup found (Audible, Apple, Google…).
// The lookup describes *an edition* of the book. For a particular recording — LibriVox, the
// Internet Archive, Gutenberg audio — its narrator, length, year and publisher are another
// edition's: a LibriVox "Art of War" showed Audible's Joe Mantegna, 1 h 12 m, 2006 (29 Nov).
const RECORDINGS = new Set(['lv', 'ia', 'gba']);

export function mergeMeta(d, meta) {
  if (!meta) return d;
  const cloudItem = d.source === 'tb' || d.source === 'rd';
  const recording = RECORDINGS.has(d.source);
  return {
    ...d,
    title: cloudItem && meta.title ? meta.title : d.title,
    author: (cloudItem && meta.author) || d.author || meta.author || '',
    cover: d.cover || meta.cover || '',
    description: d.description && !/audio files? in your/i.test(d.description) ? d.description : meta.description || d.description,
    narrator: d.narrator || (recording ? '' : meta.narrator) || '',
    series: d.series || meta.series || '',
    year: d.year || (recording ? '' : meta.year) || '',
    duration: d.duration || (recording ? 0 : meta.runtime) || 0,
    publisher: recording ? d.publisher || '' : meta.publisher || d.publisher || '',
    metaSource: meta.source,
  };
}

/** LibriVox readers of a recording, as one line ("Moira Fogarty" / "LibriVox volunteers"). */
export function librivoxReaders(sections = []) {
  const names = [...new Set(sections.flatMap((s) => (s.readers || []).map((r) => String(r.display_name || '').trim())).filter(Boolean))];
  if (!names.length) return '';
  return names.length > 3 ? 'LibriVox volunteers' : names.join(', ');
}
