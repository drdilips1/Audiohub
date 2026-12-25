// Comic Vine: a comic series' publisher, start year, issue count, summary and cover, with your own free
// API key (comicvine.gamespot.com/api). One lookup per series, kept for a week.
import { getJson, qs } from './http.js';
import { remembered } from './answers.js';
import { settings } from './store.js';
import { matches, mainTitle } from './match.js';

export const cvKey = () => String(settings.get().comicvineKey || '').trim();

const strip = (html) =>
  String(html || '')
    .replace(/<(script|style|table|figure)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/** Series name from a comic's title: "Saga #12 (2013)" → "Saga". */
export const seriesName = (title) => mainTitle(String(title || '').replace(/\s+(?:#|vol\.?\s*|volume\s+|issue\s+)\d.*$/i, '').replace(/\s*\(\d{4}\)\s*$/, '')).trim();

/** The best volume for a title: same name (all its words, nothing more), most issues first. */
export function pickVolume(results, title) {
  const name = seriesName(title);
  const same = (results || []).filter((v) => v?.name && matches(name, v.name) && matches(v.name, name));
  same.sort((a, b) => (b.count_of_issues || 0) - (a.count_of_issues || 0));
  const v = same[0];
  if (!v) return null;
  return {
    name: v.name,
    publisher: v.publisher?.name || '',
    year: v.start_year || '',
    issues: v.count_of_issues || 0,
    summary: strip(v.deck) || strip(v.description).slice(0, 900),
    cover: v.image?.medium_url || v.image?.original_url || '',
    link: v.site_detail_url || '',
  };
}

export async function comicInfo(title) {
  const key = cvKey();
  const name = seriesName(title);
  if (!key || !name) return null;
  return remembered(`cv:${name.toLowerCase()}`, 7 * 864e5, async () => {
    const url =
      'https://comicvine.gamespot.com/api/search/?' +
      qs({ api_key: key, format: 'json', resources: 'volume', query: name, limit: 10, field_list: 'name,start_year,publisher,count_of_issues,deck,description,image,site_detail_url' });
    const d = await getJson(url, { timeout: 15000 });
    if (d?.status_code === 100) throw new Error('Comic Vine says the API key is wrong');
    return pickVolume(d?.results, title);
  });
}
