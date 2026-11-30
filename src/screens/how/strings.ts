import { defineStrings } from '../../lib/i18n/index.svelte';

export const s = defineStrings({
  en: {
    local: 'On the device', privacy: 'What leaves the device', cloud: 'In the cloud, approved data only', rules: 'How code decides',
    nameplate: 'Read the nameplate', nameplateText: 'Gemini Nano reads the manufacturer, model and serial number from a nameplate photo. Code matches the model to a verified manufacturer pack and flags a serial that does not fit it.',
    review: 'Check the fault photo', reviewText: 'Gemini Nano checks photo quality, flags personal data in a 3×3 grid and drafts the service card. Without Nano you fill in the card yourself.',
    job: 'Prepare a job', jobText: 'Nano can turn rough notes into a service note, suggest items from the price list and a follow-up date. Prices, totals and dates are set in code.',
    log: 'Clean a device log', logText: 'Code removes site settings. Nano picks technical fragments from log notes, and code checks them against the original.',
    approve: 'Review the export', approveText: 'The original photo, raw note and customer details stay here. The mask is painted into a new image and checked again. Only the card fields and the masked photo leave, after you approve them. Site address and contact go to the network only if selected.',
    location: 'Look up an address', locationText: 'Optional: tap “Use my location” and allow location access to send rounded coordinates to Nominatim for a street address.',
    manual: 'Ask the manual', manualText: 'Detected contact details block a question before inference. For a whole-PDF question, cloud Gemini reads one verified manual and an answer is shown only when its quote is found on the cited page.',
    decision: 'See a case decision', decisionText: 'For a case linked to a network visit, cloud Gemini reads the approved card, masked photo and manufacturer documents and checks parts stock. It may only choose an action from the approved catalogue.',
    stop: 'Inspect a decision', stopText: 'Catalogue actions, STOP rules and manual quotes are data in manufacturer packs. A matching STOP rule takes priority before the model runs. Code checks a proposed action against the device and verifies its quote on the manual page. The demo ships packs for fictional brands only. A device outside them still reaches the network, which escalates the case or asks for evidence; no repair is shown without a manual quote.',
    badge: 'Read the source badge', badgeText: 'Every AI result shows where it ran, On device or Cloud, as reported by Firebase AI Logic. Work done by hand shows Manual.',
  },
  pl: {
    local: 'Na urządzeniu', privacy: 'Co opuszcza urządzenie', cloud: 'W chmurze, tylko zatwierdzone dane', rules: 'Jak kod sprawdza decyzję',
    nameplate: 'Odczytaj tabliczkę', nameplateText: 'Gemini Nano odczytuje producenta, model i numer seryjny ze zdjęcia tabliczki znamionowej. Kod dopasowuje model do zweryfikowanego pakietu producenta i oznacza numer, który do niego nie pasuje.',
    review: 'Sprawdź zdjęcie awarii', reviewText: 'Gemini Nano ocenia jakość zdjęcia, wskazuje dane osobowe w siatce 3×3 i przygotowuje kartę serwisową. Bez Nano kartę wypełniasz sam.',
    job: 'Przygotuj zlecenie', jobText: 'Nano może uporządkować zapiski w notatkę serwisową, zaproponować pozycje z cennika i termin kolejnego kontaktu. Ceny, sumy i daty ustala kod.',
    log: 'Oczyść dziennik urządzenia', logText: 'Kod usuwa ustawienia instalacji. Nano wybiera techniczne fragmenty notatek z dziennika, a kod porównuje je z oryginałem.',
    approve: 'Sprawdź eksport', approveText: 'Oryginalne zdjęcie, surowa notatka i dane klienta zostają tutaj. Maska jest wpisywana w nowy obraz i sprawdzana ponownie. Wychodzą tylko pola karty i zamaskowane zdjęcie, po Twoim zatwierdzeniu. Adres i kontakt trafiają do sieci serwisowej tylko po zaznaczeniu tej opcji.',
    location: 'Sprawdź adres', locationText: 'Opcjonalnie: wybierz adres z lokalizacji i zezwól na jej odczyt. Przeglądarka wyśle zaokrąglone współrzędne do Nominatim, aby uzyskać adres.',
    manual: 'Zapytaj o instrukcję', manualText: 'Wykryte dane kontaktowe blokują pytanie przed wywołaniem modelu. Przy pytaniu do całego pliku PDF Gemini w chmurze czyta jedną zweryfikowaną instrukcję, a odpowiedź pojawia się tylko wtedy, gdy jej cytat znajduje się na wskazanej stronie.',
    decision: 'Zobacz decyzję w sprawie', decisionText: 'W sprawie powiązanej z wizytą sieci Gemini w chmurze czyta zatwierdzoną kartę, zamaskowane zdjęcie i dokumentację producenta oraz sprawdza stan części. Może wybrać tylko czynność z zatwierdzonego katalogu.',
    stop: 'Sprawdź podstawę decyzji', stopText: 'Czynności z katalogu, reguły STOP i cytaty z instrukcji są danymi w pakietach producenta. Pasująca reguła STOP rozstrzyga sprawę przed wywołaniem modelu. Kod sprawdza, czy proponowana czynność pasuje do urządzenia, i weryfikuje jej cytat na stronie instrukcji. Demo ma pakiety wyłącznie fikcyjnych marek. Urządzenie spoza nich i tak trafia do sieci, która eskaluje sprawę albo prosi o dowody; bez cytatu z instrukcji aplikacja nie pokazuje naprawy.',
    badge: 'Odczytaj plakietkę źródła', badgeText: 'Każdy wynik AI pokazuje, gdzie powstał: Na urządzeniu albo Chmura, według Firebase AI Logic. Praca ręczna ma plakietkę Ręcznie.',
  },
});
