import { defineStrings } from '../../../lib/i18n/index.svelte';

export const strings = defineStrings({
  en: {
    filtered: (what: string) => `Showing ${what}`,
    noMatch: 'Nothing in the library for this device.',
    showAll: 'Show all',
    noActions: 'No field actions for this device yet.',
  },
  pl: {
    filtered: (what) => `Pokazuję: ${what}`,
    noMatch: 'Biblioteka nie ma nic dla tego urządzenia.',
    showAll: 'Pokaż wszystko',
    noActions: 'Brak czynności serwisowych dla tego urządzenia.',
  },
});
