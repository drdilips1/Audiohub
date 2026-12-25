// Free dictionary for the reader: Wiktionary's definitions (no key, no AI).
// One request per word, kept for the session.

const cache = new Map();
const strip = (html) =>
  String(html || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();

// Meanings that only point at another word ("The state of being interdependent.", "Plural of
// cat.", "In a happy manner."): that word's own meaning is shown with them.
const POINTER = /^(?:(?:the )?(?:state|quality|condition|fact|act|process|property|result|instance) of (?:being )?|(?:an? |the )?(?:plural|(?:simple )?past(?: tense)?|past participle|present participle|third-person singular|comparative|superlative|alternative (?:form|spelling)|obsolete (?:form|spelling)|misspelling|abbreviation|initialism|synonym)(?: form)? of |in an? .{0,40}? (?:manner|way)$|one who |someone who |that which |(?:of|relating to|pertaining to) (?:or relating to )?)/i;
const firstLink = (html) => {
  const m = /<a [^>]*href="\/wiki\/([^"#?]+)/.exec(String(html || ''));
  try {
    return m ? decodeURIComponent(m[1]).replace(/_/g, ' ') : '';
  } catch {
    return '';
  }
};

/** The word as a dictionary wants it: no quotes or punctuation around it. */
export function cleanWord(text) {
  return String(text || '')
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .replace(/(.{2,})[’']s$/i, '$1');
}

/**
 * Wiktionary's answer → [{ language, pos, defs: [{ text, example }] }], the wanted language first
 * (then English), at most 3 parts of speech with 3 meanings each.
 */
export function readEntries(json, want = 'en') {
  if (!json || typeof json !== 'object') return [];
  const langs = Object.keys(json).sort((a, b) => (a === want ? -1 : b === want ? 1 : a === 'en' ? -1 : b === 'en' ? 1 : 0));
  const out = [];
  for (const code of langs) {
    for (const part of Array.isArray(json[code]) ? json[code] : []) {
      const defs = (part.definitions || [])
        .map((d) => {
          const text = strip(d.definition);
          const ref = text.length < 90 && POINTER.test(text) ? firstLink(d.definition) : '';
          return { text, example: strip((d.examples || [])[0] || (d.parsedExamples || [])[0]?.example || ''), ...(ref ? { ref } : {}) };
        })
        .filter((d) => d.text)
        .slice(0, 3);
      if (defs.length) out.push({ language: part.language || code, pos: part.partOfSpeech || '', defs });
      if (out.length >= 3) return out;
    }
  }
  return out;
}

async function fetchWord(word) {
  const r = await fetch(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word)}`, { headers: { Accept: 'application/json' } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`The dictionary didn't answer (${r.status})`);
  return r.json();
}

/** Meanings of a word; tries it as written, then in lower case. [] when it isn't in the dictionary. */
export async function lookUp(text, want = 'en') {
  const word = cleanWord(text);
  if (!word) return [];
  const key = `${want}:${word}`;
  if (!cache.has(key)) {
    const p = (async () => {
      let json = await fetchWord(word);
      if (!readEntries(json, want).length && word !== word.toLowerCase()) json = await fetchWord(word.toLowerCase());
      const entries = readEntries(json, want);
      // Words only pointed at: their own first meanings (two at most), shown under the pointer.
      const refs = [...new Set(entries.flatMap((e) => e.defs.map((d) => d.ref)).filter((r) => r && r.toLowerCase() !== word.toLowerCase()))].slice(0, 2);
      const meant = Object.fromEntries(
        await Promise.all(refs.map(async (r) => [r, readEntries(await fetchWord(r).catch(() => null), want)[0]?.defs.slice(0, 2).map((d) => d.text) || []])),
      );
      for (const e of entries) for (const d of e.defs) if (meant[d.ref]?.length) d.refDefs = meant[d.ref];
      return entries;
    })();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return cache.get(key);
}
