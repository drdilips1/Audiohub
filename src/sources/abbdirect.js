// AudiobookBay searched from the phone itself, when the sources worker says it didn't answer.
// Its server still answers while the name audiobookbay.lu no longer leads there (2 Dec, r/AudioBookBay:
// people fixed it with a hosts-file line). Android only: the app points the name at the server's
// address for these requests, like that hosts line; the certificate is still checked as usual.
// The addresses come from config/abb.json in the AudioYam repository (so a new address reaches
// everyone without an update), else the ones built in here.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { abbAnswered, abbParse, abbHash, magnetFor } from '../lib/abbparse.js';

const Web = registerPlugin('InkwellWeb');
// The store edition names no site: its addresses and which addons it helps come only from the config.
const STORE_BUILD = import.meta.env.VITE_EDITION === 'store';
const BUILT_IN = STORE_BUILD ? { hosts: [], pins: {}, addons: [] } : { hosts: ['audiobookbay.lu'], pins: { 'audiobookbay.lu': '176.97.124.219' }, addons: ['audio ?book ?bay', '/abb/'] };
const CONFIG = 'https://raw.githubusercontent.com/drdilips1/Audiohub/work/config/abb.json';
const PAGES = 12; // result pages opened per search, for their info hash (as the worker does)

export const canSearchDirect = () => Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('InkwellWeb');

let cfg = null;
async function config() {
  if (cfg) return cfg;
  try {
    const r = await fetch(CONFIG, { cache: 'no-store' });
    const j = r.ok ? await r.json() : null;
    cfg = j?.pins && Array.isArray(j.hosts) && j.hosts.length ? { ...j, addons: [...(Array.isArray(j.addons) ? j.addons : []), ...BUILT_IN.addons] } : BUILT_IN;
  } catch {
    cfg = BUILT_IN;
  }
  return cfg;
}

/** Is this the addon the phone can stand in for? Its name, id or link matches a pattern in the config. */
export async function helpsAddon(addon, url = '') {
  const text = `${addon?.manifest?.name || ''} ${addon?.manifest?.id || ''} ${addon?.url || ''} ${url}`;
  return (await config()).addons.some((p) => {
    try {
      return new RegExp(p, 'i').test(text);
    } catch {
      return false;
    }
  });
}

const page = (url, pins, timeout = 15000) => Web.pinnedGet({ url, pins, timeout });

/** The same answer as the worker's /abb/search: { results: [{ title, infoHash, magnetUrl, … }] }. */
export async function abbSearchDirect(q) {
  const { hosts, pins } = await config();
  const query = String(q || '').toLowerCase(); // its title search misses capitalised words
  const tried = [];
  for (const host of hosts) {
    try {
      const r = await page(`https://${host}/?s=${encodeURIComponent(query).replace(/%20/g, '+')}&tt=1`, pins);
      if (!abbAnswered(r.status, r.body)) {
        tried.push(`${host}: ${r.status >= 200 && r.status < 300 ? 'not its search page' : `HTTP ${r.status}`}`);
        continue;
      }
      const found = abbParse(r.body, new URL(r.url).host).slice(0, PAGES);
      const results = [];
      // Four book pages at a time (each one is another request from the phone).
      for (let i = 0; i < found.length; i += 4) {
        const got = await Promise.all(
          found.slice(i, i + 4).map(async (item) => {
            try {
              const hash = abbHash((await page(item.pageUrl, pins)).body);
              return hash ? { ...item, infoHash: hash, magnetUrl: magnetFor(hash, item.title) } : null;
            } catch {
              return null;
            }
          })
        );
        results.push(...got.filter(Boolean));
      }
      return { results, direct: true };
    } catch (e) {
      tried.push(`${host}: ${e?.message || e}`);
    }
  }
  throw new Error(`${STORE_BUILD ? 'The source' : 'AudiobookBay'} didn't answer from the phone either (${tried.join('; ')})`);
}
