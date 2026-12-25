import { describe, it, expect } from 'vitest';
import { seriesName, pickVolume } from '../src/lib/comicvine.js';

describe('Comic Vine', () => {
  it('series name from an issue title', () => {
    expect(seriesName('Saga #12 (2013)')).toBe('Saga');
    expect(seriesName('Saga Vol. 3')).toBe('Saga');
    expect(seriesName('The Walking Dead: Compendium One')).toBe('The Walking Dead');
  });
  it('picks the same-named series with the most issues', () => {
    const r = [
      { name: 'Saga of the Swamp Thing', count_of_issues: 45 },
      { name: 'Saga', count_of_issues: 66, start_year: '2012', publisher: { name: 'Image' }, deck: '<p>Star-crossed lovers.</p>', image: { medium_url: 'https://x/c.jpg' }, site_detail_url: 'https://comicvine.gamespot.com/saga/' },
      { name: 'Saga', count_of_issues: 3 },
    ];
    expect(pickVolume(r, 'Saga #1')).toEqual({ name: 'Saga', publisher: 'Image', year: '2012', issues: 66, summary: 'Star-crossed lovers.', cover: 'https://x/c.jpg', link: 'https://comicvine.gamespot.com/saga/' });
    expect(pickVolume([{ name: 'Sagas of Iceland' }], 'Saga')).toBe(null);
  });
});
