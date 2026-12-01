import { describe, it, expect, vi } from 'vitest';
// The player (loaded by podcasts.js for playing) isn't needed here.
vi.mock('../src/lib/player.js', () => ({ onFinished() {}, patchBook() {}, playBook() {}, setShowPrefsSource() {}, subscribe() {} }));
const pod = await import('../src/sources/podcasts.js');

describe('playing an episode again from its saved summary', () => {
  it('finds its audio link again (Up next)', async () => {
    pod.podcasts.set({ subs: [], queue: [{ uid: 'pe:x1', title: 'Essentials', url: 'https://cdn/x1.mp3', duration: 2220, podcast: { title: 'Huberman Lab' } }], played: {} });
    const d = await pod.details({ uid: 'pe:x1', source: 'pod', title: 'Essentials' });
    expect(d.tracks[0].url).toBe('https://cdn/x1.mp3');
    expect(d.title).toBe('Essentials');
  });
  it('keeps an episode that already has its link', async () => {
    const b = { uid: 'pe:y', tracks: [{ url: 'https://a/y.mp3' }] };
    expect(await pod.details(b)).toBe(b);
  });
  it('says so when the episode is nowhere to be found (not "no audiobook found")', async () => {
    await expect(pod.details({ uid: 'pe:none', source: 'pod' })).rejects.toThrow(/isn't in its show's feed/);
  });
  it('plays from the audio link Continue keeps when the feeds no longer have it (issue #15)', async () => {
    const { summarize } = await import('../src/lib/store.js');
    const s = summarize(pod.asBook({ uid: 'pe:old', feedUrl: '', title: 'Old one', url: 'https://cdn/old.mp3', duration: 60 }, { title: 'Show' }));
    expect(s.epUrl).toBe('https://cdn/old.mp3');
    const d = await pod.details(s);
    expect(d.tracks[0].url).toBe('https://cdn/old.mp3');
  });
});

describe('Continue on a podcast episode (its id starts "pe:")', () => {
  it('reaches the podcast source, which finds the audio link again', async () => {
    const { sourceOf } = await import('../src/sources/index.js');
    expect(sourceOf('pe:abc123')).toBe('pod');
    expect(sourceOf('abs:li_1')).toBe('abs');
  });
  it('gets its tracks back from the saved summary (what Continue keeps)', async () => {
    pod.podcasts.set({ subs: [], queue: [{ uid: 'pe:x9', title: 'Essentials', url: 'https://cdn/x9.mp3', duration: 2220, podcast: { title: 'Huberman Lab' } }], played: {} });
    const { getDetails } = await import('../src/sources/index.js');
    const d = await getDetails({ uid: 'pe:x9', source: 'pod', kind: 'audio', title: 'Essentials', author: 'Huberman Lab' });
    expect(d.tracks?.[0]?.url).toBe('https://cdn/x9.mp3');
  });
});

describe('Mark played (issue #15)', () => {
  it('clears the progress bar, and Mark unplayed starts it again', async () => {
    const { progress } = await import('../src/lib/store.js');
    pod.podcasts.set({ subs: [], queue: [], played: {} });
    progress.set({ 'pe:m': { book: { uid: 'pe:m', source: 'pod' }, percent: 0.4, time: 600, global: 600 } });
    pod.markPlayed({ uid: 'pe:m' });
    expect(progress.get()['pe:m'].finished).toBe(true);
    expect(progress.get()['pe:m'].percent).toBe(1);
    pod.markPlayed({ uid: 'pe:m' }, false);
    expect(progress.get()['pe:m'].finished).toBe(false);
    expect(progress.get()['pe:m'].time).toBe(0);
  });
});

describe('the next episode of the show', () => {
  it('is nothing without a saved feed, or when turned off for the show', () => {
    expect(pod.nextInShow({ uid: 'pe:zz', feedUrl: 'https://none' })).toBe(null);
    pod.setShowPref('https://feed/x', { noAutoNext: true });
    expect(pod.nextInShow({ uid: 'pe:n1', feedUrl: 'https://feed/x' })).toBe(null);
  });
});
