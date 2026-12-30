// Books from the top lists (Discover → Lists): a title and an author. Their page gets Open Library's
// description and cover; the app finds copies to play or read like for any other book.
import { getJson, qs } from '../lib/http.js';

export async function details(book) {
  try {
    const last = String(book.author || '').split(/\s+/).pop();
    const d = await getJson('https://openlibrary.org/search.json?' + qs({ title: book.title, author: last, limit: 1, fields: 'key,cover_i' }), { timeout: 20000 });
    const doc = d.docs?.[0];
    if (!doc) return book;
    const w = await getJson(`https://openlibrary.org${doc.key}.json`, { timeout: 20000 });
    const desc = typeof w.description === 'string' ? w.description : w.description?.value || '';
    return {
      ...book,
      description: book.description || desc.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/-{5,}[\s\S]*$/, '').trim(),
      subjects: (w.subjects || []).filter((x) => typeof x === 'string' && !/[:=]/.test(x) && x.length < 40).slice(0, 10),
      cover: book.cover || (doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : ''),
      link: `https://openlibrary.org${doc.key}`,
    };
  } catch {
    return book;
  }
}
