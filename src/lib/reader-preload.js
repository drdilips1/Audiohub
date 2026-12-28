// An ebook fetched before the reader opens (owner, 28 Dec): the book page's Read shows the download as a
// ring and opens the reader once the file is here, instead of opening onto "Downloading…".
const ready = new Map(); // uid -> Promise of the loaded book

export function preload(book, load) {
  if (!ready.has(book.uid)) ready.set(book.uid, load(book).catch((e) => (ready.delete(book.uid), Promise.reject(e))));
  return ready.get(book.uid);
}

/** The reader takes what was fetched for it (once), else loads it itself. */
export function takePreloaded(uid) {
  const p = ready.get(uid);
  ready.delete(uid);
  return p || null;
}
