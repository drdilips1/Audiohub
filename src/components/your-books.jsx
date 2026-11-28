// Your books, counted: one row of small tiles (On this phone 166 · TorBox 427 · Real-Debrid 325 ·
// Your server 866), each opening that place's books. At the top of Library (user, 28 Nov — it
// was on Home).
import { useEffect } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { nav } from '../lib/nav.js';
import { persisted, useStore } from '../lib/store.js';
import { absSrc, cloud, localSrc, enabled } from '../sources/index.js';
import { MORE, moreConnected, moreLibrary } from '../sources/moredebrid.js';
import { opdsCatalogs } from '../screens/Opds.jsx';

const moreServices = () => Object.entries(MORE).filter(([p, m]) => moreConnected(p) && enabled(m.source));
const audioOnly = (load) => () => load().then((list) => (list || []).filter((b) => b.kind !== 'text'));

function yourSources() {
  const out = [];
  if (localSrc.connected() && enabled('loc')) out.push({ k: 'loc', icon: 'headphones', name: 'On this phone', sub: 'Audiobooks in your folders', load: audioOnly(localSrc.library) });
  if (cloud.tbConnected() && enabled('tb')) out.push({ k: 'tb', icon: 'cloud', name: 'TorBox', sub: 'Audiobooks in your TorBox cloud', load: audioOnly(cloud.torboxLibrary) });
  if (cloud.rdConnected() && enabled('rd')) out.push({ k: 'rd', icon: 'cloud', name: 'Real-Debrid', sub: 'Audiobooks in your Real-Debrid cloud', load: audioOnly(cloud.realdebridLibrary) });
  for (const [p, m] of moreServices()) out.push({ k: m.source, icon: 'cloud', name: m.name, sub: `Audiobooks in your ${m.name} cloud`, load: audioOnly(() => moreLibrary(p)) });
  if (absSrc.connected() && enabled('abs')) out.push({ k: 'abs', icon: 'server', name: 'Your server', sub: 'Audiobookshelf · your whole library', load: absSrc.all, count: absSrc.count });
  return out;
}
const yourCounts = persisted('yourBookCounts', {});
export function YourBooks({ heading = true }) {
  const counts = useStore(yourCounts);
  const cats = useStore(opdsCatalogs);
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
  if (!list.length && !cats.length) return null;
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
        {/* One row of small tiles (user, 28 Nov): the count, the place; more than four scroll. */}
        <div class="yours-tiles yours-row">
          {list.map((s) => (
            <button class="yours-tile" onClick={() => nav.push('shelf', { title: s.name, subtitle: s.sub, load: s.load })}>
              <span class="yours-i">
                <Icon name={s.icon} size={18} />
              </span>
              <b>{counts[s.k] ?? '…'}</b>
              <small>{s.name}</small>
            </button>
          ))}
        </div>
        {/* Your OPDS catalogs (Calibre-Web, Kavita, Komga…): one tap opens it. */}
        {cats.length > 0 && (
          <div class="opds-chips">
            {cats.map((c) => (
              <button class="pill small" onClick={() => nav.push('opds', { catId: c.id })}>
                <Icon name="library" size={14} /> {c.name}
              </button>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

