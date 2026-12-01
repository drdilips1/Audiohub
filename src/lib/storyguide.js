// Story guide without an AI key: the people and places named in the text up to your place —
// how often, where first seen, and who they appear with. Built on the phone from the words
// alone, so nothing past your place can show.

const TITLES = new Set(['Mr', 'Mrs', 'Ms', 'Miss', 'Dr', 'Doctor', 'Professor', 'Prof', 'Sir', 'Lady', 'Lord', 'Madam', 'Madame', 'Uncle', 'Aunt', 'Auntie', 'Captain', 'Colonel', 'General', 'King', 'Queen', 'Prince', 'Princess', 'Duke', 'Duchess', 'Father', 'Mother', 'Brother', 'Sister', 'Saint', 'St', 'Inspector', 'Detective', 'Officer', 'Count', 'Countess', 'Baron', 'Master', 'Mistress', 'Grandma', 'Grandpa', 'Granny']);
const STOP = new Set(
  'I Me My We Our You Your He Him His She Her It Its They Them Their This That These Those The A An And But Or Nor So Yet For If Then When Where What Who Whom Whose Which Why How There Here Now Not No Yes Oh Ah Well Okay OK Chapter Part Book Volume Prologue Epilogue Contents Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July August September October November December God Christmas Easter English French German Mum Dad Mom Mummy Daddy Sir Madam Ma Pa'.split(' ')
);
const PLACE_WORDS = /^(Street|St|Road|Rd|Lane|Avenue|Square|Hall|House|Castle|Village|Town|City|River|Forest|Wood|Woods|Park|School|Academy|College|University|Alley|Manor|Tower|Island|Isle|Mountain|Mountains|Lake|Hill|Hills|Bridge|Station|Church|Abbey|Palace|Inn|Pub|Hotel|Bay|Valley|Kingdom|Empire|Sea|Ocean|Desert|Ministry|Hospital|Prison|Harbour|Harbor|Gardens|Court|Place|Row|Terrace|Close|Drive|Cottage|Farm|Market|Cathedral|Temple|County|Province)$/;
const PLACE_BEFORE = /\b(?:in|at|to|from|into|near|towards?|through|across|outside|inside|around|reached|left|visited|beyond|of)\s+(?:the\s+)?$/i;
const PERSON_AFTER = /^\s*(?:said|says|asked|asks|replied|whispered|shouted|cried|called|answered|muttered|told|laughed|smiled|nodded|looked|turned|sighed|added|snapped|grinned|frowned|thought|knew|felt|was|had|did|would|could)\b/;
const PERSON_BEFORE = /\b(?:said|asked|replied|told|thanked|kissed|hugged|met|married)\s+$/i;

const ABBR = /^(?:Mr|Mrs|Ms|Dr|St|Prof|Jr|Sr|[\p{Lu}])\.$/u;
const JOIN = /^(?:of|de|van|von|la|le|the)$/;

