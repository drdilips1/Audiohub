import { useState } from 'preact/hooks';
import { Capacitor } from '@capacitor/core';
import { toast } from './common.jsx';
import { APP_VERSION } from './update.jsx';
import { abs, settings } from '../../lib/store.js';
import { getState } from '../lib/player.js';
import { motionLevel, effectOn } from '../../lib/motion.js';
import { transcriptCfg } from '../lib/transcript.js';
import { downloads } from '../lib/downloads.js';
import { waitlist } from '../lib/waitlist.js';
import { relayUrl, isWeb } from '../../lib/http.js';
import { aiReady } from '../lib/ai.js';
import * as sync from '../lib/sync.js';
import * as cloud from '../sources/debrid.js';
import * as qb from '../sources/qbit.js';
import { sourceAddons, recentSearches } from '../sources/sourceaddons.js';
import { buildReport, shareReport, githubIssueUrl, recentErrors, clearErrors, copyText, ISSUES_URL, featureUrl, detailedLog, setDetailedLog } from '../lib/report.js';
import { Icon } from '../../components/icons.jsx';
import { scrollLines } from '../../lib/scrollprobe.js';

// What's set up — names and hosts only, never keys or passwords.
const host = (u) => {
  try {
    return new URL(u).host;
  } catch {
    return u ? '(set)' : '';
  }
};
function setupLines() {
  const a = abs.get();
  return [
    `Audiobookshelf: ${a.server ? host(a.server) + (a.altServer ? ` + ${host(a.altServer)}` : '') + (a.token ? ', signed in' : ', not signed in') : 'not set up'}`,
    `TorBox: ${cloud.tbConnected() ? 'connected' : 'no'} · Real-Debrid: ${cloud.rdConnected() ? 'connected' : 'no'}`,
    `Home server (qBittorrent): ${qb.configured() ? 'set up' : 'no'}`,
    `Sources: ${sourceAddons().map((x) => x.manifest.name).join(', ') || 'none'}`,
    `AI key: ${aiReady() ? 'yes' : 'no'} · Account: ${sync.signedIn() ? 'signed in' : 'not signed in'}`,
    ...(isWeb ? [`Web relay: ${host(relayUrl()) || 'off'}`] : [`Secure DNS: ${settings.get().secureDns ? 'on' : 'off'}`]),
    ...scrollLines(),
    'Last source searches:',
    ...(recentSearches().length
      ? recentSearches().map((s) => `  ${s.name}: ${s.reply}, ${s.usable} usable, ${s.kept} shown${s.loose ? `, ${s.loose} loose` : ''} — ${s.url}`)
      : ['  (none since the app opened)']),
  ];
}

// What can use battery, on now (for "battery drain / phone hot" reports): playing and its sound
// processing, Live Text, drawing effects, motion sensors, downloads and waits that check in.
export function busyLines(p = getState(), st = settings.get(), dl = downloads.get(), waits = waitlist.get()) {
  const on = [];
  if (p.playing) on.push(`playing at ${p.rate || 1}×`);
  if (p.sleepUntil || p.sleepEndOfTrack) on.push('sleep timer (shake to restart uses the motion sensor)');
  if (st.skipSilence) on.push('skip silence');
  if (st.leveling) on.push(`even out loudness ${st.leveling}`);
  if (transcriptCfg.get()?.open) on.push('Live Text (speech recognition)');
  const m = motionLevel();
  if (m !== 'off') on.push(`animations ${m}`);
  if (effectOn('blur')) on.push('glass blur');
  if (effectOn('shadows')) on.push('shadows');
  const going = Object.values(dl || {}).filter((d) => d?.status === 'downloading').length;
  if (going) on.push(`${going} download${going === 1 ? '' : 's'} running`);
  const waiting = (waits || []).filter((w) => !w.ready).length;
  if (waiting) on.push(`${waiting} cloud download${waiting === 1 ? '' : 's'} checked on`);
  return [`Busy: ${on.length ? on.join(' · ') : 'nothing extra'}`];
}

