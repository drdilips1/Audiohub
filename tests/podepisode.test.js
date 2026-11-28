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
  it('gives back the summary when the episode is nowhere to be found', async () => {
    const d = await pod.details({ uid: 'pe:none', source: 'pod' });
    expect(d.tracks).toBeUndefined();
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
