// Usenet → your own downloader at home (Batch 7): an NZB from your indexers goes to SABnzbd (API
// key) or NZBGet (control username + password) instead of TorBox. Like qBittorrent: a home Wi-Fi
// address, else the away one (Tailscale). When a download is done the app rescans the home share
// (or WebDAV address) the finished files land in, so the book shows up in Library.
// Addresses and keys stay on this phone (not synced).
import { persisted } from '../../lib/store.js';
import { requestFull, qs, cleanUrl } from '../../lib/http.js';
import { matches, mainTitle } from '../../lib/match.js';

// dest: 'smb:<id>' or 'wd:<id>' — the place to rescan when a download is done ('' = none).
export const homeNzb = persisted('homeNzb', { kind: 'sab', url: '', lanUrl: '', apikey: '', user: '', pass: '', category: 'audiobooks', dest: '' });
// Sent from this phone, newest first: [{ id, nzb, title, at, state, pct, sizeMB, leftMB, note, scanned }].
export const homeSent = persisted('homeNzbSent', { items: [] });

export const KINDS = { sab: 'SABnzbd', nzbget: 'NZBGet' };
const cfg = () => homeNzb.get() || {};
export const homeName = () => KINDS[cfg().kind] || 'SABnzbd';
export const homeOn = () => {
  const c = cfg();
  return !!((c.url || c.lanUrl) && (c.kind === 'nzbget' ? c.user : c.apikey));
};

const clean = (u) => (u ? cleanUrl(u, 'http').replace(/\/+$/, '').replace(/\/(api|jsonrpc)$/i, '') : '');
let current = '';
let pickedAt = 0;
/** The address in use: the home Wi-Fi one when it answers, else the away one. */
async function base(force = false) {
  const c = cfg();
  const lan = clean(c.lanUrl);
  const away = clean(c.url);
  if (!lan || !away) return lan || away;
  if (!force && current && Date.now() - pickedAt < 3 * 60e3) return current;
  pickedAt = Date.now();
  const probe = c.kind === 'nzbget' ? `${lan}/jsonrpc` : `${lan}/api?mode=version&output=json`;
  const ok = await requestFull(probe, { timeout: 2500 }).then(() => true, () => false);
  return (current = ok ? lan : away);
}

const b64 = (s) => btoa(unescape(encodeURIComponent(s)));
async function sab(params, c = cfg()) {
  const r = await requestFull(`${await base()}/api?${qs({ ...params, apikey: c.apikey.trim(), output: 'json' })}`, { timeout: 20000 });
  let j = null;
  try {
    j = JSON.parse(r.text);
  } catch {
    /* not JSON */
  }
  if (r.status === 401 || r.status === 403 || /api key/i.test(j?.error || r.text.slice(0, 200))) throw new Error('SABnzbd refused the API key (Config → General → API Key)');
  if (r.status >= 400 || !j) throw new Error(`SABnzbd answered ${r.status} — check the address (e.g. http://192.168.1.20:8080)`);
  if (j.status === false) throw new Error(j.error || 'SABnzbd said no');
  return j;
}
async function rpc(method, params = [], c = cfg()) {
  const r = await requestFull(`${await base()}/jsonrpc`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + b64(`${c.user}:${c.pass}`) },
    body: JSON.stringify({ method, params }),
    timeout: 20000,
  });
  if (r.status === 401 || r.status === 403) throw new Error('NZBGet refused the sign-in (Settings → Security → ControlUsername / ControlPassword)');
  let j = null;
  try {
    j = JSON.parse(r.text);
  } catch {
    /* not JSON */
  }
  if (r.status >= 400 || !j) throw new Error(`NZBGet answered ${r.status} — check the address (e.g. http://192.168.1.20:6789)`);
  if (j.error) throw new Error(j.error.message || 'NZBGet said no');
  return j.result;
}

/** Check the address and key: its version, e.g. "SABnzbd 4.4.1". */
export async function testHome() {
  pickedAt = 0;
  if (cfg().kind === 'nzbget') return `NZBGet ${await rpc('version')}`;
  await sab({ mode: 'queue', limit: 1 }); // needs the key (version doesn't)
  return `SABnzbd ${(await sab({ mode: 'version' })).version || ''}`.trim();
}

/** Send an indexer's NZB link home. The downloader fetches it itself. */
export async function sendHome(nzb, title) {
  const c = cfg();
  let id;
  if (c.kind === 'nzbget') {
    // append(NZBFilename, Content = URL, Category, Priority, AddToTop, AddPaused, DupeKey, DupeScore, DupeMode, PPParameters)
    id = await rpc('append', [`${String(title).replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120)}.nzb`, nzb, c.category || '', 0, false, false, '', 0, 'SCORE', []]);
    if (!(id > 0)) throw new Error('NZBGet could not add it (it may not reach the indexer)');
  } else {
    const j = await sab({ mode: 'addurl', name: nzb, nzbname: title, cat: c.category || '' });
    id = j.nzo_ids?.[0];
    if (!id) throw new Error('SABnzbd could not add it');
  }
  homeSent.set((s) => ({ items: [{ id: String(id), nzb, title, at: Date.now(), state: 'queued', pct: 0, sizeMB: 0, leftMB: 0, note: '', scanned: false }, ...(s.items || []).filter((x) => x.nzb !== nzb)].slice(0, 30) }));
  watchHome();
  return id;
}

