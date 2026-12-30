// Start-up: load the look you picked (Settings → Appearance → Look). Journal is its own set of
// screens; if it ever fails to load, the app starts in Classic instead.
import { lookNow } from './lib/look.js';

if (lookNow() === 'journal') {
  import('./journal/main.jsx').catch((e) => {
    console.error('Journal look failed to load', e);
    try {
      localStorage.setItem('inkwell:look', '"classic"');
    } catch {}
    location.reload();
  });
} else {
  import('./main.jsx');
}
