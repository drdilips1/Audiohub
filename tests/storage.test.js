import { describe, it, expect } from 'vitest';
import { storageGroups, voiceLabel, fmtBytes } from '../src/lib/storage.js';

describe('Settings → Storage', () => {
  const parts = {
    native: { update: 48e6, temp: 20e6, books: [{ name: 'Dune.epub', bytes: 3e6 }], voices: [{ id: 'sherpa-onnx-whisper-base.en', bytes: 160e6 }, { id: 'vits-piper-en_US-amy-medium', bytes: 64e6 }] },
    ebooks: [
      { uid: 'a', title: 'Batman #1', format: 'CBZ', bytes: 210e6 },
      { uid: 'b', title: 'Sapiens', format: 'EPUB', bytes: 2e6 },
      { uid: 'c', title: 'Solo Leveling 1', format: 'CBR', bytes: 90e6 },
    ],
    chapters: [{ id: 'p1', title: 'Chapter 1', bytes: 8e6 }],
    imported: [{ uid: 'i', title: 'Dune', name: 'Dune.epub' }],
  };
  it('groups what the app keeps, biggest first, comics apart from ebooks', () => {
    const g = storageGroups(parts);
    expect(g.map((x) => x.key)).toEqual(['comics', 'voices', 'update', 'temp', 'chapters', 'added', 'ebooks']);
    expect(g[0].bytes).toBe(300e6);
    expect(g[0].items.map((i) => i.label)).toEqual(['Batman #1', 'Solo Leveling 1']);
    expect(g.find((x) => x.key === 'added').items[0].bytes).toBe(3e6);
  });
  it('leaves out what is empty', () => {
    expect(storageGroups({ native: { update: 0, temp: 0 } })).toEqual([]);
  });
  it('names voices and models like a person would', () => {
    expect(voiceLabel('sherpa-onnx-whisper-base.en')).toBe('Live Text model (base.en)');
    expect(voiceLabel('vits-piper-en_US-amy-medium')).toBe('Voice: Amy (en-US)');
  });
  it('writes sizes short', () => {
    expect(fmtBytes(1.62e9)).toBe('1.6 GB');
    expect(fmtBytes(240e6)).toBe('240 MB');
    expect(fmtBytes(12e3)).toBe('12 KB');
  });
  it("keeps what's in Downloads/Audiohub apart (the phone's storage, not the app's)", () => {
    const g = storageGroups({ ebooks: [{ uid: 'x', title: 'Batman #2', format: 'CBZ', bytes: 150e6, shared: true }], imported: [{ uid: 'y', title: 'Dune', name: '', shared: true, bytes: 3e6 }] });
    expect(g.map((x) => x.key)).toEqual(['shared']);
    expect(g[0].outside).toBe(true);
    expect(g[0].items.map((i) => i.kind)).toEqual(['kept', 'added']);
  });
});
