// Settings → Your books → OPDS catalogs: add your Calibre-Web, Kavita, Komga or COPS catalog (or a
// library's). The address and any sign-in stay on this phone.
import { useState } from 'preact/hooks';
import { Icon } from '../../components/icons.jsx';
import { toast } from './common.jsx';
import { nav } from '../lib/nav.js';
import { useStore } from '../../lib/store.js';
import { requestText } from '../../lib/http.js';
import { parseOpds, authHeader, isOpds, opdsGuesses } from '../../lib/opds.js';
import { opdsCatalogs } from '../screens/Opds.jsx';

export function OpdsCard() {
  const list = useStore(opdsCatalogs);
  const [form, setForm] = useState(null); // { name, url, user, pass } while adding
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.currentTarget.value });
  const add = async () => {
    setBusy(true);
    try {
      // Checked before saving: it must answer as a catalog (a web page doesn't count) — and if
      // you typed the server's web address, the usual catalog addresses on it are tried too.
      const headers = { Accept: 'application/atom+xml, application/opds+json, */*;q=0.5', ...(authHeader(form) || {}) };
      let found = null;
      let lastErr = null;
      for (const url of opdsGuesses(form.url.trim())) {
        try {
          const text = await requestText(url, { headers, timeout: 20000 });
          if (isOpds(text)) {
            found = { url, page: parseOpds(text, url) };
            break;
          }
        } catch (e) {
          lastErr = e;
          if (/401|403/.test(e.message)) break;
        }
      }
      if (!found) throw lastErr && /401|403/.test(lastErr.message) ? lastErr : new Error("No OPDS catalog at that address — for Calibre's own server it ends in /opds");
      const { url, page } = found;
      const cat = { id: Date.now().toString(36), name: form.name.trim() || page.title || new URL(url).host, url, user: form.user.trim(), pass: form.pass };
      opdsCatalogs.set((l) => [...l, cat]);
      setForm(null);
      toast(url === form.url.trim() ? `Added ${cat.name}` : `Added ${cat.name} (catalog found at ${new URL(url).pathname})`);
    } catch (e) {
      toast(/401|403/.test(e.message) ? 'The catalog asked for a sign-in — check the user name and password' : e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="opds-card">
      <p class="muted small">Browse your own ebook server and read its books here: Calibre's content server or Calibre-Web (address ending /opds — the server's web address works too), Kavita (its OPDS link from your user settings), Komga (/opds/v1.2/catalog), Grimmory or Booklore (turn on Settings → OPDS there and use its OPDS user; /api/v1/opds), BookOrbit (its personal OPDS feed link), COPS, or a library's catalog. The server's plain web address usually works: the usual catalog addresses are tried. Kept on this phone only.</p>
      {list.map((c) => (
        <div class="set-row">
          <div>
            <b>{c.name}</b>
            <small>{c.url}{c.user ? ` · signed in as ${c.user}` : ''}</small>
          </div>
          <button class="pill small" onClick={() => nav.push('opds', { catId: c.id })}>
            Open
          </button>
          <button class="icon-btn" aria-label={`Remove ${c.name}`} onClick={() => confirm(`Remove ${c.name}?`) && opdsCatalogs.set((l) => l.filter((x) => x.id !== c.id))}>
            <Icon name="trash" size={18} />
          </button>
        </div>
      ))}
      {form ? (
        <div class="opds-form">
          <input placeholder="Catalog address (e.g. http://192.168.1.5:8083/opds)" value={form.url} onInput={set('url')} inputMode="url" autoCapitalize="off" />
          <input placeholder="Name (optional)" value={form.name} onInput={set('name')} />
          <input placeholder="User name (if it asks)" value={form.user} onInput={set('user')} autoCapitalize="off" />
          <input placeholder="Password (if it asks)" type="password" value={form.pass} onInput={set('pass')} />
          <div class="opds-form-btns">
            <button class="btn primary" disabled={busy || !form.url.trim()} onClick={add}>
              {busy ? <span class="spinner small" /> : 'Add catalog'}
            </button>
            <button class="btn secondary" onClick={() => setForm(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button class="btn ghost-wide" onClick={() => setForm({ name: '', url: '', user: '', pass: '' })}>
          <Icon name="plus" size={16} /> Add an OPDS catalog
        </button>
      )}
    </div>
  );
}
