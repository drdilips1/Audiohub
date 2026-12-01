// Audiobook + ebook: which ebook really is this book. Each candidate (best source first) is
// downloaded and checked (title, author, its own details) before the row is offered, so a tap on
// Get both never links a summary, another edition or another language (user, 1 Dec: "sometimes it
// works, sometimes it doesn't").

/**
 * The first candidate that passes `check` (resolves truthy; throws or false = no), trying at most
 * `max`. `skip(eb)`: already known not to fit. Resolves { eb, tried } (eb null when none fits).
 */
export async function firstFitting(candidates, check, { max = 3, skip = () => false, alive = () => true } = {}) {
  const tried = [];
  for (const eb of candidates) {
    if (tried.length >= max || !alive()) break;
    if (!eb || skip(eb)) continue;
    tried.push(eb.uid);
    try {
      if (await check(eb)) return { eb, tried };
    } catch {
      // didn't download, or not this book: the next one
    }
  }
  return { eb: null, tried };
}

/** Already settled for this audiobook? The linked ebook, when it's one of the candidates (or picked by you). */
export function knownPair(links, uids, candidates) {
  for (const uid of uids) {
    const l = links?.[uid];
    if (!l) continue;
    const hit = candidates.find((c) => c?.uid === l.uid);
    if (hit) return hit;
    if (l.picked) return l;
  }
  return null;
}
