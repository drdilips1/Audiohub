// Two interchangeable audio engines with the same surface:
//  - native (Android): Media3/ExoPlayer via the InkwellPlayer plugin — plays
//    plain-http LAN servers, .m4b, huge files, in the background.
//  - html: an <audio> element, used in the browser preview.
import { Capacitor, registerPlugin } from '@capacitor/core';

const Native = registerPlugin('InkwellPlayer');
export const isNative = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('InkwellPlayer');
// Skip silence, volume boost and drift-off detection: the Android player's extras (the iPhone /
// iPad player is Apple's own, without them).
export const nativeExtras = isNative && Capacitor.getPlatform() === 'android';

/**
 * handlers: { time(pos, dur), playing(bool), waiting(), ready(), ended(), error(msg), remote(action) }
 */
export function createEngine(h) {
  return isNative ? nativeEngine(h) : htmlEngine(h);
}

function nativeEngine(h) {
  let pos = 0;
  let dur = 0;
  let playing = false;
  let wantPlay = false;
  const onSnap = (e) => {
    if (typeof e.position === 'number') pos = e.position;
    if (e.duration > 0) dur = e.duration;
    h.time(pos, dur);
  };
  Native.addListener('progress', onSnap);
  let suppressed = false;
  Native.addListener('state', (e) => {
    onSnap(e);
    if (e.buffering && e.playWhenReady) h.waiting();
    else h.ready();
    // Silenced by a phone call or another app taking the audio: show it as paused.
    const nowSuppressed = !!(e.suppressed && e.playWhenReady);
    if (nowSuppressed !== suppressed) {
      suppressed = nowSuppressed;
      h.interrupted?.(suppressed);
    }
    if (e.playing !== playing) {
      playing = e.playing;
      // A pause caused by buffering isn't a user pause.
      if (playing || !e.playWhenReady || e.ended || suppressed) h.playing(playing);
    }
  });
  Native.addListener('advanced', (e) => {
    pos = 0;
    dur = 0;
    h.advanced?.(e.item || 0);
  });
  Native.addListener('ended', () => {
    playing = false;
    h.ended();
  });
  Native.addListener('error', (e) => {
    playing = false;
    h.error(e.message || e.code || 'Playback failed');
  });
  Native.addListener('remote', (e) => h.remote(e.action, e));
  Native.addListener('shake', () => h.shake?.());

  return {
    async load(url, { start = 0, autoplay = true, headers, meta = {}, rate = 1 } = {}) {
      pos = start;
      dur = 0;
      wantPlay = autoplay;
      await Native.load({ url, headers: headers || {}, position: start, autoplay, rate, ...meta });
    },
    /** iPhone: the place the player kept itself while the app's code was asleep ({} elsewhere). */
    lastPlace: () => (Capacitor.getPlatform() === 'ios' ? Native.lastPlace() : Promise.resolve({})),
    /** Android: tell the app when the phone is shaken (to restart the sleep timer). */
    setShakeWatch: (on) => (nativeExtras ? Native.setShakeWatch({ on: !!on }).catch(() => {}) : Promise.resolve()),
    /** Android: a quiet note that the sleep timer paused the book ({ on, title, text }; on: false clears it). */
    sleepNote: (o) => (nativeExtras ? Native.sleepNote(o).catch(() => {}) : Promise.resolve()),
    setSkipSilence: (on) => Native.setSkipSilence({ on: !!on }),
    setBoost: (db) => Native.setBoost({ db: Number(db) || 0 }),
    /** Android: the 10-band equalizer, gains in dB (31 Hz … 16 kHz). */
    setEq: nativeExtras ? (gains) => Native.setEq({ gains }) : undefined,
    /** Android 9+: even out loudness, 0 off … 3 strong. */
    setLeveling: nativeExtras ? (level) => Native.setLeveling({ level: Number(level) || 0 }) : undefined,
    /** Android: extra lock-screen buttons (ids) and what the speed / sleep ones say now. */
    setLockButtons: nativeExtras ? (o) => Native.setLockButtons(o) : undefined,
    setWidget: nativeExtras ? (o) => Native.setWidget(o) : undefined,
    /** Android: Driving mode opened over the lock screen is done. */
    lockDone: nativeExtras ? () => Native.lockDone() : undefined,
    /** Android: loudness (dB per 20 ms) of the current file between two points — for the pause finder. */
    levels: nativeExtras ? ({ from, to }) => Native.levels({ from, to }) : undefined,
    /** Skip lengths, so the car's / headset's skip buttons work with the app asleep. */
    setSkips: (forward, back) => Native.setSkips({ forward: Number(forward) || 30, back: Number(back) || 15 }),
    /** The parts after the current one, played next by the phone itself. */
    queue: (items) => Native.queue({ items }),
    /** Warm a file up before play (first 64 KB; M4B/MP4 also its end, where the index often is). */
    warm: (url, headers, tail) => Native.warm({ url, headers: headers || {}, tail: !!tail }).catch(() => {}),
    play: () => ((wantPlay = true), Native.play()),
    pause: () => ((wantPlay = false), Native.pause()),
    seek(t) {
      pos = Math.max(0, t);
      h.time(pos, dur);
      return Native.seek({ position: pos });
    },
    setRate: (rate) => Native.setRate({ rate }),
    setVolume: (volume) => Native.setVolume({ volume }),
    stop: () => ((wantPlay = false), Native.stop()),
    get time() {
      return pos;
    },
    get duration() {
      return dur;
    },
    get paused() {
      return !wantPlay;
    },
  };
}

