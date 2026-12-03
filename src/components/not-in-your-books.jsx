// Store edition, a book page with no copy found: no "where to get it" — your own places instead.
import { Icon } from './icons.jsx';
import { nav } from '../lib/nav.js';
import { openSearch } from '../screens/Discover.jsx';
import * as ia from '../sources/archive.js';
import { openExternal } from '../sources/summaries.js';

/** Where a book can be bought or borrowed (search pages on each store, by title and author). */
export function storeLinks(title, author = '') {
  const q = encodeURIComponent([title, author].filter(Boolean).join(' '));
  return [
    ['Audible', `https://www.audible.com/search?keywords=${q}`, 'Audiobook'],
    ['Libro.fm', `https://libro.fm/search?q=${q}`, 'Audiobook · supports bookshops'],
    ['Spotify', `https://open.spotify.com/search/${q}/audiobooks`, 'Audiobook'],
    ['Google Play Books', `https://play.google.com/store/search?q=${q}&c=books`, 'Audiobook & ebook'],
    ['Kobo', `https://www.kobo.com/search?query=${q}`, 'Audiobook & ebook'],
    ['Kindle', `https://www.amazon.com/s?k=${q}&i=digital-text`, 'Ebook'],
    ['A library near you', `https://search.worldcat.org/search?q=${q}`, 'Borrow (WorldCat)'],
  ];
}

/** Open Settings on one group's page (e.g. 'cloud' = Bring your books in the store edition). */
export function openSettingsGroup(id) {
  nav.tab('settings');
  setTimeout(() => window.dispatchEvent(new CustomEvent('ay:settings-group', { detail: id })), 0);
}

export function NotInYourBooks({ title, author = '' }) {
  return (
    <div>
      <b>Not in your books yet</b>
      <p class="muted">Add it to your Audiobookshelf or a phone folder, or bring your own source.</p>
      <div class="chips">
        <button class="chip-btn" onClick={() => openSearch(title)}>
          <Icon name="search" size={14} /> Search your books
        </button>
        <button class="chip-btn" onClick={() => openSettingsGroup('cloud')}>
          <Icon name="plus" size={14} /> Bring your books
        </button>
        <button class="chip-btn" onClick={() => nav.push('shelf', { title: 'Free audiobooks', subtitle: `Free recordings for “${title}”`, load: () => ia.search(title) })}>
          <Icon name="headphones" size={14} /> Free classics
        </button>
      </div>
      <p class="set-group">Get it from</p>
      {storeLinks(title, author).map(([name, url, what]) => (
        <button class="buy-row" onClick={() => openExternal(url)}>
          <div>
            <b>{name}</b>
            <small>{what}</small>
          </div>
          <Icon name="external" size={16} />
        </button>
      ))}
    </div>
  );
}
