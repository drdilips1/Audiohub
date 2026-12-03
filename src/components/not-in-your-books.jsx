// Store edition, a book page with no copy found: no "where to get it" — your own places instead.
import { Icon } from './icons.jsx';
import { nav } from '../lib/nav.js';
import { openSearch } from '../screens/Discover.jsx';
import * as ia from '../sources/archive.js';

/** Open Settings on one group's page (e.g. 'cloud' = Bring your books in the store edition). */
export function openSettingsGroup(id) {
  nav.tab('settings');
  setTimeout(() => window.dispatchEvent(new CustomEvent('ay:settings-group', { detail: id })), 0);
}

export function NotInYourBooks({ title }) {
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
    </div>
  );
}
