import { defineStrings } from '../../lib/i18n/index.svelte';

export const s = defineStrings({
  en: {
    local: 'On the device', privacy: 'What leaves the device', cloud: 'In the cloud', rules: 'How code decides',
    review: 'Check the photo', reviewText: 'When available, Gemini Nano checks photo quality, reads the nameplate, flags personal data and drafts the service card.',
    job: 'Prepare a job', jobText: 'Nano can turn rough notes into a service note, suggest items from the price list and draft a follow-up.',
    log: 'Clean a device log', logText: 'Code removes site settings. Nano picks technical fragments from log notes, and code checks them against the original.',
    approve: 'Review the export', approveText: 'The original photo and raw note stay here. Approve the masked image and card to share them. Site contact and address are shared with the network only if selected.',
    location: 'Look up an address', locationText: 'Tap “Use my location” and allow location access to send rounded coordinates to Nominatim for a street address.',
    decision: 'See a case decision', decisionText: 'Cloud Gemini uses the approved card, masked photo and manufacturer documents to propose a next step. Repair proposals come from the approved action catalogue.',
    manual: 'Ask the manual', manualText: 'Detected contact details block a question before inference. For a whole-PDF question, cloud Gemini looks for a passage in the verified manual.',
    stop: 'Inspect a decision', stopText: 'A matching STOP rule takes priority before the model runs. For a proposed repair, code checks the action against the device and verifies quotes against the manual pages.',
  },
  pl: {
    local: 'Na urządzeniu', privacy: 'Co opuszcza urządzenie', cloud: 'W chmurze', rules: 'Jak kod sprawdza decyzję',
    review: 'Sprawdź zdjęcie', reviewText: 'Gdy Gemini Nano jest dostępny, ocenia jakość zdjęcia, odczytuje tabliczkę znamionową, wskazuje dane osobowe i przygotowuje kartę serwisową.',
    job: 'Przygotuj zlecenie', jobText: 'Nano może uporządkować zapiski w notatkę serwisową, zaproponować pozycje z cennika i kolejny kontakt.',
    log: 'Oczyść dziennik urządzenia', logText: 'Kod usuwa ustawienia instalacji. Nano wybiera techniczne fragmenty notatek z dziennika, a kod porównuje je z oryginałem.',
    approve: 'Sprawdź eksport', approveText: 'Oryginalne zdjęcie i surowa notatka zostają tutaj. Zatwierdź zamaskowane zdjęcie i kartę, aby je udostępnić. Adres i dane kontaktowe trafią do sieci serwisowej tylko po zaznaczeniu tej opcji.',
    location: 'Sprawdź adres', locationText: 'Wybierz adres z lokalizacji i zezwól na jej odczyt. Przeglądarka wyśle zaokrąglone współrzędne do Nominatim, aby uzyskać adres.',
    decision: 'Zobacz decyzję w sprawie', decisionText: 'Gemini w chmurze korzysta z zatwierdzonej karty, zamaskowanego zdjęcia i dokumentacji producenta. Proponując naprawę, wybiera czynność z zatwierdzonego katalogu.',
    manual: 'Zapytaj o instrukcję', manualText: 'Wykryte dane kontaktowe blokują pytanie przed wywołaniem modelu. Przy pytaniu do całego pliku PDF Gemini w chmurze szuka odpowiedniego fragmentu w zweryfikowanej instrukcji.',
    stop: 'Sprawdź podstawę decyzji', stopText: 'Pasująca reguła STOP rozstrzyga sprawę przed wywołaniem modelu. Przy propozycji naprawy kod sprawdza, czy czynność pasuje do urządzenia, i weryfikuje cytaty na stronach instrukcji.',
  },
});
