// The film parts away from the book page (Watchroom, Books behind the films), loaded only when shown and
// only in the full edition: the store build drops these imports altogether.
import { useEffect, useState } from 'preact/hooks';

function later(name) {
  return function Later(props) {
    const [C, setC] = useState(null);
    useEffect(() => {
      // Written out (not STORE) so the build can drop the import from the store edition.
      if (import.meta.env.VITE_EDITION !== 'store') import('./film-rooms.jsx').then((m) => setC(() => m[name])).catch(() => {});
    }, []);
    return C ? <C {...props} /> : null;
  };
}
export const Watchroom = later('Watchroom');
export const WatchroomEntry = later('WatchroomEntry');
export const BooksBehindFilms = later('BooksBehindFilms');
export const FilmContinueCards = later('FilmContinueCards');
export const FilmContinueLine = later('FilmContinueLine');