/** Each paragraph's runs of capitalised words: [{ words, at (paragraph), before, after, sentenceStart }]. */
function runs(texts) {
  const out = [];
  texts.forEach((raw, at) => {
    const t = String(raw || '');
    const toks = [...t.matchAll(/[\p{L}\p{M}'’.-]+/gu)];
    let i = 0;
    while (i < toks.length) {
      const cap = (k) => toks[k] && /^[\p{Lu}]/u.test(toks[k][0]);
      if (!cap(i)) {
        i++;
        continue;
      }
      const words = [];
      let j = i;
      for (;;) {
        const w = toks[j][0];
        words.push(w);
        // A sentence ends at a full stop (not "Mr." or "J."); the run ends at any other mark or gap.
        if (/\.$/.test(w) && !ABBR.test(w)) break;
        const gap = toks[j + 1] ? t.slice(toks[j].index + w.length, toks[j + 1].index) : '';
        if (gap !== ' ') break;
        if (cap(j + 1)) j++;
        else if (JOIN.test(toks[j + 1][0]) && cap(j + 2) && t.slice(toks[j + 1].index + toks[j + 1][0].length, toks[j + 2].index) === ' ') {
          words.push(toks[j + 1][0]);
          j += 2;
        } else break;
      }
      const start = toks[i].index;
      const end = toks[j].index + toks[j][0].length;
      const before = t.slice(Math.max(0, start - 30), start);
      const clean = words.map((w) => w.replace(/[’']s$/, '').replace(/[.’'-]+$/, ''));
      out.push({ words: clean, at, before, after: t.slice(end, end + 30), sentenceStart: !before.trim() || /[.!?:"“”‘’—]\s*$/.test(before) });
      i = j + 1;
    }
  });
  return out;
}

/** Words that also appear in lower case in the text are ordinary words ("Then", "Look"), not names. */
function lowerSet(texts) {
  const s = new Set();
  for (const t of texts) for (const m of String(t || '').matchAll(/\b[\p{Ll}][\p{Ll}'’-]+\b/gu)) s.add(m[0]);
  return s;
}

/**
 * The guide: { people: [entry], places: [entry] }, entry = { name, count, first (paragraph),
 * firstChapter (1-based, when `starts` given), aka: [shorter forms], with: [names] }.
 * `texts`: the paragraphs up to your place; `starts`: paragraph indices where chapters start.
 */
export function storyGuide(texts, { starts = [], max = 40 } = {}) {
  const lower = lowerSet(texts);
  const nameish = (w) => w.length > 1 && !STOP.has(w) && !lower.has(w.toLowerCase()) && !/^[\p{Lu}]+$/u.test(w.length > 3 ? w : 'x');
  const found = new Map(); // name -> { count, first, at: Set, person, place }
  for (const r of runs(texts)) {
    let w = r.words.filter((x) => x);
    let title = '';
    while (w.length > 1 && TITLES.has(w[0].replace(/\.$/, ''))) title = w.shift().replace(/\.$/, '');
    // Trim ordinary words at either end ("Then Harry" → "Harry").
    while (w.length && !nameish(w[0]) && !TITLES.has(w[0])) w.shift();
    while (w.length && !nameish(w[w.length - 1]) && !PLACE_WORDS.test(w[w.length - 1])) w.pop();
    if (!w.length || w.length > 4) continue;
    if (w.length === 1 && !title && r.sentenceStart && !nameish(w[0])) continue;
    if (!w.some(nameish)) continue;
    const name = (title ? title + (/^(Mr|Mrs|Ms|Dr|St)$/.test(title) ? '. ' : ' ') : '') + w.join(' ');
    const e = found.get(name) || { name, count: 0, first: r.at, at: new Set(), person: 0, place: 0 };
    e.count++;
    e.at.add(r.at);
    if (title || PERSON_AFTER.test(r.after) || PERSON_BEFORE.test(r.before)) e.person++;
    if (PLACE_WORDS.test(w[w.length - 1])) e.place += 3;
    else if (PLACE_BEFORE.test(r.before)) e.place += 0.5;
    found.set(name, e);
  }
  // A one-word name that belongs to just one longer name ("Harry" → "Harry Potter") counts for it.
  const all = [...found.values()];
  for (const e of all) {
    if (e.name.includes(' ') || !found.has(e.name)) continue;
    const owners = all.filter((o) => o !== e && found.has(o.name) && o.name.split(/\s+/).some((x) => x === e.name) && !/^(Mr|Mrs|Ms|Dr)\./.test(o.name));
    if (owners.length !== 1) continue;
    const o = owners[0];
    o.count += e.count;
    o.first = Math.min(o.first, e.first);
    e.at.forEach((a) => o.at.add(a));
    o.person += e.person;
    o.place += e.place;
    (o.aka ||= []).push(e.name);
    found.delete(e.name);
  }
  const chapterOf = (p) => (starts.length ? Math.max(1, starts.filter((s) => s <= p).length) : 0);
  const kept = [...found.values()].filter((e) => e.count >= 3 || (e.place > e.person && e.count >= 2));
  const isPlace = (e) => e.place >= 1 && e.place > e.person * 1.5;
  const people = kept.filter((e) => !isPlace(e)).sort((a, b) => b.count - a.count).slice(0, max);
  const places = kept.filter(isPlace).sort((a, b) => b.count - a.count).slice(0, max);
  // Who they appear with: others named in the same paragraphs, most often first.
  for (const e of people) {
    const n = new Map();
    for (const o of people) {
      if (o === e) continue;
      let c = 0;
      for (const a of e.at) if (o.at.has(a)) c++;
      if (c) n.set(o.name, c);
    }
    e.with = [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
  }
  const shape = (e) => ({ name: e.name, count: e.count, first: e.first, firstChapter: chapterOf(e.first), aka: e.aka || [], with: e.with || [] });
  return { people: people.map(shape), places: places.map(shape) };
}

/** Plain text in pieces of about `n` words (for text without paragraphs, like the audiobook's ebook). */
export function chunks(text, n = 120) {
  const w = String(text || '').split(/\s+/);
  const out = [];
  for (let i = 0; i < w.length; i += n) out.push(w.slice(i, i + n).join(' '));
  return out;
}
