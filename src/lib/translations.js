// A book's title in another language ("Project Hail Mary" → German "Der Astronaut"), from Wikidata,
// so sources can be searched for that language's releases too. Only asked when the user picked a
// results language other than English (Settings → Addons → Results language).
import { getJson, qs } from './http.js';
import { persisted } from './store.js';
import { words } from './match.js';

const API = 'https://www.wikidata.org/w/api.php';
const kept = persisted('titleIn', {});
const DAY = 864e5;

const fold = (s) => words(s).join(' ');
const lastName = (author) => words(String(author || '').split(/,|&|\band\b|;/)[0]).pop() || '';

/** Of Wikidata's search hits, the one by this author: their surname in its description or its author (P50). */
export async function pickWork(hits, author, lang, get = getJson) {
  const last = lastName(author);
  if (!hits.length || !last) return '';
  const ids = hits.map((h) => h.id);
  const d = await get(`${API}?` + qs({ action: 'wbgetentities', ids: ids.join('|'), props: 'labels|claims', languages: `${lang}|en`, format: 'json', origin: '*' }));
  const ents = d?.entities || {};
  const label = (id) => ents[id]?.labels?.[lang]?.value || '';
  // "2021 novel by Andy Weir"
  let id = hits.find((h) => label(h.id) && words(h.description || '').includes(last))?.id;
  if (!id) {
    // The authors named on each work, then their names.
    const authorsOf = (wid) => (ents[wid]?.claims?.P50 || []).map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
    const people = [...new Set(ids.flatMap(authorsOf))].slice(0, 20);
    if (people.length) {
      const p = await get(`${API}?` + qs({ action: 'wbgetentities', ids: people.join('|'), props: 'labels', languages: 'en', format: 'json', origin: '*' }));
      const named = (pid) => words(p?.entities?.[pid]?.labels?.en?.value || '').includes(last);
      id = ids.find((wid) => label(wid) && authorsOf(wid).some(named));
    }
  }
  return id ? label(id) : '';
}

/** The book's title in `lang` ('' when Wikidata doesn't have it, it's the same, or nothing answers). */
export async function translatedTitle(title, author, lang) {
  if (!title || !author || !lang || lang === 'en') return '';
  const key = `${lang}|${fold(title)}|${fold(author)}`;
  const old = kept.get()[key];
  if (old && Date.now() - old.at < (old.t ? 90 : 7) * DAY) return old.t;
  let t = '';
  try {
    const s = await getJson(`${API}?` + qs({ action: 'wbsearchentities', search: title, language: 'en', uselang: 'en', type: 'item', limit: 7, format: 'json', origin: '*' }), { timeout: 8000 });
    t = await pickWork(s?.search || [], author, lang);
    if (fold(t) === fold(title)) t = '';
  } catch {
    return ''; // not kept: asked again next time
  }
  const all = { ...kept.get(), [key]: { t, at: Date.now() } };
  // The 300 most recent are plenty.
  const keys = Object.keys(all);
  if (keys.length > 300) for (const k of keys.sort((a, b) => all[a].at - all[b].at).slice(0, keys.length - 300)) delete all[k];
  kept.set(all);
  return t;
}
