// My debrid — your own small "debrid" for AudioYam, on your home PC or NAS. qBittorrent does the
// downloading; this server gives AudioYam what a debrid service gives it: add a magnet, list
// what's done, stream the files (with seeking). Zip / rar / 7z are unpacked here (not on the
// phone), and finished downloads are removed after DELETE_AFTER_DAYS. No dependencies.
// Open only to you: every address starts with the secret token (shown at start as the link to
// paste into AudioYam → Settings → My debrid). Reach it from your phone over Tailscale.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';

const PORT = Number(process.env.PORT || 8686);
const QBIT = (process.env.QBIT_URL || 'http://qbittorrent:8080').replace(/\/+$/, '');
const DL = process.env.DOWNLOADS || '/downloads';
const DATA = process.env.DATA || '/data';
const DAYS = Number(process.env.DELETE_AFTER_DAYS ?? 14);
const PUBLIC = (process.env.PUBLIC_URL || `http://<this-computer>:${PORT}`).replace(/\/+$/, '');
const ARCHIVE = /\.(zip|rar|7z)$/i;
const PART = /\.part0*([2-9]|\d{2,})\.rar$|\.r\d\d$/i; // later volumes: opened through the first

// ---- the secret token (made once, kept in DATA) ----
fs.mkdirSync(DATA, { recursive: true });
const tokenFile = path.join(DATA, 'token');
const TOKEN = process.env.TOKEN || (fs.existsSync(tokenFile) ? fs.readFileSync(tokenFile, 'utf8').trim() : '');
if (!TOKEN) fs.writeFileSync(tokenFile, crypto.randomBytes(18).toString('base64url'));
const token = TOKEN || fs.readFileSync(tokenFile, 'utf8').trim();

// ---- qBittorrent (Web UI API) ----
let sid = '';
async function qb(p, { form, method = form ? 'POST' : 'GET' } = {}, retry = true) {
  const r = await fetch(QBIT + '/api/v2' + p, {
    method,
    headers: { ...(sid ? { Cookie: sid } : {}), ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), Referer: QBIT },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  if (r.status === 403 && retry && process.env.QBIT_PASS) {
    await login();
    return qb(p, { form, method }, false);
  }
  if (!r.ok) {
    const why = (await r.text().catch(() => '')).trim().slice(0, 120);
    throw Object.assign(new Error(`qBittorrent: HTTP ${r.status}${why ? ` (${why})` : ''}`), { status: r.status });
  }
  const t = await r.text();
  try {
    return JSON.parse(t);
  } catch {
    return t;
  }
}
async function login() {
  const r = await fetch(QBIT + '/api/v2/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: QBIT }, body: new URLSearchParams({ username: process.env.QBIT_USER || 'admin', password: process.env.QBIT_PASS || '' }) });
  sid = (r.headers.get('set-cookie') || '').split(';')[0];
  if (!sid) throw new Error('qBittorrent sign-in failed (check QBIT_USER / QBIT_PASS)');
}

// A magnet's info-hash as qBittorrent shows it (40 hex; an older 32-letter base32 one converted).
function hashOf(magnet) {
  const h = /btih:([a-z0-9]{32,40})/i.exec(magnet || '')?.[1] || '';
  if (h.length === 40) return h.toLowerCase();
  if (h.length !== 32) return '';
  let bits = '';
  for (const ch of h.toUpperCase()) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(ch).toString(2).padStart(5, '0');
  return bits.match(/.{4}/g).map((x) => parseInt(x, 2).toString(16)).join('');
}
const dirOf = (hash) => path.join(DL, hash);
// Where qBittorrent actually keeps each download (it can be in an older downloads folder after
// DOWNLOADS changed, or moved by you in qBittorrent): learnt from qBittorrent's own list.
const savedAt = new Map();
const learn = (t) => t?.hash && t.save_path && savedAt.set(t.hash.toLowerCase(), t.save_path);
const rootOf = (hash) => {
  const p = savedAt.get(hash);
  return p && fs.existsSync(p) ? p : dirOf(hash);
};
// Only the torrents My debrid added (its own category) are listed, served or removed — never the
// rest of a qBittorrent you already use.
const CAT = process.env.QBIT_CATEGORY || 'mydebrid';
const mine = async (q = '') => (await qb(`/torrents/info?category=${encodeURIComponent(CAT)}${q}`)).filter((t) => t.category === CAT);
const safe = (s) => /^[a-z0-9]{32,40}$/i.test(s);

/** Every file in a finished download (relative paths), archives left out once unpacked. */
function filesIn(hash) {
  const root = rootOf(hash);
  const unpacked = fs.existsSync(path.join(root, '.unpacked'));
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (!(unpacked && (ARCHIVE.test(e.name) || PART.test(e.name)))) out.push({ name: path.relative(root, full).split(path.sep).join('/'), size: fs.statSync(full).size });
    }
  };
  if (fs.existsSync(root)) walk(root);
  return out;
}