function htmlEngine(h) {
  const a = new Audio();
  a.preload = 'auto';
  a.addEventListener('playing', () => (h.ready(), h.playing(true)));
  a.addEventListener('pause', () => h.playing(false));
  a.addEventListener('waiting', () => h.waiting());
  a.addEventListener('canplay', () => h.ready());
  a.addEventListener('loadedmetadata', () => h.time(a.currentTime, a.duration || 0));
  a.addEventListener('timeupdate', () => h.time(a.currentTime, a.duration || 0));
  a.addEventListener('ended', () => h.ended());
  a.addEventListener('error', () => {
    if (!a.getAttribute('src')) return;
    const code = a.error?.code;
    h.error(code === 4 ? 'This browser cannot play this file or link' : a.error?.message || 'Could not load this audio stream');
  });

  // Browser media keys / lock screen.
  const ms = navigator.mediaSession;
  if (ms) {
    const set = (k, fn) => {
      try {
        ms.setActionHandler(k, fn);
      } catch {}
    };
    set('play', () => a.play());
    set('pause', () => a.pause());
    set('seekbackward', () => h.remote('previous'));
    set('seekforward', () => h.remote('next'));
    set('previoustrack', () => h.remote('previous'));
    set('nexttrack', () => h.remote('next'));
    set('seekto', (d) => d?.seekTime != null && (a.currentTime = d.seekTime));
  }

  return {
    async load(url, { start = 0, autoplay = true, meta = {}, rate = 1 } = {}) {
      a.src = url;
      a.playbackRate = rate;
      if (start > 0) {
        const seekOnce = () => {
          a.currentTime = start;
          a.removeEventListener('loadedmetadata', seekOnce);
        };
        a.addEventListener('loadedmetadata', seekOnce);
      }
      if (ms && window.MediaMetadata) {
        ms.metadata = new MediaMetadata({
          title: meta.title,
          artist: meta.artist,
          album: meta.album,
          artwork: meta.artwork ? [{ src: meta.artwork, sizes: '512x512' }] : [],
        });
      }
      if (autoplay) await a.play();
    },
    play: () => a.play(),
    pause: () => a.pause(),
    seek(t) {
      a.currentTime = Math.max(0, Math.min(t, (a.duration || t + 1) - 0.25));
      h.time(a.currentTime, a.duration || 0);
    },
    setRate: (r) => (a.playbackRate = r),
    setVolume: (v) => (a.volume = v),
    stop() {
      a.pause();
      a.removeAttribute('src');
      a.load();
    },
    get time() {
      return a.currentTime;
    },
    get duration() {
      return a.duration || 0;
    },
    get paused() {
      return a.paused;
    },
  };
}
