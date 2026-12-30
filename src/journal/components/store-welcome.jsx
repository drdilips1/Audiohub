// Store edition, a new install with nothing added yet: where to start, at the top of Home.
// Gone once you add your server, a folder or anything else (or tap Not now).
import { Icon } from '../../components/icons.jsx';
import { nav } from '../lib/nav.js';
import { abs, addons, debrid, persisted, useStore } from '../../lib/store.js';
import { localCfg } from '../sources/local.js';
import { openSettingsGroup } from '../lib/settingsgroups.js';
import * as ia from '../../sources/archive.js';

const dismissed = persisted('storeWelcomeDone', false);

/** Nothing of yours added yet (no server, folder, addon or cloud key). */
export const nothingAdded = ({ absCfg, loc, list, deb }) =>
  !absCfg.token && !(loc.folders || []).length && !(loc.imported || []).length && !list.length && !['torbox', 'realdebrid', 'alldebrid', 'premiumize', 'debridlink'].some((k) => deb[k]);

export function StoreWelcome() {
  const done = useStore(dismissed);
  const absCfg = useStore(abs);
  const loc = useStore(localCfg);
  const list = useStore(addons);
  const deb = useStore(debrid);
  if (done || !nothingAdded({ absCfg, loc, list, deb })) return null;
  const go = [
    ['server', 'Connect Audiobookshelf', 'Your own audiobook server', () => openSettingsGroup('books')],
    ['folder', 'Add a folder on this phone', 'Audiobooks, EPUB, PDF and comics you have', () => openSettingsGroup('books')],
    ['headphones', 'Listen free', 'Public-domain classics, read by volunteers', () => nav.push('shelf', { title: 'Free audiobooks', subtitle: 'LibriVox via Internet Archive', load: ia.popular })],
    ['plus', 'Bring your books', 'An addon link, a catalog or a service key', () => openSettingsGroup('cloud')],
  ];
  return (
    <section class="store-welcome">
      <h2>Welcome to AudioYam</h2>
      <p class="muted">A player for the books you already have. Start with one:</p>
      {go.map(([icon, title, sub, fn]) => (
        <button class="buy-row" onClick={fn}>
          <Icon name={icon} size={20} />
          <div>
            <b>{title}</b>
            <small>{sub}</small>
          </div>
          <Icon name="chevron" size={16} />
        </button>
      ))}
      <button class="link-btn" onClick={() => dismissed.set(true)}>
        Not now
      </button>
    </section>
  );
}
