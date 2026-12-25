// KOReader Sync (kosync): your place in an EPUB, shared with KOReader on an e-reader through a
// KOReader sync server (the free sync.koreader.rocks, or your own). Books match by KOReader's
// "binary" document id (a partial MD5 of the file), so it works when both have the same file.
import { persisted } from './store.js';
import { sendJson, getJson } from './http.js';

export const DEFAULT_SERVER = 'https://sync.koreader.rocks';
export const kosync = persisted('kosync', { server: DEFAULT_SERVER, user: '', key: '', deviceId: '' });
const docIds = persisted('kosyncDocs', {}); // book uid -> document id

export const koConnected = () => !!(kosync.get().user && kosync.get().key);

// --- MD5 (RFC 1321), for KOReader's ids and its password key --------------------------------
const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
export function md5(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const n = bytes.length;
  const total = (((n + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(total);
  buf.set(bytes);
  buf[n] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, (n * 8) >>> 0, true);
  dv.setUint32(total - 4, Math.floor(n / 0x20000000), true);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const M = new Uint32Array(16);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) M[i] = dv.getUint32(off + i * 4, true);
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) (f = (b & c) | (~b & d)), (g = i);
      else if (i < 32) (f = (d & b) | (~d & c)), (g = (5 * i + 1) % 16);
      else if (i < 48) (f = b ^ c ^ d), (g = (3 * i + 5) % 16);
      else (f = c ^ (b | ~d)), (g = (7 * i) % 16);
      const t = d;
      d = c;
      c = b;
      const x = (a + f + K[i] + M[g]) >>> 0;
      b = (b + ((x << S[i]) | (x >>> (32 - S[i])))) >>> 0;
      a = t;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }
  return [a0, b0, c0, d0].map((v) => [0, 8, 16, 24].map((s) => ((v >>> s) & 255).toString(16).padStart(2, '0')).join('')).join('');
}

/**
 * KOReader's partial MD5 (util.partialMD5): 1 KB read at 1024 << 2i for i = -1 … 10. The shift count
 * is taken modulo 32 there as in JS, so i = -1 reads from the start; then 1 KB, 4 KB … 1 GB.
 */
export async function partialMd5(blob) {
  const parts = [];
  for (let i = -1; i <= 10; i++) {
    const offset = 1024 << (2 * i);
    if (offset >= blob.size) break;
    parts.push(new Uint8Array(await blob.slice(offset, offset + 1024).arrayBuffer()));
  }
  const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) all.set(p, o), (o += p.length);
  return md5(all);
}

// --- Server -------------------------------------------------------------------------------
const base = () => (kosync.get().server || DEFAULT_SERVER).replace(/\/+$/, '');
const headers = (user = kosync.get().user, key = kosync.get().key) => ({ 'x-auth-user': user, 'x-auth-key': key, Accept: 'application/vnd.koreader.v1+json' });
function deviceId() {
  let id = kosync.get().deviceId;
  if (!id) kosync.patch({ deviceId: (id = md5(String(Math.random()) + Date.now()).toUpperCase()) });
  return id;
}

/** Sign in (or create the account first): the password is only kept as its MD5, as KOReader does. */
export async function koSignIn({ server, user, password, create = false }) {
  const key = md5(password);
  kosync.patch({ server: (server || DEFAULT_SERVER).trim() });
  if (create) await sendJson(base() + '/users/create', 'POST', { username: user, password: key }, { Accept: 'application/vnd.koreader.v1+json' });
  await getJson(base() + '/users/auth', { headers: headers(user, key), fresh: true });
  kosync.patch({ user, key });
  deviceId();
}
export const koSignOut = () => kosync.patch({ user: '', key: '' });

/** The book's KOReader id, from its saved file (null when the file isn't on the phone). */
export async function documentId(uid, getBlob) {
  const known = docIds.get()[uid];
  if (known) return known;
  const blob = await getBlob(uid).catch(() => null);
  if (!blob?.size) return null;
  const id = await partialMd5(blob);
  docIds.set((m) => ({ ...m, [uid]: id }));
  return id;
}

/** Where KOReader (or another device) is in this book: { percentage, progress, device, mine } or null. */
export async function koPull(doc) {
  const r = await getJson(`${base()}/syncs/progress/${doc}`, { headers: headers(), fresh: true }).catch(() => null);
  if (!r || r.percentage == null) return null;
  return { percentage: +r.percentage, progress: r.progress || '', device: r.device || 'KOReader', mine: r.device_id === deviceId() };
}

/**
 * Your place as a percentage; `progress` is left empty, so KOReader goes by the percentage
 * (its syncToProgress), since AudioYam's pages aren't KOReader's.
 */
export function koPush(doc, percentage) {
  return sendJson(`${base()}/syncs/progress`, 'PUT', { document: doc, progress: '', percentage: Math.round(percentage * 10000) / 10000, device: 'AudioYam', device_id: deviceId() }, headers());
}
