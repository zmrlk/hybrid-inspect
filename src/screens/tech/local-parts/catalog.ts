import type { ServiceCard } from '../../../lib/contracts';
import espresso from '../../../../public/demo/espresso/pack.json';
import espressoShops from '../../../../public/demo/espresso/shop-offers.json';
import halvorn from '../../../../public/demo/halvorn/pack.json';
import halvornShops from '../../../../public/demo/halvorn/shop-offers.json';
import heatPump from '../../../../public/demo/heat-pump/pack.json';
import heatPumpShops from '../../../../public/demo/heat-pump/shop-offers.json';
import washer from '../../../../public/demo/washer/pack.json';
import washerShops from '../../../../public/demo/washer/shop-offers.json';

const catalogue = [
  { pack: espresso, shops: espressoShops }, { pack: halvorn, shops: halvornShops },
  { pack: heatPump, shops: heatPumpShops }, { pack: washer, shops: washerShops },
];
const models = catalogue.flatMap(({ pack }) => pack.DevicePack[0].models).sort((a, b) => b.length - a.length);

export type Sort = 'distance' | 'availability';
export interface LocalOrder { code: string; shop: string; pln: number }
export interface Offer extends LocalOrder { km: number; available: boolean }

export function deviceParts(equipment: string) {
  const words = ' ' + equipment.toUpperCase().replace(/[^A-Z0-9-]+/g, ' ').trim() + ' ';
  const model = models.find(value => words.includes(' ' + value.toUpperCase() + ' '));
  if (!model) return [];
  const entry = catalogue.find(({ pack }) => pack.DevicePack[0].models.includes(model));
  if (!entry) return [];
  const codes = new Set(entry.pack.PartStock.filter(part => part.fits.includes(model)).map(part => part.partNumber));
  return Array.from(codes, code => ({
    code,
    actions: entry.pack.FieldAction.filter(action => action.status === 'approved' && action.parts.some(p => p.partNumber === code)).map(action => action.title),
    offers: entry.shops.flatMap(({ shop, km, stock }) => stock.filter(p => p.code === code).map(p => ({ ...p, shop, km }))),
  }));
}

export function sortedOffers(offers: Offer[], sort: Sort) {
  return [...offers].sort((a, b) => (sort === 'availability' ? Number(b.available) - Number(a.available) : 0) || a.km - b.km);
}

/** Check saves a confirmed catalogue action as nextStep. A card can also name the part directly. */
export function cardPartCode(parts: ReturnType<typeof deviceParts>, card?: Pick<ServiceCard, 'nextStep' | 'workDone' | 'symptom'>) {
  if (!card) return '';
  const tokens = [card.nextStep, card.workDone, card.symptom].join(' ').toUpperCase().split(/[^A-Z0-9-]+/);
  const matches = parts.filter(p => tokens.includes(p.code) || p.actions.some(title => title === card.nextStep));
  return matches.length === 1 ? matches[0].code : '';
}
