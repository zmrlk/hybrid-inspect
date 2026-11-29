import { defineStrings } from '../../../lib/i18n/index.svelte';

export const strings = defineStrings({
  en: {
    origin: 'Cases are opened by technicians in the field, after they approve what leaves the phone. The network starts new work with a work order.',
    newOrder: 'New work order',
  },
  pl: {
    origin: 'Sprawy zakładają serwisanci w terenie, gdy zatwierdzą, co wychodzi z telefonu. Sieć zaczyna nową pracę od zlecenia serwisowego.',
    newOrder: 'Nowe zlecenie',
  },
});
