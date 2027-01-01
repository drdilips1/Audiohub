// A search you started gets the network first: background lookups (covers, details, tile
// ratings) wait while one is running — until it ends, or 8 s at most, so nothing waits for good.
let running = 0;
let wake = [];

/** Marks a search you started as running until the promise settles; returns the promise. */
export function foreground(p) {
  running++;
  const done = () => {
    running = Math.max(0, running - 1);
    if (!running) (wake.forEach((f) => f()), (wake = []));
  };
  Promise.resolve(p).then(done, done);
  return p;
}

/** Resolves when no search of yours is running (at once if none), or after 8 s. */
export function backgroundTurn() {
  if (!running) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(resolve, 8000);
    wake.push(() => (clearTimeout(t), resolve()));
  });
}

// The app's first seconds belong to what you see: the Home lists, covers, and a book you open.
const started = Date.now();
/** Resolves once the app has been open `ms` (at once after that). Tile ratings wait for it. */
export const afterStart = (ms = 6000) => new Promise((resolve) => setTimeout(resolve, Math.max(0, started + ms - Date.now())));
