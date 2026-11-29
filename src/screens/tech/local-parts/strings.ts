import { defineStrings } from '../../../lib/i18n/index.svelte';

export const s = defineStrings({
  en: {
    title: 'Nearby parts · demo shops', code: 'Part number', sort: 'Sort shops', distance: 'Distance',
    availability: 'Availability', yes: 'In stock', no: 'Out of stock', unverified: 'Unverified',
    order: 'Record order', ordered: 'Ordered', empty: 'No matching shop offers.',
  },
  pl: {
    title: 'Części w pobliżu · sklepy demo', code: 'Numer części', sort: 'Sortuj sklepy', distance: 'Odległość',
    availability: 'Dostępność', yes: 'Dostępna', no: 'Brak w sklepie', unverified: 'Niezweryfikowane',
    order: 'Zapisz zamówienie', ordered: 'Zamówiono', empty: 'Brak ofert dla tej części.',
  },
});
