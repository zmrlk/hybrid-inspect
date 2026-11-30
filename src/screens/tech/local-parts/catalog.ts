import espresso from '../../../../public/demo/espresso/shop-offers.json';
import halvorn from '../../../../public/demo/halvorn/shop-offers.json';
import heatPump from '../../../../public/demo/heat-pump/shop-offers.json';
import washer from '../../../../public/demo/washer/shop-offers.json';

const shopsByPack = new Map([espresso, halvorn, heatPump, washer].map(file => [file.packId, file.shops]));

export interface Offer { shop: string; km: number; pln: number; available: boolean }

/** Fictional demo shop offers for the given part numbers, in stock first, then nearest. */
export function partOffers(packId: string, partNumbers: readonly string[]): { code: string; offers: Offer[] }[] {
  const shops = shopsByPack.get(packId) ?? [];
  return partNumbers.map(code => ({
    code,
    offers: shops.flatMap(({ shop, km, stock }) => stock.filter(part => part.code === code)
      .map(({ pln, available }) => ({ shop, km, pln, available })))
      .sort((a, b) => Number(b.available) - Number(a.available) || a.km - b.km),
  })).filter(part => part.offers.length);
}
