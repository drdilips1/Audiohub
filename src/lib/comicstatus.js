// Comics you put on hold or marked completed by hand (the Comics shelf's other statuses —
// Reading, Plan to read — come from your progress and Read later): uid -> 'hold' | 'completed'.
import { persisted } from './store.js';

export const comicStatus = persisted('comicStatus', {});
export const setComicStatus = (uid, status) =>
  comicStatus.set((all) => {
    const next = { ...all };
    if (status) next[uid] = status;
    else delete next[uid];
    return next;
  });
