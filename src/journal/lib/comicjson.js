// The comic reader's JSON for a link. MangaDex links (full edition only) are turned into the
// reader's shapes by its module, loaded only when needed; anything else is fetched as it is.
import { getJson } from '../../lib/http.js';

export async function comicJson(url, opts = {}) {
  if (import.meta.env.VITE_EDITION !== 'store' && /^https:\/\/api\.mangadex\.org\//.test(String(url))) return (await import('../sources/mangadex.js')).comicJson(url, opts);
  return getJson(url, opts);
}
