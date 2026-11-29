# RedactBay: mapa ścieżek, wersja 2

Zgłoszenie: [MOJE-569](https://zmrlk.atlassian.net/browse/MOJE-569). Stan kodu: `MOJE-114-next` 5522fb3. To plan do akceptacji Karola przed pisaniem ekranów; kodu aplikacji nie zmienia.

Wersja 2 zaczyna od scenariusza Karola (29.11, dyktowane): „znalazł sobie ofertę na naprawę pralki, klienta, przyjeżdża, klika »dodaj klienta«, a adres rozpoznaje się mniej więcej po lokalizacji, ewentualnie dopisuje numer mieszkania. Dodaje zdjęcie, więc system sam automatycznie rozpoznaje, co to za pralka, jaka jest awaria, podsuwa strony z instrukcji, co sprawdzić, co zrobić. Po numerze seryjnym sprawdza (jeśli jest na pierwszym zdjęciu, a jeśli nie, to później). Przeszukuje fora. Później robię historię klienta, oznaczam płatność. Takie jest założenie. Nie wiem, czy dobrze wykorzystujemy lokalne AI. Czy nie za mało? Chyba że w zasadzie lokalne AI prowadzi cały ten back office.”

Wcześniejsze uwagi: 14:24 („gdzie mogę dodać nową sprawę? … gdzie jakieś instrukcje? … gdzie historia klienta?”), 14:32 (język polski, MOJE-570), 14:33 (poziom komponentów, MOJE-569 kom. 13227).

Legenda: **działa** (przechodzi do końca na danych demo), **częściowo** (jest ekran, brakuje kroku albo danych), **brak** (nie ma ekranu ani kodu). Szacunek = czas jednej sesji bez czekania na przegląd.

## 1. Główna ścieżka serwisanta (scenariusz Karola)

Wynik dziś: **10 kroków: działa 4, częściowo 3, brak 3.** Działa środek (zdjęcie, rozpoznanie, instrukcje, naprawa). Brakuje początku i końca, czyli tego, co Karol robi jako właściciel jednoosobowej firmy: własnego zlecenia, dodania klienta z adresem, historii i płatności.

Gdzie działa lokalne AI: Gemini Nano przez Firebase AI Logic działa tylko w Chrome na komputerze (laptop serwisanta). Na telefonie z Androidem Chrome nie ma Nano, więc te same kroki są ręczne albo idą do chmury za zgodą; na iPhonie robi to model Apple (osobny tor iOS).

**M1. Oferta lub zlecenie**
- Serwisant widzi i klika: dziś Today z wizytami ze zleceń sieci (`#/tech/today`). Po zmianie także **New job** na Today: wkleja treść ogłoszenia albo wiadomości klienta, zapisuje termin.
- Lokalne AI: z wklejonej treści wyciąga urządzenie, objaw, termin, imię i telefon do formularza (`ONLY_ON_DEVICE`, schemat odpowiedzi); serwisant poprawia.
- Chmura: nic.
- Tylko na urządzeniu: treść ogłoszenia, dane klienta.
- Stan: **częściowo**: wizyty ze zleceń sieci działają (`src/screens/tech/today/Screen.svelte:94`, `today.svelte.ts:77`); własnego zlecenia nie da się założyć, a funkcja `newCase` nie jest podpięta (`today.svelte.ts:81`).
- Brakuje: ekran New job z wyciąganiem pól lokalnie, wpis na Today. Szacunek 2 h.

**M2. „Dodaj klienta”, adres z lokalizacji, dopisek mieszkania**
- Serwisant widzi i klika: w New job albo w Customers **Add customer** → Use my location → podpowiedziany adres → dopisuje numer mieszkania i telefon → Save.
- Lokalne AI: opcjonalnie odczyt danych z wizytówki albo zdjęcia zlecenia (`ONLY_ON_DEVICE`).
- Chmura: nic. Lokalizacja z przeglądarki (`navigator.geolocation`) daje tylko współrzędne; zamiana na adres wymaga zewnętrznej usługi (np. OpenStreetMap Nominatim), więc współrzędne wychodzą z telefonu do tej usługi. Ekran musi to powiedzieć wprost i działać bez tego (adres wpisany ręcznie).
- Tylko na urządzeniu: kartoteka klienta (IndexedDB `redactbay-customer-files`, `src/screens/tech/customers/directory.ts:67`). Do sieci adres idzie tylko jako jawne pole na ekranie zatwierdzenia (What leaves).
- Stan: **brak**: kartoteka jest tylko do odczytu, z 4 klientami wpisanymi w kodzie (`directory.ts:17`), a we wspólnej piaskownicy jest pusta (`directory.ts:73`); geolokalizacji nie ma w `src/` (brak `geolocation`, `getCurrentPosition`).
- Brakuje: formularz klienta z zapisem, lokalizacja z jawnym komunikatem i trybem ręcznym, przypięcie klienta do sprawy. Szacunek 2,5 h.

**M3. Zdjęcie**
- Serwisant widzi i klika: Capture na środku paska → zdjęcie urządzenia albo tabliczki, notatka głosowa.
- Lokalne AI: notatka głosowa → tekst bez danych osobowych (`ONLY_ON_DEVICE`, `src/ai/note-cleanup/clean.ts:9`).
- Chmura: nic.
- Tylko na urządzeniu: surowe zdjęcie i notatka (szkic sprawy, `ActiveCaseDraft`).
- Stan: **działa** (`src/screens/tech/_shell/TechShell.svelte:33`, `src/screens/tech/capture/Capture.svelte:117`, `VoiceNote.svelte`).
- Brakuje: nic.

**M4. Rozpoznanie urządzenia i awarii**
- Serwisant widzi i klika: Check → karta: urządzenie, numer seryjny, objaw, ważność, wykryte dane osobowe w kadrze → Review what leaves.
- Lokalne AI: Gemini Nano czyta obraz i zwraca kartę według schematu: urządzenie, numer seryjny, objaw, wykonane prace, następny krok, ważność (`src/lib/ai/local.ts:19`, `ONLY_ON_DEVICE` przez strażnika `src/lib/ai/onDevice.ts`); osobno wykrywa dane osobowe; jakość zdjęcia liczona pikselami (`src/lib/ai/photoQuality.ts`).
- Chmura: nic.
- Tylko na urządzeniu: zdjęcie, wykrycia, maski.
- Stan: **działa** (`src/screens/tech/check/review.ts:4`, `PhotoCheck.svelte:256`). Bez Nano: karta ręczna (`PhotoCheck.svelte:258`).
- Brakuje: nic do ścieżki; oś kroków AI z czasem (K3) do pokazania, co działo się lokalnie.

**M5. Instrukcje: strony, co sprawdzić, co zrobić**
- Serwisant widzi i klika: Mask → What leaves → Get decision → Decision: jeden następny krok, kontrole bezpieczeństwa, „Confirm conditions and view steps”, kroki, cytat ze strony instrukcji i warunków gwarancji.
- Lokalne AI: bez zasięgu wybór czynności z zatwierdzonego katalogu, oznaczony „offline” (`PREFER_IN_CLOUD`).
- Chmura: czyta PDF instrukcji i gwarancji z biblioteki pakietu, wybiera identyfikator czynności z katalogu; kod sprawdza czynność, cytat i reguły stopu (`src/ai/decision/decide.ts:138`).
- Tylko na urządzeniu: wszystko poza zatwierdzonym eksportem (zamaskowane zdjęcie i karta).
- Stan: **działa** (`src/screens/tech/decision/Decision.svelte:78`, `:113`, `:118`). Uwaga: instrukcja jest dostępna dopiero po zatwierdzeniu eksportu; ekran Documentation to zaślepka (`src/screens/tech/docs/route.ts:4`), a „Zapytaj instrukcję” (`src/ai/ask-manual/answer.ts`) nie ma ekranu.
- Brakuje: kafel Manual w sprawie i ekran Documentation z „Ask the manual” (MOJE-318). Szacunek 3 h.

**M6. Numer seryjny: od razu ze zdjęcia albo później**
- Serwisant widzi i klika: numer z pierwszego zdjęcia w karcie Check. Gdy nieczytelny: na Today „Serial unreadable” → Retake, albo „Fill card manually”.
- Lokalne AI: odczyt numeru z tabliczki (pole `serialNumber`, `src/lib/ai/local.ts:41`).
- Chmura: porównanie numeru z kartą gwarancyjną i rejestrem urządzeń sieci (`src/ai/decision/decide.ts:175`; w sieci „Match” albo „Card: …”, `src/screens/network/devices/Screen.svelte:95`).
- Tylko na urządzeniu: zdjęcie tabliczki.
- Stan: **częściowo**: „później” oznacza dziś zastąpienie pierwszego zdjęcia (`src/screens/tech/case/visit.ts:42`) albo wpis ręczny; nie da się dodać drugiego zdjęcia samej tabliczki obok zdjęcia awarii.
- Brakuje: „Add nameplate photo” jako drugie zdjęcie, które uzupełnia tylko numer. Szacunek 2 h.

**M7. Wyszukiwanie w sieci i na forach**
- Serwisant widzi i klika: po zmianie w Documentation „Search the web” dla modelu spoza biblioteki; wynik oznaczony „Outside network library”, z sugestiami Google wyświetlanymi według wymagań Google.
- Lokalne AI: nic (Nano nie ma narzędzi ani wyszukiwania).
- Chmura: Grounding with Google Search (`ONLY_IN_CLOUD`, `src/ai/find-docs/find.ts:97`).
- Tylko na urządzeniu: zdjęcie; do wyszukiwarki idzie tylko producent i model.
- Stan: **brak**: `find-docs` nie jest używany przez żaden ekran; projekt jest na darmowym poziomie Gemini API i wyszukiwanie zwraca 429 (MOJE-516, krok Karola, decyzja „teraz 1, później 2”). Fora: prompt celowo przyjmuje tylko dokumenty producenta i pomija fora (`find.ts:29`), bo reguła produktu mówi, że instrukcja pochodzi wyłącznie z dokumentacji producenta.
- Brakuje: (1) MOJE-516 po stronie Karola, ok. 10 min; (2) przycisk i wynik w Documentation, 1,5 h; (3) fora: decyzja Karola. Propozycja: wyniki z forów jako osobna lista „Community threads”, bez cytatu i bez wpływu na kroki naprawy.

**M8. Naprawa**
- Serwisant widzi i klika: Decision → kroki → wynik wizyty (Fixed, Parts needed, …) → Save; przy urządzeniu podłączonym do laptopa: Open Laptop → odczyt, oczyszczenie logu, diagnoza, zapis w limitach, przed i po.
- Lokalne AI: oczyszczenie logu z danych osobowych na laptopie (stanowisko, krok 2).
- Chmura: diagnoza logu (`src/ai/device-diagnosis`, `ONLY_IN_CLOUD`).
- Tylko na urządzeniu: surowy log.
- Stan: **działa** (`Decision.svelte:173`, `src/screens/tech/device/Station.svelte:114`–`:131`).
- Brakuje: nic do ścieżki.

**M9. Historia klienta**
- Serwisant widzi i klika: Close visit → wizyta zapisana → Customers → klient → Visit history; z Case kafel Customer.
- Lokalne AI: streszczenie historii klienta i urządzenia z lokalnych wizyt (`ONLY_ON_DEVICE`, bo zawiera dane klienta).
- Chmura: historia urządzenia u wszystkich partnerów sieci (bez danych klienta, `src/screens/network/devices/deviceRecord.ts:75`).
- Tylko na urządzeniu: kartoteka i wizyty klienta.
- Stan: **częściowo**: ekran historii jest (`src/screens/tech/customers/Screen.svelte:55`), ale nic do niego nie zapisuje: zamknięcie wizyty nie dopisuje wizyty do klienta, dane są tylko z kodu (`directory.ts:22`); w sprawie historia urządzenia ma tylko datę i rodzaj (`src/screens/tech/case/Screen.svelte:28`).
- Brakuje: zapis wizyty do kartoteki przy Close visit, klikalne urządzenia i wizyty, kafel Customer w sprawie, streszczenie lokalne. Szacunek 2,5 h.

**M10. Płatność**
- Serwisant widzi i klika: w Close visit sekcja Payment: kwota (podpowiedziana z wyceny), sposób (gotówka, przelew, karta), Paid / Unpaid; na Today i w kartotece widać nieopłacone wizyty.
- Lokalne AI: z notatki („zapłacił 250 gotówką”) wyciąga kwotę i sposób do potwierdzenia (`ONLY_ON_DEVICE`); wycena: wybór części i robocizny z katalogu (identyfikatory, sumę liczy kod).
- Chmura: nic. Bez obsługi prawdziwych płatności (to tylko oznaczenie).
- Tylko na urządzeniu: kwota, sposób zapłaty, dane klienta.
- Stan: **brak**: w `src/` nie ma płatności (jedyne trafienie to etykieta „Paid quote” wyniku gwarancji, `src/screens/tech/close/visit.ts:9`). Ceny są tylko dla części pomp Halvorn (`public/demo/parts.json:2`, pole `priceEur`).
- Brakuje: sekcja Payment z zapisem w kartotece i licznikiem nieopłaconych, wycena z katalogu. Szacunek 2 h (bez wyceny 1,5 h).

### Pralka zamiast pompy

Dane demo mają trzy rodziny urządzeń: pompę ciepła, ekspres i pompę przemysłową Halvorn (`src/data/memory/seed/records.ts:2`, `public/demo/`). Pralki nie ma. Pralka znaczy nowy pakiet fikcyjnej marki (bez prawdziwych firm i logo, regulamin):
1. pakiet urządzenia: modele, katalog czynności terenowych, reguły stopu (np. odłączenie zasilania i wody), kody błędów, części z cenami;
2. fikcyjna instrukcja serwisowa i warunki gwarancji jako PDF z numerami stron (wzór: `public/demo/warranty-hx.pdf`);
3. 3–4 zdjęcia syntetyczne: tabliczka, kod błędu na wyświetlaczu, przeciek, z fikcyjnym numerem seryjnym;
4. urządzenia, zlecenia i sprawy w seedzie oraz scenariusz filmu;
5. próba Gemini Nano na nowych zdjęciach (rozpoznanie i numer seryjny) w Chrome z modelem.

Szacunek: ok. 5 h danych (tor D, Codex) + 1 h próby z Nano. Ryzyko: rozpoznanie na nowych zdjęciach może wymagać poprawy promptu; zdjęcia syntetyczne nie mogą przypominać prawdziwej marki. Rekomendacja: do terminu ścieżka na pompie ciepła (już działa z modelem), pralka jako drugi pakiet tylko, gdy Karol tak zdecyduje.

## 2. Lokalne AI prowadzi back office

Pomysł Karola: lokalny model obsługuje całe zaplecze jednoosobowej firmy. Dane klientów nigdy nie wychodzą z urządzenia, a chmura dostaje tylko zatwierdzone dane techniczne. To wzmacnia oś konkursu (hybryda: prywatne lokalnie, ciężkie w chmurze).

**Co umie Gemini Nano w Chrome dziś** (przez Firebase AI Logic, `src/lib/ai/onDevice.ts`): tekst i obraz na wejściu, odpowiedź według schematu JSON (`responseConstraint`), krótki kontekst; nowa sesja na każde żądanie; tylko Chrome na komputerze; pierwsze pobranie modelu po geście użytkownika. Nie umie: wywołań narzędzi, wyszukiwania, czytania PDF, długich dokumentów, audio przez Firebase web.

| Zadanie zaplecza | Nano dziś | Chmura | Stan w kodzie |
|---|---|---|---|
| Szkic karty sprawy ze zdjęcia | tak (obraz + schemat) | nie | działa (`src/lib/ai/local.ts:19`) |
| Notatka głosowa → tekst bez danych osobowych | tak (tekst) | nie | działa (`src/ai/note-cleanup/clean.ts:9`) |
| Dodanie klienta z wklejonej wiadomości albo wizytówki | tak (tekst, obraz + schemat) | nie | brak |
| Wycena z katalogu części i robocizny | tak, wybór identyfikatorów; sumę liczy kod | nie | brak (ceny tylko dla Halvorn) |
| Przypomnienia i kolejne wizyty z notatki („wrócić z częścią w czwartek”) | tak (tekst + schemat daty) | nie | brak |
| Oznaczenie płatności z notatki | tak (tekst + schemat) | nie | brak |
| Historia klienta i jej streszczenie | tak (krótki tekst) | nie (dane klienta) | częściowo (ekran bez zapisu) |
| Streszczenie dnia | tak (krótki tekst) | zapas | częściowo: „Day brief” składany z danych decyzji, bez modelu (`src/screens/tech/today/presentation.ts:73`) |
| Szkic odpowiedzi do sieci | tak | zapas | działa po stronie sieci (`src/ai/reply-draft`, `PREFER_ON_DEVICE`) |
| Instrukcja z PDF, decyzja z katalogu, gwarancja | nie | tak | działa (`src/ai/decision`) |
| Wyszukiwanie dokumentacji w sieci | nie | tak (Google Search) | brak (MOJE-516) |
| Adres z lokalizacji | nie (to nie zadanie modelu) | usługa map | brak |

**Zgodność z regulaminem #BuildHybridAI** (skill `redactbay` §3): Firebase AI Logic wywoływane w kodzie, tryb `ONLY_ON_DEVICE` z plakietką z `inferenceSource`; dane demo fikcyjne; jury otwiera demo bez konta. Uwaga: jury na telefonie z Androidem nie zobaczy Nano, więc zaplecze lokalne pokazujemy na laptopie (Chrome z modelem) i w filmie; na telefonie bez modelu formularze są ręczne, a plakietka mówi „manual”, nigdy udawane „on device”.

**(a) Wykonalne do pon 30.11 20:00** (każde z prawdziwym modelem i plakietką źródła, równolegle w osobnych sesjach):

| Nr | Zadanie | Szacunek |
|---|---|---|
| a1 | Add customer z zapisem w kartotece, przypięcie do sprawy, lokalizacja z jawnym komunikatem i trybem ręcznym (M2) | 2,5 h |
| a2 | New job z wyciąganiem pól lokalnie z wklejonej treści (M1) | 2 h |
| a3 | Zapis wizyty do historii klienta przy Close visit, klikalne urządzenia i wizyty, streszczenie lokalne (M9) | 2,5 h |
| a4 | Payment w Close visit z wyciąganiem z notatki i listą nieopłaconych (M10) | 1,5 h |
| a5 | Przypomnienie i kolejna wizyta z notatki na Today | 2 h |
| a6 | Documentation z „Ask the manual” i kaflem Manual (M5, MOJE-318) | 3 h |
| a7 | Wyszukiwanie w Documentation po włączeniu płatnego poziomu przez Karola (M7, MOJE-516) | 1,5 h + 10 min Karola |

Razem ok. 15 h pracy sesji; przy 4–5 sesjach równolegle ok. 4 h zegarowo, plus przegląd i scalanie.

**(b) Tylko wizja do filmu i opisu**: wycena z pełnym cennikiem robocizny i faktura; automatyczne planowanie trasy dnia; wyniki z forów; pralka jako drugi pakiet (chyba że Karol zdecyduje inaczej); pełne zaplecze na telefonie z Androidem (czeka na Nano na Androidzie); prawdziwe płatności.

## 3. Sieć serwisowa (krótko)

| Cel | Ścieżka | Stan |
|---|---|---|
| Otworzyć sprawę | Cases & claims → wiersz → Open case | **działa** (`src/screens/network/queue/Screen.svelte:206`) |
| Dodać nową sprawę (zlecenie) | Cases & claims → New work order → formularz → technik (najlepszy oznaczony) → co się zmieni → wizyta na Today serwisanta | **brak** (`src/screens/network/dispatch/route.ts:4`; „New work order” w Devices prowadzi do zaślepki, `devices/Screen.svelte:86`; MOJE-307) |
| Instrukcja ze sprawy | Case → kafel Manual → Library z pakietem urządzenia | **częściowo** (dziś przez Devices, bez filtra, `devices/Screen.svelte:140`) |
| Historia urządzenia ze sprawy | Case → Device history → urządzenie sprawy | **działa** (link „History →” zachowuje `?case=`, `case/Screen.svelte:82`, `devices/Screen.svelte:22`) |
| Historia klienta ze sprawy | Case → Customer & site: jawne pola, wcześniejsze zlecenia pod adresem, zdanie „pełna kartoteka jest u serwisanta” | **brak** (`case/Screen.svelte:53`) |
| Do serwisanta | Case → nazwa serwisanta → Partners | **częściowo** (nazwa bez strony, `case/Screen.svelte:104`; MOJE-320) |
| Odpowiedzieć serwisantowi | Case → Suggest reply → Send reply | **działa** (`case/Screen.svelte:123`) |
| Decyzja gwarancyjna | Cases & claims → Adjudicate → Claim | **działa** (`claim/Screen.svelte:104`) |
| Przydzielić wizytę | Visits and technicians → Assign | **brak** (MOJE-307) |
| Wysłać część | Case → część → Parts → Ship to case | **brak** (MOJE-308) |
| Zmienić uprawnienia | Admin → członek → role → przed i po → Save | **brak** (MOJE-312) |
| Wyniki sieci | Results | **brak** (MOJE-310) |
| Zatwierdzić dokument i czynność | Library → Verify / Approve | **działa** (`library/Screen.svelte:54`) |

Kto zakłada sprawę: serwisant na miejscu (Capture → What leaves; sprawa trafia od razu do kolejki, `queue/Screen.svelte:106`) albo koordynator zleceniem (po MOJE-307, pole `createdBy`, `src/domain/records.ts:126`). Wiersz i nagłówek sprawy mają mówić „Opened by {technician} · {partner}” albo „Work order by {coordinator}”.

Menu sieci po zmianie: Cases & claims · Visits and technicians · Devices · Partners · Library · Parts · Results · Admin. Pozycja działa na danych demo albo znika razem z trasą i linkami; zaślepka „Not in this demo” (`src/app/Placeholder.svelte:9`) i filtr `menuRoutes` (`src/app/router.ts:38`) znikają. Menu serwisanta bez zmian (Today, Customers, Capture, Messages, Profile); Profile dostaje Language i Switch to network (właściciel demo).

## 4. Juror (krótko)

| Cel | Ścieżka | Stan |
|---|---|---|
| Otworzyć demo bez konta | Start → Open side-by-side demo | **działa** (`src/screens/start/Start.svelte:121`) |
| Obie strony jednej sprawy | Start → Pair second device → Join | **działa** (`Start.svelte:123`) |
| Który model odpowiedział, ile danych wysłano | plakietka źródła → Model & data | **częściowo** (plakietki i bajty w sprawie sieci, `case/Screen.svelte:89`; MOJE-314) |
| Jak to działa | Start → How it works | **brak** (`src/screens/how/route.ts:4`, bez linku) |
| Język PL/EN | Start, Profile, górny pasek sieci, nagłówek stanowiska; domyślnie EN | **brak** (MOJE-570) |

## 5. Komponenty (poziom ze wzorca Karola z 14:33)

Wzorzec jakości i układu, nie treści ani marki; tokeny i zasady `isiko-design` zostają.

| Nr | Komponent | W `src/ui` dziś | Stan |
|---|---|---|---|
| K1 | Karta główna sprawy z dwiema akcjami | `src/ui/CaseCard.svelte:11` (ciemna, kroki, jedno „Next”) | częściowo |
| K2 | Kafle skrótów z ikoną | brak | brak |
| K3 | Oś kroków agentów z godzinami | `src/ui/Timeline.svelte:3` (godzina, bez stanu), `src/ui/Stepper.svelte:20` (stan, bez godziny) | częściowo |
| K4 | Kafle liczb z ikoną | brak | brak |
| K5 | Wykres przewidywane a rzeczywiste | brak | brak |
| K6 | Pasek pewności z procentem (tylko z rzeczywistej liczby) | brak | brak |
| K7 | Lista wariantów z „najlepszym” i etykietami | brak | brak |
| K8 | Ekran „co się zmieni” (przed i po) | lokalnie w `src/screens/tech/approve/Screen.svelte`, `src/screens/tech/device/Station.svelte:302` | częściowo |
| K9 | Jeden główny przycisk na dole | `src/ui/Button.svelte:27`; przyklejenie tylko w `src/screens/tech/mask/CaseMasks.svelte:173` | częściowo |
| K10 | Pływający pasek nawigacji | `src/ui/BottomBar.svelte:32` (pełna szerokość z linią) | częściowo |

Komponenty na głównej ścieżce:

| Krok i ekran | Komponenty |
|---|---|
| M1 Today, New job | K1, K2 (New job, Add customer), Field, K9, K10 |
| M2 Add customer | Field, K8 (co zapiszę i co wyjdzie z telefonu), K9 |
| M3 Capture | Photo, K9, K10 |
| M4 Check | Photo, CheckItem, K3 (kroki AI lokalnie z czasem), K6 (ponowna kontrola 10/12), K9 |
| M5 Decision, Documentation | VerdictCard, CitationCard, K2 (Manual, Customer, Ask network), K9 |
| M6 Nameplate photo | Photo, K8 (numer przed i po), K9 |
| M7 Search the web | ListRow, Badge („Outside network library”), K7 (wyniki z najlepszym źródłem) |
| M8 Decision, stanowisko | Stepper, K3, K8, K9 |
| M9 Customers, Case | ListRow, K4 (wizyty, urządzenia, nieopłacone), K3 (historia z datami) |
| M10 Close visit, Payment | K1, SegmentedControl, K4 (kwota), K8, K9 |
| Sieć: Cases & claims, Case | SavedViews, Table, K2 (cztery drogi), K3, K4 |
| Sieć: Results | K4, K5 |

## 6. Lista zmian w kolejności

| Nr | Zmiana | Zgłoszenie | Szacunek |
|---|---|---|---|
| 1 | Komponenty K2, K4, K6, K9, K10, K3 ze stanem, K1 z dwiema akcjami, K8 | nowe pod MOJE-569 | 4 h |
| 2 | Główna ścieżka a1–a7 (sekcja 2) | MOJE-569, MOJE-318, MOJE-516, MOJE-302 | 15 h |
| 3 | Numer seryjny drugim zdjęciem (M6) | MOJE-569 | 2 h |
| 4 | Sprawa sieci: cztery kafle, „Opened by”, menu Devices bez `?case=` | MOJE-569 | 2 h |
| 5 | New work order i przydział wizyt | MOJE-307 | 3 h |
| 6 | Partners, Parts, Admin, Results albo usunięcie tras | MOJE-320, 308, 312, 310 | 2–3 h każdy |
| 7 | How it works i Model & data | MOJE-314 | 2 h |
| 8 | Przełącznik PL/EN, pełny tekst polski na ekranach z mapy | MOJE-570 | 6 h |
| 9 | Usunięcie `Placeholder.svelte` i filtra `menuRoutes` | MOJE-569 (integrator) | 0,5 h |
| 10 | Pralka jako drugi pakiet (decyzja Karola) | nowe | 6 h |

Kryteria odbioru: `tests/unit/ui/ACCEPTANCE-569.md`.

## 7. Ograniczenia

- Mapa powstała z czytania kodu 5522fb3, bez uruchamiania aplikacji i przeglądarki. „Działa” wynika z kodu i danych seedu, nie z przeklikania.
- Ekrany nowe (New job, Add customer, Payment, Documentation i ekrany sieci za zaślepkami) nie mają prototypu MOJE-230; mapa opisuje treść, nie wygląd.
- Zakres i kolejność ustala koordynator koordynatorów (MOJE-534) po akceptacji Karola.
