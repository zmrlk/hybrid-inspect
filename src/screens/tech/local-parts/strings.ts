import { defineStrings } from '../../../lib/i18n/index.svelte';

export const s = defineStrings({
  en: {
    title: 'Nearby parts · demo shops',
    needed: (code: string, shops: number) => `Part needed · ${code} · in stock at ${shops} demo ${shops === 1 ? 'shop' : 'shops'} nearby`,
    yes: 'In stock', no: 'Out of stock', unverified: 'Unverified',
  },
  pl: {
    title: 'Części w pobliżu · sklepy demo',
    needed: (code: string, shops: number) => `Potrzebna część · ${code} · dostępna w sklepach demo w pobliżu: ${shops}`,
    yes: 'Dostępna', no: 'Brak w sklepie', unverified: 'Niezweryfikowane',
  },
});