/** Settings → Report a problem: describe it, then share into the Claude app (or GitHub). */
export function ReportCard() {
  const [note, setNote] = useState('');
  const [show, setShow] = useState(false);
  const [, bump] = useState(0);
  const text = () => buildReport({ note, version: APP_VERSION, setup: [...busyLines(), ...setupLines()] });
  const errs = recentErrors();

  const send = async () => {
    try {
      const r = await shareReport(text());
      if (r === 'copied') toast('Report copied — paste it into your Claude chat');
      if (r === 'failed') toast('Could not share or copy — use "Show report" and copy it by hand');
    } catch (e) {
      toast(e.message);
    }
  };

  return (
    <div class="set-form report">
      <p class="muted small">
        Describe what went wrong, then send the report to the Claude app (or post it on GitHub). It adds the app version, the screen you were on, what's set up and the
        last errors — never your passwords or keys. Send a screenshot along with it if it helps.
      </p>
      <textarea rows={3} placeholder="What went wrong? e.g. Knaben shows an error on every book" value={note} onInput={(e) => setNote(e.currentTarget.value)} />
      <div class="btn-row">
        <button class="btn primary" onClick={send}>
          {Capacitor.isNativePlatform() ? 'Send to Claude…' : 'Share / copy report'}
        </button>
        <a class="btn secondary" href={githubIssueUrl(text(), note)} target="_blank" rel="noopener">
          GitHub
        </a>
      </div>
      <div class="btn-row small">
        <button class="link-btn" onClick={() => setShow(!show)}>
          {show ? 'Hide report' : 'Show report'} · {errs.length} recent error{errs.length === 1 ? '' : 's'}
        </button>
        {show && (
          <button class="link-btn" onClick={async () => toast((await copyText(text())) ? 'Copied' : 'Could not copy')}>
            Copy
          </button>
        )}
        {errs.length > 0 && (
          <button
            class="link-btn"
            onClick={() => {
              clearErrors();
              bump((x) => x + 1);
              toast('Error log cleared');
            }}
          >
            Clear log
          </button>
        )}
      </div>
      {show && <pre class="report-text">{text()}</pre>}
    </div>
  );
}

/** Settings → Issues & support: known issues, ideas, and a detailed log for hard-to-catch problems. */
// Tips, never required: the app stays free. A link shows only once its address is filled in.
const KOFI_URL = ''; // e.g. https://ko-fi.com/<name>
const SPONSORS_URL = ''; // e.g. https://github.com/sponsors/<name>

export function SupportLinks() {
  const [detail, setDetail] = useState(detailedLog());
  return (
    <div class="support-links">
      <a class="set-link" href={ISSUES_URL} target="_blank" rel="noopener">
        <Icon name="list" size={18} /> Known issues and fixes (GitHub)
      </a>
      <a class="set-link" href={featureUrl()} target="_blank" rel="noopener">
        <Icon name="plus" size={18} /> Suggest a feature
      </a>
      {/* AudioYam's own subreddit: news, questions and requests from other listeners. */}
      <a class="set-link" href="https://www.reddit.com/r/audiohubapp/" target="_blank" rel="noopener">
        <Icon name="user" size={18} /> Community on Reddit (r/audiohubapp)
      </a>
      {(KOFI_URL || SPONSORS_URL) && (
        <p class="support-tip muted small">
          AudioYam is free and stays free. If it's made your listening better, you can{' '}
          {KOFI_URL && (
            <a href={KOFI_URL} target="_blank" rel="noopener">
              buy the developer a coffee
            </a>
          )}
          {KOFI_URL && SPONSORS_URL ? ' or ' : ''}
          {SPONSORS_URL && (
            <a href={SPONSORS_URL} target="_blank" rel="noopener">
              sponsor it on GitHub
            </a>
          )}
          .
        </p>
      )}
      <label class="set-row">
        <div>
          <b>Detailed logging</b>
          <small>Also keeps the app's warnings in the report, for a problem that's hard to catch. Turn it on, make it happen again, then send the report below.</small>
        </div>
        <input
          type="checkbox"
          class="switch"
          checked={detail}
          onChange={(e) => {
            setDetailedLog(e.currentTarget.checked);
            setDetail(e.currentTarget.checked);
          }}
        />
      </label>
    </div>
  );
}
