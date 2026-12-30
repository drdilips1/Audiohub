// Store edition: "Bring your books" — one box for everything you bring yourself: an addon link
// (a JSON link or a manifest) or the API key of a cloud service you use. The app works out which
// it is (a key is tried with each service until one accepts it). No service is named.
import { useState } from 'preact/hooks';
import { abs, addons, debrid, cloudNames, useStore } from '../../lib/store.js';
import { addonSrc, cloud } from '../sources/index.js';
import { MORE } from '../sources/moredebrid.js';
import { toast } from './common.jsx';
import { Icon } from '../../components/icons.jsx';
import { requestText } from '../../lib/http.js';
import { parseOpds, isOpds, opdsGuesses } from '../../lib/opds.js';
import { opdsCatalogs } from '../screens/Opds.jsx';
import { openSettingsGroup } from '../lib/settingsgroups.js';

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

const isAddonLink = (u) => /manifest\.json|\.json(\?|$)|^stremio:/i.test(u);

/** An Audiobookshelf server answers /ping with { success: true }. */
async function isAbs(url) {
  try {
    return JSON.parse(await requestText(url.replace(/\/+$/, '') + '/ping', { timeout: 8000 }))?.success === true;
  } catch {
    return false;
  }
}

/** The OPDS catalog at this address (or the usual catalog addresses on that server): its address, or '' / 'signin'. */
async function opdsAt(url) {
  for (const u of opdsGuesses(url)) {
    try {
      const text = await requestText(u, { headers: { Accept: 'application/atom+xml, application/opds+json, */*;q=0.5' }, timeout: 12000 });
      if (isOpds(text)) return { url: u, page: parseOpds(text, u) };
    } catch (e) {
      if (/401|403/.test(e.message)) return 'signin';
    }
  }
  return '';
}

/**
 * A pasted link: an addon, your Audiobookshelf server (then sign in under Your books), an OPDS
 * catalog (added), else tried as an addon. Returns the message to show.
 */
async function addLink(v) {
  if (!isAddonLink(v)) {
    if (await isAbs(v)) {
      if (!abs.get().token) abs.patch({ server: v.replace(/\/+$/, '') });
      openSettingsGroup('books');
      return 'Audiobookshelf found — sign in under Audiobookshelf';
    }
    const cat = await opdsAt(v);
    if (cat === 'signin') {
      openSettingsGroup('books');
      return 'That catalog needs a sign-in — add it under OPDS catalogs with your user name';
    }
    if (cat) {
      const name = cat.page?.title || new URL(cat.url).host;
      opdsCatalogs.set((l) => [...l, { id: Date.now().toString(36), name, url: cat.url, user: '', pass: '' }]);
      return `Added ${name} — open it in Settings → Your books → OPDS catalogs`;
    }
  }
  const m = await addonSrc.install(v);
  return `Added ${m?.name || 'the addon'}`;
}

export const looksLikeLink = (s) => /^https?:\/\//i.test(s.trim()) || /^stremio:\/\//i.test(s.trim());

export function BringCard() {
  const list = useStore(addons);
  const deb = useStore(debrid);
  const names = useStore(cloudNames);
  const [editing, setEditing] = useState('');
  const [draft, setDraft] = useState('');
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
        toast(await addLink(v));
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
        Paste an addon link (…/manifest.json or a JSON link), your Audiobookshelf or OPDS catalog address, or the API key of a cloud service you use. AudioYam works out which it is.
      </p>
      <form class="set-form inline" onSubmit={add}>
        <input type="text" placeholder="A link, a server address or a key" value={text} onInput={(e) => setText(e.target.value)} autocomplete="off" spellcheck={false} />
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
      {services.map((p, i) => {
        const label = names[p] || `Your cloud service${services.length > 1 ? ` ${i + 1}` : ''}`;
        const save = (e) => {
          e.preventDefault();
          cloudNames.set((n) => ({ ...n, [p]: draft.trim().slice(0, 30) }));
          setEditing('');
        };
        return editing === p ? (
          <form class="set-form inline" onSubmit={save}>
            <input type="text" placeholder="A name for it" value={draft} onInput={(e) => setDraft(e.target.value)} maxLength={30} autoFocus />
            <button class="btn small primary">Save</button>
          </form>
        ) : (
          <div class="set-row">
            <div>
              <b>{label}</b>
              <small>✓ Key works · plays your files</small>
            </div>
            <button
              class="btn small"
              onClick={() => {
                setDraft(names[p] || '');
                setEditing(p);
              }}
            >
              Rename
            </button>
            <button
              class="btn small"
              onClick={() => {
                debrid.patch({ [p]: '' });
                cloudNames.set(({ [p]: _, ...n }) => n);
                cloud.forget();
              }}
            >
              Remove
            </button>
          </div>
        );
      })}
      <p class="muted pad-s">Only add what you own or trust. Nothing comes with the app.</p>
    </>
  );
}
