// Settings → Storage: what AudioYam keeps on the phone, biggest first, with Remove buttons — so
// "1.6 GB used" in Android's App info isn't a mystery (usually comics kept for offline reading,
// voices or Live Text models).
import { useEffect, useState } from 'preact/hooks';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Icon } from '../../components/icons.jsx';
import { toast } from './common.jsx';
import { storageGroups, fmtBytes } from '../../lib/storage.js';
import { savedEbooks, ebookBytes, forgetEbook } from '../lib/epub.js';
import { keptChapters, chapterBytes, forgetChapter } from '../lib/chapters.js';
import * as localSrc from '../sources/local.js';

const Web = registerPlugin('InkwellWeb');
const native = Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('InkwellWeb');

async function measure() {
  const usage = native ? await Web.storageUsage().catch(() => ({})) : {};
  const kept = Object.entries(savedEbooks.get()).filter(([k, v]) => !k.startsWith('__') && v);
  const ebooks = await Promise.all(kept.map(async ([uid, v]) => ({ uid, title: v.book?.title, format: v.format, bytes: await ebookBytes(uid), shared: !!v.fileUri })));
  const chapters = await Promise.all(Object.entries(keptChapters.get()).map(async ([id, v]) => ({ id, title: v?.title, bytes: await chapterBytes(id) })));
  const imported = (localSrc.localCfg.get().imported || []).map((b) => ({ uid: b.uid, title: b.title, format: b.ebookFormat || b.format, name: String(b.path || '').split('/').pop(), shared: !!b.shared, bytes: b.size }));
  const est = await navigator.storage?.estimate?.().catch(() => null);
  return { usage, groups: storageGroups({ native: usage, ebooks, chapters, imported }), web: est?.usage || 0 };
}

export function StorageCard() {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState('');
  const [busy, setBusy] = useState('');
  const load = () => measure().then(setData).catch(() => setData({ groups: [], usage: {} }));
  useEffect(() => {
    load();
  }, []);
  const remove = async (g, it) => {
    if ((g.key === 'added' || g.key === 'shared') && !confirm(g.key === 'shared' ? `Delete “${it.label}” from Downloads/Audiohub? It downloads again when you open it from its source.` : `Remove “${it.label}” from AudioYam? The file you added it from isn't touched.`)) return;
    setBusy(it?.id || g.key);
    try {
      if (g.clear) await Web.storageClear({ what: g.clear });
      else if (g.key === 'comics' || g.key === 'ebooks' || (g.key === 'shared' && it.kind === 'kept')) await forgetEbook(it.id);
      else if (g.key === 'shared' && it.kind === 'added') await localSrc.removeImported(it.id);
      else if (g.key === 'chapters') await forgetChapter(it.id);
      else if (g.key === 'added') await localSrc.removeImported(it.id);
      else if (g.key === 'voices') await (await import('../../lib/voices.js')).remove(it.id);
      toast(`Removed — ${fmtBytes(it?.bytes ?? g.bytes)} free again`);
      await load();
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy('');
    }
  };
  if (!data) return <p class="muted"><span class="spinner small" /> Measuring…</p>;
  // The total is the app's own storage; files in Downloads/Audiohub are the phone's, shown apart.
  const total = data.usage.total || data.groups.filter((g) => !g.outside).reduce((a, g) => a + g.bytes, 0);
  return (
    <div class="storage-card">
      <p class="storage-total">
        <b>{fmtBytes(total)}</b> used by AudioYam on this {Capacitor.getPlatform() === 'ios' ? 'device' : 'phone'}
      </p>
      <p class="muted small">Your library, progress and settings take very little. Below is what takes the room, biggest first. Comics, ebooks and audiobooks in your phone's Downloads → Audiohub folder are the phone's storage, not counted in this total.</p>
      {!data.groups.length && <p class="muted">Nothing big kept here.</p>}
      {data.groups.map((g) => (
        <div class="storage-group" key={g.key}>
          <div class="storage-row">
            <button class="storage-head" onClick={() => g.items && setOpen(open === g.key ? '' : g.key)} aria-expanded={open === g.key}>
              <span>
                <b>{g.label}</b>
                <small>{g.items ? `${g.items.length} · ${fmtBytes(g.bytes)}` : fmtBytes(g.bytes)}</small>
              </span>
              {g.items && <Icon name={open === g.key ? 'up' : 'down'} size={16} />}
            </button>
            {g.clear && (
              <button class="pill small" disabled={!!busy} onClick={() => remove(g)}>
                {busy === g.key ? <span class="spinner small" /> : 'Clear'}
              </button>
            )}
          </div>
          {open === g.key && (
            <>
              <p class="muted small">{g.note}</p>
              <ul class="storage-items">
                {g.items.map((it) => (
                  <li key={it.id}>
                    <span>
                      {it.label}
                      <small>
                        {it.sub ? `${it.sub} · ` : ''}
                        {fmtBytes(it.bytes)}
                      </small>
                    </span>
                    <button class="link-btn" disabled={!!busy} onClick={() => remove(g, it)}>
                      {busy === it.id ? <span class="spinner small" /> : 'Remove'}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!g.items && !g.clear && <p class="muted small">{g.note}</p>}
        </div>
      ))}
      <button class="link-btn" onClick={() => (setData(null), load())}>
        Measure again
      </button>
    </div>
  );
}
