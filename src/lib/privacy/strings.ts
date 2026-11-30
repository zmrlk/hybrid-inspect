import { defineStrings } from '../i18n/index.svelte';

export const privacyStrings = defineStrings({
  en: {
    privateQuestion: 'Question not sent. Remove customer names and contact details before searching the manual.',
    privateCard: 'Remove customer names and contact details from the service card before sharing it.',
    directoryUnavailable: 'Local customer names could not be checked. Try again.',
  },
  pl: {
    privateQuestion: 'Pytanie nie zostało wysłane. Usuń nazwiska klientów i dane kontaktowe przed przeszukaniem instrukcji.',
    privateCard: 'Przed udostępnieniem karty serwisowej usuń z niej nazwiska klientów i dane kontaktowe.',
    directoryUnavailable: 'Nie udało się sprawdzić nazwisk w lokalnej kartotece. Spróbuj ponownie.',
  },
});
