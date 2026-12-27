// A search you started goes first: background lookups wait for it (8 s at most).
import { describe, it, expect, vi } from 'vitest';
import { foreground, backgroundTurn } from '../src/lib/foreground.js';

describe('foreground searches', () => {
  it('lets background work run at once when nothing is searching', async () => {
    let ran = false;
    await backgroundTurn().then(() => (ran = true));
    expect(ran).toBe(true);
  });
  it('holds background work until the search ends', async () => {
    let end;
    foreground(new Promise((r) => (end = r)));
    let ran = false;
    const p = backgroundTurn().then(() => (ran = true));
    await Promise.resolve();
    expect(ran).toBe(false);
    end();
    await p;
    expect(ran).toBe(true);
  });
  it('never holds it longer than 8 s', async () => {
    vi.useFakeTimers();
    foreground(new Promise(() => {}));
    let ran = false;
    const p = backgroundTurn().then(() => (ran = true));
    vi.advanceTimersByTime(8000);
    await p;
    expect(ran).toBe(true);
    vi.useRealTimers();
  });
});