const DONE = /^(uploading|stalledUP|pausedUP|stoppedUP|queuedUP|forcedUP|checkingUP)$/;
function item(t) {
  learn(t);
  const hash = t.hash.toLowerCase();
  const done = DONE.test(t.state) || t.progress >= 1;
  const ready = done && !unpacking.has(hash);
  return { hash, name: t.name, progress: t.progress, state: unpacking.has(hash) ? 'unpacking' : t.state, ready, addedAt: t.added_on * 1000, files: ready ? filesIn(hash) : [] };
}

// ---- unpacking archives on this computer ----
const unpacking = new Set();
const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, { maxBuffer: 1e7 }, (e) => (e ? no(e) : ok())));
async function unpack(hash) {
  const root = rootOf(hash);
  if (unpacking.has(hash) || fs.existsSync(path.join(root, '.unpacked'))) return;
  const firsts = filesIn(hash).filter((f) => ARCHIVE.test(f.name) && !PART.test(f.name));
  if (!firsts.length) return fs.existsSync(root) && fs.writeFileSync(path.join(root, '.unpacked'), '');
  unpacking.add(hash);
  try {
    for (const f of firsts) await run(process.env.SEVENZIP || '7z', ['x', '-y', '-o' + path.join(root, path.dirname(f.name)), path.join(root, f.name)]);
    fs.writeFileSync(path.join(root, '.unpacked'), '');
  } catch (e) {
    console.error(`unpack ${hash}: ${e.message}`);
    fs.writeFileSync(path.join(root, '.unpacked'), ''); // the archives stay listed: the phone can still try
  } finally {
    unpacking.delete(hash);
  }
}

// ---- every minute: unpack what finished, remove what's old ----
async function tidy() {
  try {
    const list = await mine();
    for (const t of list) {
      learn(t);
      const h = t.hash.toLowerCase();
      if (DONE.test(t.state) || t.progress >= 1) unpack(h);
      const finished = (t.completion_on || 0) * 1000;
      if (DAYS > 0 && finished > 0 && Date.now() - finished > DAYS * 864e5) await remove(h);
    }
  } catch (e) {
    console.error('tidy:', e.message);
  }
}
async function remove(hash) {
  await qb('/torrents/delete', { form: { hashes: hash, deleteFiles: 'true' } });
  const root = rootOf(hash);
  if (path.basename(root) === hash) fs.rmSync(root, { recursive: true, force: true }); // only its own folder
}

