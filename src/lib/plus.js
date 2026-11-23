// Which features are Plus (one-time unlock) or need the AI pass (AI without your own key) — for the
// store edition only. AudioYam itself is free and complete: here every feature is always on.
// A store build sets VITE_EDITION=store and calls setPurchases() with what was bought, so each
// screen asks hasPlus('liveText') instead of knowing about stores or prices.
// Plan: store-edition/STORE_PLAN.md (bytewatch-stremio-addon), "Decided 23 Nov".

/** Plus (one-time): features that cost nothing to run but take real work. */
export const PLUS = ['liveText', 'highlights', 'quoteCards', 'aiOwnKey', 'translation', 'statsHistory', 'themes', 'cloudFolders', 'mediaServers'];
/** AI pass (subscription): AI the app pays for, when you have no AI key of your own. */
export const AI_PASS = ['aiNoKey', 'cloudVoices'];

const STORE = import.meta.env?.VITE_EDITION === 'store';
let bought = { plus: false, aiPass: false };

/** The store build reports what was bought (from Apple / Google), e.g. { plus: true }. */
export const setPurchases = (p) => (bought = { ...bought, ...p });

/**
 * Can this feature be used? Always yes in AudioYam. In the store edition: free features yes,
 * Plus features with Plus, AI-pass features with the AI pass.
 */
export function hasPlus(feature, { store = STORE, have = bought } = {}) {
  if (!store) return true;
  if (AI_PASS.includes(feature)) return !!have.aiPass;
  if (PLUS.includes(feature)) return !!have.plus;
  return true;
}