/** A downloader's job → { state: queued | downloading | working | done | failed, pct, sizeMB, leftMB, note }. */
export function sabState(slot, history) {
  const st = String(slot.status || '');
  if (history) {
    if (/^completed$/i.test(st)) return { state: 'done', pct: 100, note: '' };
    if (/^failed$/i.test(st)) return { state: 'failed', pct: 0, note: slot.fail_message || 'Failed' };
    return { state: 'working', pct: 100, note: st }; // Verifying, Repairing, Extracting, Moving…
  }
  const sizeMB = Number(slot.mb) || 0;
  const leftMB = Number(slot.mbleft) || 0;
  return { state: /^(downloading|fetching|grabbing)$/i.test(st) ? 'downloading' : 'queued', pct: Number(slot.percentage) || 0, sizeMB, leftMB, note: /paused/i.test(st) ? 'Paused' : '' };
}
export function nzbgetState(g, history) {
  if (history) {
    const st = String(g.Status || '');
    if (/^SUCCESS/i.test(st)) return { state: 'done', pct: 100, note: '' };
    if (/^(FAILURE|DELETED|WARNING)/i.test(st)) return { state: 'failed', pct: 0, note: st.split('/')[1] ? `Failed (${st.split('/')[1].toLowerCase()})` : 'Failed' };
    return { state: 'working', pct: 100, note: st };
  }
  const sizeMB = Number(g.FileSizeMB) || 0;
  const leftMB = Number(g.RemainingSizeMB) || 0;
  const st = String(g.Status || '');
  if (/^(PP_|LOADING_PARS|VERIFYING|REPAIRING|UNPACKING|MOVING|EXECUTING)/i.test(st)) return { state: 'working', pct: 100, sizeMB, leftMB, note: st.replace(/^PP_/, '').toLowerCase() };
  return { state: /DOWNLOADING|FETCHING/i.test(st) ? 'downloading' : 'queued', pct: sizeMB ? Math.round(((sizeMB - leftMB) / sizeMB) * 100) : 0, sizeMB, leftMB, note: /PAUSED/i.test(st) ? 'Paused' : '' };
}

/** Ask the downloader about the jobs sent from here; updates homeSent. */
export async function refreshHome() {
  const items = homeSent.get().items || [];
  const open = items.filter((x) => x.state !== 'done' && x.state !== 'failed');
  if (!open.length || !homeOn()) return items;
  const found = new Map();
  if (cfg().kind === 'nzbget') {
    const [groups, hist] = await Promise.all([rpc('listgroups', [0]), rpc('history', [false])]);
    for (const g of groups || []) found.set(String(g.NZBID), nzbgetState(g, false));
    for (const h of hist || []) if (!found.has(String(h.NZBID))) found.set(String(h.NZBID), nzbgetState(h, true));
  } else {
    const [q, h] = await Promise.all([sab({ mode: 'queue', limit: 100 }), sab({ mode: 'history', limit: 60 })]);
    for (const s of q.queue?.slots || []) found.set(s.nzo_id, sabState(s, false));
    for (const s of h.history?.slots || []) if (!found.has(s.nzo_id)) found.set(s.nzo_id, sabState(s, true));
  }
  homeSent.set((s) => ({ items: (s.items || []).map((x) => (found.has(x.id) ? { ...x, ...found.get(x.id) } : x)) }));
  return homeSent.get().items;
}

/** The place finished books land in: { src, id, name } or null. */
export async function destOf(dest = cfg().dest) {
  const m = /^(smb|wd):(.+)$/.exec(dest || '');
  if (!m) return null;
  const cd = await import('./clouddrive.js');
  const x = m[1] === 'smb' ? cd.smbOf(m[2]) : cd.webdavOf(m[2]);
  return x ? { src: m[1], id: m[2], name: x.name } : null;
}

/** The book a finished download became, in the place it landed (after its rescan). */
export async function bookFor(item) {
  const d = await destOf();
  if (!d) return null;
  const cd = await import('./clouddrive.js');
  const t = mainTitle(item.title);
  return (await cd.library(d.src, d.id)).find((b) => b.kind !== 'text' && (matches(t, b.title) || matches(mainTitle(b.title), item.title))) || null;
}

let timer = 0;
let say = () => {};
/** Check every minute while something is downloading and the app is open; rescan when done. */
export function watchHome(onMessage) {
  if (onMessage) say = onMessage;
  if (timer) return;
  const tick = async () => {
    timer = 0;
    if (document.visibilityState === 'visible') {
      try {
        const items = await refreshHome();
        const fresh = items.filter((x) => x.state === 'done' && !x.scanned);
        if (fresh.length) {
          homeSent.set((s) => ({ items: s.items.map((x) => (fresh.some((f) => f.id === x.id) ? { ...x, scanned: true } : x)) }));
          const d = await destOf();
          if (d) {
            // The downloader may still be moving files for a minute: one scan now, one a bit later.
            await (await import('./clouddrive.js')).scan(d.src, () => {}, d.id).catch(() => {});
            setTimeout(() => import('./clouddrive.js').then((cd) => cd.scan(d.src, () => {}, d.id)).catch(() => {}), 90e3);
            say(`${fresh.map((x) => x.title).join(', ').slice(0, 80)} — done, now in ${d.name}`);
          } else say(`${homeName()} finished ${fresh[0].title}`);
        }
      } catch {
        /* home not reachable now: try again next minute */
      }
    }
    if ((homeSent.get().items || []).some((x) => x.state !== 'done' && x.state !== 'failed')) timer = setTimeout(tick, 60e3);
  };
  timer = setTimeout(tick, 5000);
}