// ---- streaming a file, with Range (seeking) ----
const MIME = { mp3: 'audio/mpeg', m4b: 'audio/mp4', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', wav: 'audio/wav', epub: 'application/epub+zip', pdf: 'application/pdf', cbz: 'application/vnd.comicbook+zip', jpg: 'image/jpeg', png: 'image/png' };
function stream(req, res, hash, rel) {
  const root = rootOf(hash);
  const full = path.resolve(root, rel);
  if (!full.startsWith(root + path.sep) || !fs.existsSync(full)) return send(res, 404, { error: 'No such file' });
  const size = fs.statSync(full).size;
  const type = MIME[path.extname(full).slice(1).toLowerCase()] || 'application/octet-stream';
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (!m) {
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes', ...CORS });
    return fs.createReadStream(full).pipe(res);
  }
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size) return res.writeHead(416, { 'Content-Range': `bytes */${size}`, ...CORS }).end();
  res.writeHead(206, { 'Content-Type': type, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', ...CORS });
  fs.createReadStream(full, { start, end }).pipe(res);
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS' };
const send = (res, code, body) => res.writeHead(code, { 'Content-Type': 'application/json', ...CORS }).end(JSON.stringify(body));
const body = (req) => new Promise((ok) => {
  let s = '';
  req.on('data', (c) => (s += c));
  req.on('end', () => {
    try {
      ok(JSON.parse(s || '{}'));
    } catch {
      ok(Object.fromEntries(new URLSearchParams(s)));
    }
  });
});

http
  .createServer(async (req, res) => {
    if (req.method === 'OPTIONS') return res.writeHead(204, CORS).end();
    const url = new URL(req.url, 'http://x');
    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    // Every address starts with the token; anything else gets nothing.
    if (parts.shift() !== token) return send(res, 404, { error: 'Not found' });
    const [a, b, c, ...rest] = parts;
    try {
      if (a === 'api' && b === 'me') {
        const st = fs.statfsSync ? fs.statfsSync(DL) : null;
        return send(res, 200, { name: 'My debrid', free: st ? st.bavail * st.bsize : null, deleteAfterDays: DAYS });
      }
      if (a === 'api' && b === 'list') return send(res, 200, (await mine('&sort=added_on&reverse=true')).map(item));
      if (a === 'api' && b === 'item' && safe(c || '')) {
        const t = (await mine(`&hashes=${c}`))[0];
        if (!t) return send(res, 404, { error: 'Not in My debrid' });
        if (req.method === 'DELETE') {
          await remove(c.toLowerCase());
          return send(res, 200, { ok: true });
        }
        return send(res, 200, item(t));
      }
      if (a === 'api' && b === 'add' && req.method === 'POST') {
        const { magnet } = await body(req);
        const hash = hashOf(magnet);
        if (!hash) return send(res, 400, { error: 'Send a magnet link (magnet:?xt=urn:btih:…)' });
        await qb('/torrents/createCategory', { form: { category: CAT, savePath: DL } }).catch(() => {}); // already there: fine
        try {
          await qb('/torrents/add', { form: { urls: magnet, savepath: dirOf(hash), category: CAT } });
        } catch (e) {
          // qBittorrent 5 answers 409 when it already has this torrent: fine if it's ours (or has no
          // category yet — then it becomes ours); one of your own in another category stays yours.
          const t = e.status === 409 ? (await qb(`/torrents/info?hashes=${hash}`))[0] : null;
          if (!t) throw e;
          if (t.category && t.category !== CAT) return send(res, 409, { error: 'That torrent is already in your qBittorrent (not in My debrid)' });
          if (!t.category) await qb('/torrents/setCategory', { form: { hashes: hash, category: CAT } });
        }
        return send(res, 200, { hash });
      }
      if (a === 'files' && safe(b || '')) return stream(req, res, b.toLowerCase(), [c, ...rest].join('/'));
      send(res, 404, { error: 'Not found' });
    } catch (e) {
      send(res, 502, { error: e.message });
    }
  })
  .listen(PORT, async () => {
    if (process.env.QBIT_PASS) await login().catch((e) => console.error(e.message));
    console.log(`My debrid is running. In AudioYam → Settings → My debrid, paste:\n\n  ${PUBLIC}/${token}\n\n(use this computer's Tailscale name or address in place of <this-computer>)`);
    setInterval(tidy, 60e3);
    tidy();
  });
