import { defineStrings } from '../../../lib/i18n/index.svelte';

const en = {
  backOffice: 'My jobs',
  newJob: 'New job',
  addCustomer: 'Add customer',
  loadDemo: 'Load demo visit',
  loadFailed: 'Local customer files could not be opened.',
  open: 'Open',
  unpaid: (count: number) => (count === 1 ? '1 unpaid' : `${count} unpaid`),
  due: (date: string, reason: string) => `Follow-up ${date}: ${reason}`,
  summary: 'Day summary',
  summarize: 'Summarize my day on device',
  working: 'Gemini Nano is working on this device…',
  manual: (reason: string) => `Manual summary: ${reason}`,
};

const pl: Parameters<typeof defineStrings<typeof en>>[0]['pl'] = {
  backOffice: 'Moje zlecenia',
  newJob: 'Nowe zlecenie',
  addCustomer: 'Dodaj klienta',
  loadDemo: 'Wczytaj wizytę demo',
  loadFailed: 'Nie udało się otworzyć lokalnej kartoteki klientów.',
  open: 'Otwarte',
  unpaid: (count: number) => (count === 1 ? '1 nieopłacone' : `nieopłacone: ${count}`),
  due: (date: string, reason: string) => `Kolejna wizyta ${date}: ${reason}`,
  summary: 'Podsumowanie dnia',
  summarize: 'Podsumuj mój dzień na urządzeniu',
  working: 'Gemini Nano pracuje na tym urządzeniu…',
  manual: (reason: string) => `Podsumowanie ręczne: ${reason}`,
};

export const strings = defineStrings({ en, pl });
export const s = strings;
