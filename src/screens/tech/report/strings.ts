import { defineStrings } from '../../../lib/i18n/index.svelte';

export const s = defineStrings({
  en: {
    title: 'Visit report', open: 'Visit report', customer: 'Customer', device: 'Device', serial: 'Serial number',
    work: 'Work and manual reference', items: 'Items', total: 'Total', payment: 'Payment', summary: 'Summary for the customer',
    write: 'Write summary on device', writing: 'Writing on this device…', signature: 'Customer signature',
    print: 'Print or save as PDF', back: 'Back to job', loading: 'Opening the job…', noJob: 'No paid job selected.',
    local: 'Made on this device. Nothing was sent to the network or the cloud.',
  },
  pl: {
    title: 'Protokół wizyty', open: 'Protokół wizyty', customer: 'Klient', device: 'Urządzenie', serial: 'Numer seryjny',
    work: 'Wykonana praca i odwołanie do instrukcji', items: 'Pozycje', total: 'Razem', payment: 'Płatność', summary: 'Podsumowanie dla klienta',
    write: 'Napisz podsumowanie na urządzeniu', writing: 'Piszę na tym urządzeniu…', signature: 'Podpis klienta',
    print: 'Drukuj lub zapisz jako PDF', back: 'Wróć do zlecenia', loading: 'Otwieram zlecenie…', noJob: 'Nie wybrano opłaconego zlecenia.',
    local: 'Przygotowano na tym urządzeniu. Nic nie wysłano do sieci ani do chmury.',
  },
});
