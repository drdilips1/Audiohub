import { neutral } from '../../lib/edition.js';
// Your books, counted: one row of small tiles (On this phone 166 · TorBox 427 · Real-Debrid 325 ·
// Your server 866), each opening that place's books. At the top of Library (user, 28 Nov — it
// was on Home).
import { useEffect } from 'preact/hooks';
import { Icon } from '../../components/icons.jsx';
import { nav } from '../lib/nav.js';
import { persisted, useStore } from '../../lib/store.js';
import { absSrc, cloud, localSrc, enabled } from '../sources/index.js';
import { MORE, moreConnected, moreLibrary } from '../sources/moredebrid.js';
import { opdsCatalogs } from '../screens/Opds.jsx';
import { webdavs, smbs, dropboxConnected, library as driveLibrary, drives } from '../sources/clouddrive.js';

const moreServices = () => Object.entries(MORE).filter(([p, m]) => moreConnected(p) && enabled(m.source));
const audioOnly = (load) => () => load().then((list) => (list || []).filter((b) => b.kind !== 'text'));

function yourSources() {
  const out = [];
  if (localSrc.connected() && enabled('loc')) out.push({ k: 'loc', icon: 'headphones', name: 'On this phone', sub: 'Audiobooks in your folders', load: audioOnly(localSrc.library) });
  if (cloud.tbConnected() && enabled('tb')) out.push({ k: 'tb', icon: 'cloud', name: neutral('TorBox'), sub: neutral('Audiobooks in your TorBox cloud'), load: audioOnly(cloud.torboxLibrary) });
  if (cloud.rdConnected() && enabled('rd')) out.push({ k: 'rd', icon: 'cloud', name: neutral('Real-Debrid'), sub: neutral('Audiobooks in your Real-Debrid cloud'), load: audioOnly(cloud.realdebridLibrary) });
  for (const [p, m] of moreServices()) out.push({ k: m.source, icon: 'cloud', name: m.name, sub: `Audiobooks in your ${m.name} cloud`, load: audioOnly(() => moreLibrary(p)) });
  if (absSrc.connected() && enabled('abs')) out.push({ k: 'abs', icon: 'server', name: 'Your server', sub: 'Audiobookshelf · your whole library', load: absSrc.all, count: absSrc.count });
  // One tile per WebDAV address (TorBox, Nextcloud…), named as you named it.
  for (const w of webdavs()) out.push({ k: 'wd:' + w.id, icon: 'cloud', name: w.name, sub: `Your ${w.name} folders · WebDAV`, load: () => driveLibrary('wd', w.id) });
  // One tile per home share (SMB), as you named it.
  for (const x of smbs()) out.push({ k: 'smb:' + x.id, icon: 'home', name: x.name, sub: `${x.host} / ${x.share} · home share`, load: () => driveLibrary('smb', x.id) });
  if (dropboxConnected()) out.push({ k: 'dbx', icon: 'cloud', name: 'Dropbox', sub: 'Your Dropbox folders', load: () => driveLibrary('dbx') });
  return out;
}
const yourCounts = persisted('yourBookCounts', {});
/**
 * `more`: places without a count, as tiles that say Open (your phone's files, podcasts…):
 * [{ k, icon, name, open }]. OPDS catalogs (Calibre-Web…) are added here too.
 */
export function YourBooks({ heading = true, more = [] }) {
  const counts = useStore(yourCounts);
  const cats = useStore(opdsCatalogs);
  useStore(drives);
  const list = yourSources();
  useEffect(() => {
    let alive = true;
    // The server's own count when it has one (Audiobookshelf: exact, one tiny request — loading
    // every book stopped at 500 on a slow server), else how many books came back.
    for (const s of list)
      (s.count ? s.count().then((n) => (n == null ? s.load().then((r) => r?.length) : n)) : s.load().then((r) => (Array.isArray(r) ? r.length : null)))
        .then((n) => alive && n != null && yourCounts.set((c) => ({ ...c, [s.k]: n })))
        .catch(() => {});
    return () => (alive = false);
  }, [list.map((s) => s.k).join()]);
  const opens = [...cats.map((c) => ({ k: 'opds:' + c.id, icon: 'library', name: c.name, open: () => nav.push('opds', { catId: c.id }) })), ...more];
  if (!list.length && !opens.length) return null;
  return (
    <>
      <section class="d-sec home-yours lib-yours">
        {heading && (
          <div class="d-head">
            <span class="d-ico">
              <Icon name="grid" size={20} />
            </span>
            <h3>Your books</h3>
          </div>
        )}
        {/* Every place in one grid, four a row, at the top (user, 30 Nov — was one sideways-
            scrolling row, with catalogs / phone files as pills further down). */}
        <div class="yours-tiles yours-grid">
          {list.map((s) => (
            <button class="yours-tile" onClick={() => nav.push('shelf', { title: s.name, subtitle: s.sub, load: s.load })}>
              <span class="yours-i">
                <Icon name={s.icon} size={18} />
              </span>
              <b>{counts[s.k] ?? '…'}</b>
              <small>{s.name}</small>
            </button>
          ))}
          {opens.map((s) => (
            <button class="yours-tile" onClick={s.open}>
              <span class="yours-i">
                <Icon name={s.icon} size={18} />
              </span>
              <b>Open</b>
              <small>{s.name}</small>
            </button>
          ))}
        </div>
      </section>
    </>
  );
}

