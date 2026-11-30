import { expect, it } from 'vitest';
import { partOffers } from '../../../src/screens/tech/local-parts/catalog';

it('lists demo offers for the action parts, in stock first, then nearest', () => {
  const [pump] = partOffers('pack_velq_wv', ['WV7-DP-01']);
  expect(pump.code).toBe('WV7-DP-01');
  expect(pump.offers.map(offer => [offer.km, offer.available])).toEqual([[3.2, true], [6.8, true], [1.4, false]]);
  expect(pump.offers.every(offer => offer.shop.endsWith('· demo'))).toBe(true);
  expect(partOffers('pack_velq_wv', [])).toEqual([]);
  expect(partOffers('pack_velq_wv', ['NO-SUCH-PART'])).toEqual([]);
  expect(partOffers('pack_unknown', ['WV7-DP-01'])).toEqual([]);
});
