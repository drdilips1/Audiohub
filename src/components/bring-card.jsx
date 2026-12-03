// Store edition: "Bring your books" — one box for everything you bring yourself: an addon link
// (a JSON link or a manifest) or the API key of a cloud service you use. The app works out which
// it is (a key is tried with each service until one accepts it). No service is named.
import { useState } from 'preact/hooks';
import { addons, debrid, useStore } from '../lib/store.js';
import { addonSrc, cloud } from '../sources/index.js';
import { MORE } from '../sources/moredebrid.js';
import { toast } from './common.jsx';
import { Icon } from './icons.jsx';

const PROVIDERS = ['torbox', 'realdebrid', ...Object.keys(MORE)];

/** Which service accepts this key (tried one by one), or null. */
export async function findService(key, verify = cloud.verify) {
  for (const p of PROVIDERS) {
    try {
      await verify(p, key);
      return p;
    } catch {}
  }
  return null;
}

export const looksLikeLink = (s) => /^https?:\/\//i.test(s.trim()) || /^stremio:\/\//i.test(s.trim());

export function BringCard() {
  const list = useStore(addons);
  const deb = useStore(debrid);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const services = PROVIDERS.filter((p) => deb[p]);
  const add = async (e) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    setBusy(true);
    try {
      if (looksLikeLink(v)) {
        const m = await addonSrc.install(v);
        toast(`Added ${m?.name || 'the addon'}`);
      } else {
        const p = await findService(v);
        if (!p) throw new Error('No service accepted that key — check it and try again');
        debrid.patch({ [p]: v });
        cloud.forget();
        toast('Connected — your cloud books show on Home');
      }
      setText('');
    } catch (err) {
      toast(err.message || 'Could not add that');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <p class="muted pad-s">
        Paste an addon link (…/manifest.json or a JSON link), or the API key of a cloud service you use. AudioYam works out which it is.
      </p>
      <form class="set-form inline" onSubmit={add}>
        <input type="text" placeholder="https://…/manifest.json  or  your key" value={text} onInput={(e) => setText(e.target.value)} autocomplete="off" spellcheck={false} />
        <button class="btn primary" disabled={busy || !text.trim()} aria-label="Add">
          {busy ? <span class="spinner" /> : <Icon name="plus" size={18} />}
        </button>
      </form>
      {(list.length > 0 || services.length > 0) && <p class="set-group">Connected</p>}
      {list.map((a) => (
        <div class="set-row addon-row">
          <div>
            <b>{a.manifest.name}</b>
            <small>✓ Addon{a.kind === 'source' ? ' · results in Search and book pages' : ` · ${(a.manifest.catalogs || []).length} rows`}</small>
          </div>
          <button class="btn small" onClick={() => addonSrc.uninstall(a.manifest.id)}>Remove</button>
        </div>
      ))}
      {services.map((p, i) => (
        <div class="set-row">
          <div>
            <b>Your cloud service{services.length > 1 ? ` ${i + 1}` : ''}</b>
            <small>✓ Key works · plays your files</small>
          </div>
          <button
            class="btn small"
            onClick={() => {
              debrid.patch({ [p]: '' });
              cloud.forget();
            }}
          >
            Remove
          </button>
        </div>
      ))}
      <p class="muted pad-s">Only add what you own or trust. Nothing comes with the app.</p>
    </>
  );
}
