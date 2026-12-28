// Smart folders (Ink & Echo): folders that fill themselves from rules you set. Kept apart from
// the folder screens so the rules can be tested on their own.
import { persisted } from './store.js';

/** [{ id, name, kind: ''|'audio'|'text', status: ''|'new'|'going'|'done', len: ''|'short'|'mid'|'long', text, tag }] */
export const smartFolders = persisted('smartFolders', []);
const LENGTHS = { short: [0, 5 * 3600], mid: [5 * 3600, 15 * 3600], long: [15 * 3600, Infinity] };

/** Does a book follow a smart folder's rules? */
export function smartMatch(rule, b, prog = {}, tags = {}) {
  const p = prog[b.uid];
  if (rule.kind === 'audio' && b.kind === 'text') return false;
  if (rule.kind === 'text' && b.kind !== 'text') return false;
  if (rule.status === 'new' && p && (p.percent > 0.01 || p.global > 60)) return false;
  if (rule.status === 'going' && (!p || p.finished || !(p.percent > 0.01 || p.global > 60))) return false;
  if (rule.status === 'done' && !p?.finished) return false;
  if (rule.len) {
    const secs = Number(p?.total || b.duration || 0);
    const [lo, hi] = LENGTHS[rule.len] || [0, Infinity];
    if (!(secs > 0) || secs < lo || secs >= hi) return false;
  }
  const words = String(rule.text || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length) {
    const hay = `${b.title || ''} ${b.author || ''} ${b.narrator || ''} ${b.series || ''}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) return false;
  }
  if (rule.tag && !(tags[b.uid] || []).includes(rule.tag)) return false;
  return true;
}

export const smartRule = (id) => smartFolders.get().find((f) => f.id === id) || null;
