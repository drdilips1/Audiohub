// Comic files downloaded in the background (Android): Read and Save hand the file to the phone's
// own downloader, so it keeps going when you leave the page or the app. When it's done the comic
// is added to the app (Library → Comics) by itself, and opens if you're still on its page.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { persisted } from '../../lib/store.js';

const Web = registerPlugin('InkwellWeb');

/** The phone's downloader can be used (Android app). */
export const canDownloadInBackground = () => Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('InkwellWeb');

const MIMES = { CBZ: 'application/vnd.comicbook+zip', CBR: 'application/vnd.comicbook-rar', PDF: 'application/pdf', EPUB: 'application/epub+zip' };

/** Downloads still going: id -> { url, name, title, at }. Kept, so ones that finish after a restart are added too. */
const pending = persisted('comicDownloads', {});
const listeners = new Map(); // id -> Set(fn({ status, bytes, total, book, error }))
let timer = null;

/** Start a download. Resolves its id; `onChange` gets progress, then { status: 'done', book } or an error. */
export async function startComicDownload({ url, name, title, size = 0 }, onChange) {
  const fmt = (/\.([a-z0-9]+)$/i.exec(name)?.[1] || '').toUpperCase();
  // Into Downloads/Audiohub/Comics: the app reads it there (one copy).
  const { id } = await Web.saveToDownloads({ url, name, mime: MIMES[fmt] || 'application/octet-stream', folder: 'Audiohub/Comics' });
  pending.set((all) => ({ ...all, [id]: { url, name, title, size, at: Date.now() } }));
  if (onChange) follow(id, onChange);
  watch();
  return id;
}

/** Follow a download (the reader page while it's open). Returns a function that stops following. */
export function follow(id, fn) {
  id = String(id); // the same key as the kept list (the phone's downloader gives a number)
  if (!listeners.has(id)) listeners.set(id, new Set());
  listeners.get(id).add(fn);
  return () => listeners.get(id)?.delete(fn);
}

/** The download already going for this file, if any (reopening the page doesn't start another). */
export const runningFor = (url) => Object.entries(pending.get()).find(([, d]) => d.url === url)?.[0] || null;

const tell = (id, msg) => listeners.get(String(id))?.forEach((fn) => fn(msg));

async function check() {
  const all = pending.get();
  const ids = Object.keys(all);
  if (!ids.length) return stop();
  for (const id of ids) {
    const d = all[id];
    let st;
    try {
      st = await Web.downloadState({ id: Number(id) });
    } catch {
      st = { status: 'failed', reason: 0 };
    }
    if (st.status === 'running' || st.status === 'paused') {
      // The server often doesn't say the size: the release's own ("Size : 127 MB") is used then.
      tell(id, { status: 'running', bytes: Number(st.bytes) || 0, total: Number(st.total) > 0 ? Number(st.total) : Number(d.size) || 0 });
      continue;
    }
    pending.set((p) => {
      const next = { ...p };
      delete next[id];
      return next;
    });
    if (st.status === 'failed') {
      const error = st.reason >= 400 && st.reason < 600 ? `its site refused the download (HTTP ${st.reason})` : 'the download stopped';
      tell(id, { status: 'failed', error });
      toast(`“${d.title}”: ${error}`);
      continue;
    }
    try {
      const { importDownload } = await import('../sources/local.js');
      const added = await importDownload(Number(id), d.name);
      const book = added && { ...added, title: d.title || added.title, comic: true };
      tell(id, { status: 'done', book });
      if (!listeners.get(String(id))?.size) toast(`“${d.title}” is ready — Library → Comics`);
    } catch (e) {
      tell(id, { status: 'failed', error: e.message });
      toast(`“${d.title}” downloaded, but couldn't be added: ${e.message}`);
    }
  }
}

function toast(text) {
  import('../components/common.jsx').then((m) => m.toast(text)).catch(() => {});
}

function watch() {
  if (!timer) timer = setInterval(() => check().catch(() => {}), 1000);
}
function stop() {
  clearInterval(timer);
  timer = null;
}

// Downloads that were still going when the app closed: keep watching them.
if (canDownloadInBackground() && Object.keys(pending.get()).length) setTimeout(watch, 3000);
