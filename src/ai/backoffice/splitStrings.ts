import { defineStrings } from '../../lib/i18n/index.svelte';

export const s = defineStrings({
  en: { reopen: 'Review saved split', split: 'Split visit note', private: 'Private visit entry · on this device', network: 'For the service network',
    address: 'Visit address', phone: 'Contact phone', amount: 'Visit amount', payment: 'Payment status', equipment: 'Equipment',
    symptom: 'Symptom', workDone: 'Steps taken', confirm: 'Confirm split and review case', blocked: 'Remove private details from the network fields.',
    failed: 'Could not save the split. Try again.', manual: 'Manual split · fill in both parts.', working: 'Reading your note on this device…' },
  pl: { reopen: 'Sprawdź zapisany podział', split: 'Podziel notatkę z wizyty', private: 'Prywatny wpis wizyty · na tym urządzeniu', network: 'Dla sieci serwisowej',
    address: 'Adres wizyty', phone: 'Telefon kontaktowy', amount: 'Kwota wizyty', payment: 'Status płatności', equipment: 'Urządzenie',
    symptom: 'Objaw', workDone: 'Wykonane kroki', confirm: 'Zatwierdź podział i sprawdź sprawę', blocked: 'Usuń dane prywatne z pól dla sieci.',
    failed: 'Nie udało się zapisać podziału. Spróbuj ponownie.', manual: 'Podział ręczny · uzupełnij obie części.', working: 'Odczytywanie notatki na tym urządzeniu…' },
});
