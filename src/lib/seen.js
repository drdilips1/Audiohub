// Whether the app is really in front of you. While a book plays with the screen off, the Android
// app keeps its page "shown" (so the car and the player keep being answered) and marks it
// html[data-away]. Work that's only for your eyes — the Home banner turning, a fresh mix of
// books, update checks — waits for this, or it ran all night: a phone copy playing for 5 hours
// with the screen off moved ~900,000 Wi-Fi packets, mostly new banner covers (2 Dec).
export const seenNow = () => typeof document !== 'undefined' && document.visibilityState === 'visible' && !document.documentElement.dataset.away;
