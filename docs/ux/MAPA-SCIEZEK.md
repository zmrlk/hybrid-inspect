# RedactBay: mapa ścieżek całej aplikacji

Zgłoszenie: [MOJE-569](https://zmrlk.atlassian.net/browse/MOJE-569). Stan kodu: `MOJE-114-next` 5522fb3. Mapa nie zmienia kodu; to plan, który Karol akceptuje przed pisaniem ekranów.

Skąd: Karol 29.11 ok. 14:24, w widoku sieci po otwarciu sprawy: „a gdzie mogę dodać nową sprawę? … A gdzie jakieś instrukcje? … Gdzie tutaj mam jakąś historię klienta?”. Decyzje: MOJE-114 kom. 13212 i 13214 (każda pozycja menu działa na danych demo albo znika, bez ukrytych zaślepek; z każdej sprawy w sieci droga do instrukcji, historii klienta i urządzenia oraz do serwisanta; widać, kto zakłada sprawę). Dopiski Karola 14:32 (język polski, MOJE-570) i 14:33 (poziom komponentów, MOJE-569 kom. 13227).

Źródła: kod `src/screens/**`, `src/ui/**`, `src/app/router.ts`; dane demo `contracts/examples/*.json` i `src/data/memory/seed/**`; koncepcja `KONCEPCJA.md` §5, §6, §7a; prototyp MOJE-230 (`design/gemini`, 07964bc: 21 ekranów, w sieci tylko kolejka, sprawa, zgłoszenie, urządzenie, biblioteka).

Legenda stanu: **działa** (ścieżka przechodzi do końca na danych demo), **częściowo** (ekran jest, ale brakuje kroku, danych albo widocznego wejścia), **brak** (nie ma ekranu albo jest zaślepka „Not in this demo”).

## 1. Najważniejsze ustalenia

1. **Nowa sprawa w sieci nie istnieje.** Sprawę zakłada dziś tylko serwisant (środkowy przycisk Capture). W sieci odpowiednikiem jest **zlecenie serwisowe** (work order), które zakłada koordynator: ekran „Visits and technicians” to zaślepka (`src/screens/network/dispatch/route.ts:4`), a przycisk „New work order” w Devices prowadzi właśnie do tej zaślepki (`src/screens/network/devices/Screen.svelte:86`). To jedyna ukryta zaślepka osiągalna kliknięciem.
2. **Instrukcje.** Serwisant widzi cytaty z instrukcji dopiero po decyzji (`src/screens/tech/decision/Decision.svelte:78`); ekran Documentation to zaślepka ukryta w menu (`src/screens/tech/docs/route.ts:4`, filtr `src/app/router.ts:38`); „Zapytaj instrukcję” jest w kodzie (`src/ai/ask-manual/answer.ts`), ale żaden ekran go nie używa (MOJE-318). Sieć ma Library, ale bez filtra na urządzenie sprawy i bez wejścia ze sprawy.
3. **Historia klienta w sieci jest z założenia ograniczona.** Kartoteka klienta należy do serwisanta i leży tylko na jego telefonie (`KONCEPCJA.md` §6, `src/screens/tech/customers/directory.ts:57`). Sieć zna klienta wyłącznie z jawnych pól sprawy (adres, kontakt, `src/screens/network/case/Screen.svelte:53`) i ze zleceń z polem `site` (`src/domain/records.ts:125`). „Historia klienta” w sieci to więc: wcześniejsze zlecenia i sprawy pod tym samym adresem plus historia urządzenia u wszystkich partnerów, z jasnym zdaniem, że pełna kartoteka jest u serwisanta. Dziś w sprawie sieci nie ma żadnego z tych elementów.
4. **Historia urządzenia ze sprawy sieci działa**, choć opis MOJE-569 mówił inaczej: link „History →” (`src/screens/network/case/Screen.svelte:82`) zachowuje `?case=` w adresie, a Devices otwiera urządzenie tej sprawy (`src/screens/network/devices/Screen.svelte:22`, `deviceRecord.ts:63`) z historią wizyt i linkami do spraw (`Screen.svelte:121`). Problem: niejasna etykieta i to, że pozycja menu Devices też zachowuje `?case=`, więc zamiast wyszukiwarki otwiera ostatnie urządzenie.
5. **Kartoteka klientów serwisanta ma dane tylko w demo lokalnym.** We wspólnej piaskownicy (przycisk „Open side-by-side demo”) lista jest pusta (`src/screens/tech/customers/directory.ts:65` i `:73`). W demo lokalnym jest 4 klientów i 1 wizyta.
6. **Pięć pozycji menu sieci to ukryte zaślepki** (Admin, Visits and technicians, Results, Partners, Parts), plus Documentation u serwisanta i How it works u jurora. Dane do nich są w seedzie: 5 techników w 4 firmach, 12 wizyt, zapasy części, wysyłka, 4 dokumenty biblioteki, role i członkostwa, dziennik zdarzeń (`src/data/memory/seed/records.ts:23`).
7. **Języka polskiego nie ma.** Interfejs jest tylko po angielsku; przełącznik PL/EN to MOJE-570.

Liczby: **32 cele**, ścieżki **działa 15 / częściowo 8 / brak 9**.

## 2. Role

| Rola | Urządzenie | Rola w kodzie | Ekran startowy |
|---|---|---|---|
| Serwisant (telefon) | telefon, 390 px | `technician`, `tech_owner` (`src/domain/permissions.ts:11`) | Today (`#/tech/today`) |
| Serwisant przy urządzeniu (laptop) | laptop, 1440 px, USB / plik logu | te same role, ekran stanowiska | Read & Identify (`#/tech/device`) |
| Koordynator | desktop 1440 | `net_coordinator` (`permissions.ts:21`) | Cases & claims |
| Wsparcie techniczne | desktop 1440 | `net_support` (`permissions.ts:25`) | Cases & claims |
| Opiekun gwarancji | desktop 1440 | `net_warranty` (`permissions.ts:26`) | Cases & claims |
| Magazyn | desktop 1440 | `net_warehouse` (`permissions.ts:30`) | Cases & claims |
| Administrator | desktop 1440 | `net_admin` (`permissions.ts:13`) | Cases & claims |
| Inżynier wiedzy | desktop 1440 | `net_knowledge` (`permissions.ts:31`) | Library (nie ma `case.read_network`) |
| Juror | dowolne, 390 i 1440 | brak konta, piaskownica demo | Start (`#/`) |

## 3. Cele i ścieżki

Zapis ścieżki: ekran → ekran. Nazwy ekranów i przycisków jak w interfejsie (EN); w nawiasie adres.

### 3.1 Serwisant (telefon)

**T1. Zobaczyć plan dnia i otworzyć wizytę**
- Ścieżka: Start (`#/`) → Technician · Phone 390 → Today (`#/tech/today`) → wiersz wizyty → Case (`#/tech/case`) → przycisk kroku (np. Open Capture)
- Widzi: godzina, model, numer seryjny, objaw, status wizyty; w Case kroki Arrive → Capture → Check → Leaves → Decision → Close i listę kontrolną.
- Stan: **działa** (`src/screens/tech/today/Screen.svelte:94`, `today.svelte.ts:77`, `src/screens/tech/case/visit.ts:41`).
- Komponenty: Today: SearchHeader, CaseCard (K1), VisitRow, Card, BottomBar (K10). Case: CaseCard (K1), CheckItem, Button (K9), ListRow.

**T2. Założyć nową sprawę (bez zlecenia, na miejscu)**
- Ścieżka: dowolny ekran serwisanta → Capture na środku paska (`#/tech/capture`) → zdjęcie i notatka → Check → Mask → What leaves (Approve) → Decision
- Inne wejście: Customers → New case (`src/screens/tech/customers/Screen.svelte:77`).
- Widzi: aparat, notatka głosowa, stan zapisu szkicu na urządzeniu.
- Stan: **działa** (`src/screens/tech/_shell/TechShell.svelte:33`). Uwaga: Today nie ma osobnego „New case”; funkcja `newCase` istnieje, ale nic jej nie wywołuje (`src/screens/tech/today/today.svelte.ts:81`). Sprawa założona tak nie jest przypięta do klienta z kartoteki.
- Komponenty: Capture: Photo, Button (K9), BottomBar (K10).

**T3. Przeprowadzić sprawę do decyzji z cytatem**
- Ścieżka: Capture → Check (`#/tech/check`) → Review what leaves → Mask (`#/tech/mask`) → Continue to approval → What leaves (`#/tech/approve`) → Get decision → Decision (`#/tech/decision`)
- Widzi: wynik kontroli lokalnej (jakość, dane osobowe, tabliczka), maski, dokładnie to, co wyjdzie z telefonu, potem jeden następny krok, cytat z instrukcji i warunków gwarancji, plakietkę źródła AI.
- Stan: **działa** (`src/screens/tech/check/PhotoCheck.svelte:256`, `src/screens/tech/mask/CaseMasks.svelte:159`, `src/screens/tech/approve/Screen.svelte:312`, `src/screens/tech/decision/Decision.svelte:78`).
- Komponenty: Check: Photo, CheckItem, Banner, Button (K9); brak osi kroków AI (K3) i paska pewności dla ponownej kontroli (K6). Approve: ekran „co wyjdzie” (K8, lokalnie w ekranie), MaskOverlay, Button (K9). Decision: VerdictCard, CitationCard, Stepper, SegmentedControl, Button (K9); warianty wyniku jako lista z najlepszym (K7) do rozważenia.

**T4. Znaleźć instrukcję tego urządzenia**
- Ścieżka dziś: Case → (brak wejścia) … dopiero Decision → cytaty
- Ścieżka po zmianie: Case → kafel Manual (K2) → Documentation (`#/tech/docs?case=`) → dokument z biblioteki dla pakietu urządzenia → Ask the manual → odpowiedź z dokumentem, stroną i cytatem albo „Not in the documentation”. To samo wejście z Decision.
- Widzi: instrukcja serwisowa, warunki gwarancji, biuletyny, kody błędów dla modelu z tabliczki; spoza biblioteki oznaczone „outside network library”.
- Stan: **częściowo**: cytaty tylko po decyzji (`Decision.svelte:78`); Documentation to zaślepka ukryta w menu (`src/screens/tech/docs/route.ts:4`, `src/app/router.ts:38`); `src/ai/ask-manual/answer.ts` bez ekranu.
- Zgłoszenie: MOJE-318.
- Komponenty: Documentation: ListRow, CitationCard, Field, Badge, Button (K9); kafle skrótów (K2) w Case.

**T5. Zobaczyć historię klienta**
- Ścieżka dziś: Today → Search (SearchHeader) → Customers (`#/tech/customers`) → klient → Visit history
- Ścieżka po zmianie: także Case → kafel Customer (K2) → karta klienta tej wizyty → wiersz urządzenia → historia urządzenia (T6).
- Widzi: nazwa, adres, telefon, e-mail (tylko na telefonie), urządzenia z gwarancją, lista wizyt.
- Stan: **częściowo**: dane tylko w demo lokalnym (`src/screens/tech/customers/directory.ts:65`, `:73`), 1 wizyta w 4 klientach (`directory.ts:22`); wiersze urządzeń i wizyt nie są klikalne (`src/screens/tech/customers/Screen.svelte:45`, `:58`); z Case nie ma drogi do klienta.
- Zgłoszenia: MOJE-302 (Weryfikacja), zmiana 4 w §8.
- Komponenty: Customers: Field (search), ListRow, Card, Badge, EmptyState, Button (K9); kafle liczb (K4) dla „urządzenia / wizyty / gwarancja do”.

**T6. Zobaczyć historię urządzenia**
- Ścieżka: Today → wizyta → Case → sekcja Service history
- Widzi: daty i rodzaj zdarzenia (uruchomienie, przegląd, naprawa).
- Stan: **częściowo**: tylko data i rodzaj, bez wyniku, serwisanta i linku do sprawy (`src/screens/tech/case/Screen.svelte:28`, `:137`); streszczenie historii to MOJE-370 (w toku).
- Komponenty: ListRow, Card; po zmianie oś zdarzeń z godzinami (K3).

**T7. Zapytać sieć i dostać odpowiedź**
- Ścieżka: Decision → Ask network (albo Send STOP claim) → Messages (`#/tech/messages`) → wątek przypięty do sprawy
- Widzi: rozmowa z siecią, licznik nieprzeczytanych na pasku.
- Stan: **działa** (`Decision.svelte:181`, `src/screens/tech/messages/Screen.svelte:36`, `TechShell.svelte:17`).
- Komponenty: ActiveCaseBar, ListRow, Field, BottomBar (K10).

**T8. Zamknąć wizytę i wysłać zgłoszenie gwarancyjne**
- Ścieżka: Decision → Save outcome → Close visit (`#/tech/close`) → Prepare a claim draft → Send warranty claim → View visits → Today
- Widzi: wynik, zużyte części, listę dowodów i braków przed wysłaniem.
- Stan: **działa** (`src/screens/tech/close/VisitForm.svelte:82`, `:110`, `src/screens/tech/close/Screen.svelte:21`).
- Komponenty: CaseCard (K1), CheckItem, SegmentedControl, Card, Button (K9); ekran potwierdzenia „co się zmieni” (K8) przed wysłaniem zgłoszenia.

**T9. Sprawdzić uprawnienia i części w samochodzie**
- Ścieżka: Today → awatar (SearchHeader) → Profile (`#/tech/profile`)
- Widzi: certyfikaty z ważnością, części w samochodzie, stan Gemini Nano, szkice offline.
- Stan: **działa** (`src/screens/tech/profile/Screen.svelte:115`).
- Komponenty: Avatar, Card, ListRow, Badge, SegmentedControl; kafle liczb (K4) dla stanu samochodu.

**T10. Sparować laptop ze sprawą**
- Ścieżka: Profile → Pair laptop → kod → na laptopie Start → Join
- Stan: **działa** (`src/screens/tech/profile/Screen.svelte:161`, `src/screens/start/Start.svelte:130`).
- Komponenty: Button (K9), Text (kod mono).

### 3.2 Serwisant przy urządzeniu (laptop)

**L1. Odczytać urządzenie, oczyścić log, dostać diagnozę, wykonać zapis i potwierdzić naprawę**
- Ścieżka: Decision (fix on site) → Open Laptop → Read & Identify (`#/tech/device`) → Sanitize log → Log Sanitization → Approve telemetry → Cloud Diagnosis → Open simulator → Simulator Write → Write reset → Before / After → Attach & close → Close visit
- Widzi: surowy log tylko lokalnie, oczyszczony log, diagnozę z cytatem, limity zapisu, porównanie przed i po.
- Stan: **działa** (`src/screens/tech/device/Station.svelte:114`–`:131`, `:168`, wejście `Decision.svelte:135`).
- Komponenty: Stepper (5 kroków), CitationCard, Badge, Button; przed i po (K8, lokalnie w `Station.svelte:302`); oś kroków agenta z godzinami (K3) dla dziennika odczytów i zapisów.

**L2. Mieć instrukcję przy urządzeniu**
- Ścieżka dziś: Cloud Diagnosis → cytat instrukcji i warunków gwarancji
- Ścieżka po zmianie: z każdego kroku stanowiska kafel Manual → Documentation tej sprawy (T4).
- Stan: **częściowo**: cytat tylko w kroku diagnozy (`Station.svelte:238`).
- Komponenty: CitationCard, kafel skrótu (K2).

### 3.3 Sieć serwisowa

**N1. Zobaczyć kolejkę i otworzyć sprawę** (koordynator, wsparcie, gwarancje, magazyn, administrator)
- Ścieżka: Start → Service Network · 1440 → Cases & claims (`#/network/queue`) → zapisany widok (Needs decision, STOP, Missing evidence, Fixed, All) → wiersz → podgląd → Open case → Case (`#/network/case`)
- Widzi: numer sprawy, urządzenie i powód, stan, partner, priorytet z modelu lokalnego, oś zdarzeń.
- Stan: **działa** (`src/screens/network/queue/Screen.svelte:131`, `:206`, `presentation.ts:7`).
- Komponenty: SavedViews, Table, Badge, Timeline (K3 częściowo), VerdictCard, SideNav; kafle liczb (K4) nad kolejką.

**N2. Dodać nową sprawę (zlecenie serwisowe)** (koordynator, administrator)
- Ścieżka po zmianie: Cases & claims → New work order (tylko z `workorder.create`) → formularz: urządzenie po numerze seryjnym, objaw, jawne pola miejsca (adres, kontakt), priorytet → lista techników z najlepszym (autoryzacja producenta, ważne uprawnienia, część w samochodzie) (K7) → co się zmieni (K8) → Create → wiersz w Cases & claims „Awaiting visit” i wizyta na Today serwisanta
- Inne role (wsparcie, gwarancje, magazyn): w nagłówku kolejki zdanie „Cases are opened by technicians on site (Capture) or by a coordinator (New work order)”.
- Stan: **brak**: zaślepka `src/screens/network/dispatch/route.ts:4`; jedyne wejście „New work order” w Devices prowadzi do zaślepki (`src/screens/network/devices/Screen.svelte:86`); kolejka nie ma przycisku.
- Zgłoszenie: MOJE-307.
- Komponenty: Field, ListRow, Badge, lista wariantów (K7), ekran „co się zmieni” (K8), Button (K9).

**N3. Znaleźć instrukcję urządzenia z otwartej sprawy** (wsparcie, gwarancje, administrator)
- Ścieżka dziś: Case → History → Devices → Open Library → Library (wszystkie dokumenty sieci)
- Ścieżka po zmianie: Case → kafel Manual (K2) → Library przefiltrowana do pakietu urządzenia (`#/network/library?pack=`) → dokument z cytatem użytym w decyzji
- Widzi: dokumenty pakietu (zweryfikowane i do weryfikacji), cytat i stronę z decyzji.
- Stan: **częściowo**: Library działa (`src/screens/network/library/Screen.svelte:71`), ale ze sprawy prowadzą do niej dwa kliknięcia i bez filtra (`src/screens/network/devices/Screen.svelte:140`).
- Komponenty: kafle skrótów (K2), ListRow, Badge, CitationCard.

**N4. Zobaczyć historię urządzenia z otwartej sprawy** (wszystkie role z `case.read_network`)
- Ścieżka: Case → History → Devices z urządzeniem tej sprawy → Service history → link do każdej sprawy
- Widzi: model, numer seryjny i zgodność z kartą gwarancyjną, gwarancja, wizyty u wszystkich partnerów, pakiet, stan magazynu.
- Stan: **działa** (`src/screens/network/case/Screen.svelte:82`, `src/screens/network/devices/Screen.svelte:22`, `:103`, `:121`). Do poprawy: etykieta „History →” na „Device history”; pozycja menu Devices nie powinna dziedziczyć `?case=`.
- Komponenty: Card, Avatar, ListRow, Badge, Button; oś zdarzeń z godzinami (K3), kafle liczb (K4).

**N5. Zobaczyć historię klienta z otwartej sprawy** (wszystkie role z `case.read_network`)
- Ścieżka po zmianie: Case → kafel Customer & site (K2) → sekcja w sprawie: jawne pola miejsca, wcześniejsze zlecenia i sprawy pod tym adresem (ze zleceń z `site`), urządzenia pod tym adresem, zdanie „Full customer file stays on the technician's phone”
- Stan: **brak**: w sprawie są tylko pola Site, Contact, Access (`src/screens/network/case/Screen.svelte:53`); brak listy wcześniejszych zleceń.
- Zgłoszenie: MOJE-569 (kawałek „sprawa sieci: cztery drogi”).
- Komponenty: kafle skrótów (K2), ListRow, Badge, kafle liczb (K4: liczba wizyt, urządzeń).

**N6. Przejść do serwisanta sprawy** (wszystkie role z `case.read_network`)
- Ścieżka po zmianie: Case → nazwa serwisanta w nagłówku → Partners (`#/network/partners?technician=`) → karta serwisanta: firma, autoryzacje producentów, uprawnienia z ważnością, wizyty i sprawy
- Stan: **częściowo**: nazwa serwisanta w wątku (`src/screens/network/case/Screen.svelte:104`) i partner w kolejce (`src/screens/network/queue/Screen.svelte:149`), ale bez strony serwisanta; Partners to zaślepka (`src/screens/network/partners/route.ts:4`).
- Zgłoszenie: MOJE-320.
- Komponenty: Avatar, Card, ListRow, Badge, kafle liczb (K4).

**N7. Odpowiedzieć serwisantowi** (wsparcie, koordynator, gwarancje, administrator)
- Ścieżka: Case → Thread → Suggest reply albo pisanie → Send reply
- Widzi: rozmowa, szkic z modelu z plakietką źródła, dostępność części.
- Stan: **działa** (`src/screens/network/case/Screen.svelte:123`).
- Komponenty: Card, Field, Badge, Button (K9).

**N8. Podjąć decyzję gwarancyjną** (gwarancje, administrator)
- Ścieżka: Cases & claims → zgłoszenie → Adjudicate → Claim (`#/network/claim`) → dowody → Request (brak) albo decyzja → Back to queue
- Widzi: dowody 4 z 5, klauzula i strona warunków, sugestia modelu.
- Stan: **działa** (`src/screens/network/queue/Screen.svelte:163`, `src/screens/network/claim/Screen.svelte:104`, `:150`).
- Komponenty: VerdictCard, ListRow, Badge, Button; pasek kompletności dowodów (K6), ekran „co się zmieni” przed decyzją (K8).

**N9. Przydzielić wizytę** (koordynator, administrator)
- Ścieżka po zmianie: menu Visits and technicians (`#/network/dispatch`) → lista zleceń bez wizyty → technicy z najlepszym (K7) → Assign → status wizyty na żywo
- Stan: **brak** (`src/screens/network/dispatch/route.ts:4`).
- Zgłoszenie: MOJE-307.
- Komponenty: Table, lista wariantów (K7), Badge, ekran „co się zmieni” (K8).

**N10. Wysłać część do sprawy** (magazyn, administrator)
- Ścieżka po zmianie: Case → część z listy dostępności → Parts (`#/network/parts?case=`) → magazyn i samochody → Ship to case → status wysyłki w sprawie i w Messages serwisanta
- Stan: **brak**: Parts to zaślepka (`src/screens/network/parts/route.ts:4`); dostępność widać w sprawie (`src/screens/network/case/Screen.svelte:115`) i w urządzeniu (`src/screens/network/devices/Screen.svelte:144`).
- Zgłoszenie: MOJE-308.
- Komponenty: Table, ListRow, kafle liczb (K4), lista wariantów źródła (K7: samochód, magazyn), Button (K9).

**N11. Zmienić uprawnienia** (administrator)
- Ścieżka po zmianie: menu Admin (`#/network/admin`) → Members → osoba → role → co się zmieni (K8: uprawnienia przed i po) → Save → wpis w dzienniku zdarzeń
- Stan: **brak**: zaślepka `src/screens/network/admin/route.ts:4`; dziś tylko przełącznik ról w demo (`src/app/RoleSwitcher.svelte:7`).
- Zgłoszenie: MOJE-312.
- Komponenty: Table, SegmentedControl, ekran „co się zmieni” (K8), Timeline (dziennik, K3).

**N12. Zobaczyć wyniki sieci** (koordynator, administrator)
- Ścieżka po zmianie: menu Results (`#/network/metrics`) → naprawy przy pierwszej wizycie, zgłoszenia kompletne za pierwszym razem, czas decyzji, bajty, które zostały na urządzeniach
- Stan: **brak** (`src/screens/network/metrics/route.ts:4`); liczba napraw przy pierwszej wizycie jest liczona w seedzie (`src/data/memory/seed/visits.ts:85`).
- Zgłoszenie: MOJE-310.
- Komponenty: kafle liczb (K4), wykres przewidywane a rzeczywiste (K5: decyzja na miejscu a wynik wizyty).

**N13. Zatwierdzić dokument i czynność terenową** (inżynier wiedzy, administrator)
- Ścieżka: menu Library → dokument „Review” albo czynność „Draft” → Verify / Approve albo Withdraw
- Stan: **działa** (`src/screens/network/library/Screen.svelte:54`).
- Komponenty: ListRow, Badge, Banner, Button.

**N14. Sprawdzić partnerów i ważność kwalifikacji** (koordynator, administrator)
- Ścieżka po zmianie: menu Partners → firma → technicy → autoryzacje i uprawnienia z datą ważności
- Stan: **brak** (`src/screens/network/partners/route.ts:4`).
- Zgłoszenie: MOJE-320.
- Komponenty: Table, Badge, kafle liczb (K4).

### 3.4 Juror

**J1. Otworzyć demo bez konta**
- Ścieżka: Start (`#/`) → Open side-by-side demo → Cases & claims, albo Technician · Phone 390 / Service Network · 1440
- Stan: **działa** (`src/screens/start/Start.svelte:121`, `:125`).
- Komponenty: Highlight, Button, Badge (stan modelu lokalnego), ListRow (sprawy demo).

**J2. Zobaczyć obie strony tej samej sprawy**
- Ścieżka: Start → Pair second device → kod → drugie urządzenie Join → Today; albo przyciski Phone 390 / Network 1440 na stanowisku (`src/screens/tech/device/Station.svelte:49`)
- Stan: **działa** (`Start.svelte:123`).
- Komponenty: Button, Text.

**J3. Sprawdzić, który model odpowiedział i ile danych wysłano**
- Ścieżka dziś: plakietki źródła rozsiane po ekranach (Badge origin) i bajty w sprawie sieci (`src/screens/network/case/Screen.svelte:74`, `:89`)
- Ścieżka po zmianie: z każdej plakietki źródła i ze Start → panel „Model & data” sprawy: kroki AI z trybem i miejscem wykonania (K3), bajty wysłane i zatrzymane (K4)
- Stan: **częściowo**.
- Zgłoszenie: MOJE-314.
- Komponenty: oś kroków agentów z godzinami (K3), kafle liczb (K4).

**J4. Przeczytać, jak to działa**
- Ścieżka po zmianie: Start → How it works (`#/how`)
- Stan: **brak**: zaślepka `src/screens/how/route.ts:4`, bez linku z żadnego ekranu.
- Zgłoszenie: MOJE-314 (fragment P2).
- Komponenty: Text, Card, kafle liczb (K4).

### 3.5 Wszystkie role

**X1. Przełączyć język PL/EN**
- Gdzie po zmianie: serwisant w Profile (wiersz Language, SegmentedControl English / Polski); sieć w górnym pasku obok roli; juror na Start w nagłówku; laptop w nagłówku stanowiska. Domyślnie EN; wybór zapamiętany w przeglądarce (wygoda widza, nie stan wspólny).
- Wymóg: każdy ekran z tej mapy ma pełny tekst po polsku, bez angielskich wtrąceń w interfejsie (dane demo, numery części, kody i nazwy modeli zostają). Cytaty z instrukcji zostają w oryginale.
- Stan: **brak** (brak słownika interfejsu w `src/`).
- Zgłoszenie: MOJE-570.
- Komponenty: SegmentedControl.

**X2. Przejść między stroną serwisanta i sieci w demo**
- Ścieżka dziś: sieć → Role (RoleSwitcher, tylko właściciel piaskownicy, `src/screens/network/_shell/Screen.svelte:83`) → rola serwisanta → Today; z telefonu do sieci tylko przez adres Start, bo pasek serwisanta nie ma linku do Start.
- Ścieżka po zmianie: Profile → Switch to network (właściciel piaskownicy) → Cases & claims.
- Stan: **częściowo**.
- Zgłoszenie: MOJE-569 (drobna zmiana).

## 4. Menu po zmianie

Zasada: pozycja menu działa na danych demo albo znika. Zaślepka „Not in this demo” (`src/app/Placeholder.svelte:9`) nie zostaje w żadnej trasie: filtr `menuRoutes` (`src/app/router.ts:38`) i plik `Placeholder.svelte` znikają, a trasa ekranu, którego nie zdążymy zrobić, jest usuwana razem z każdym linkiem do niej.

### Serwisant (dolny pasek, telefon)

| Pozycja | Ekran | Stan po zmianie |
|---|---|---|
| Today | `#/tech/today` | bez zmian |
| Customers | `#/tech/customers` | dane także we wspólnej piaskownicy, klikalne urządzenia i wizyty |
| Capture (środek) | `#/tech/capture` | bez zmian; to jest „nowa sprawa” |
| Messages | `#/tech/messages` | bez zmian |
| Profile | `#/tech/profile` | + Language, + Switch to network (właściciel demo) |

Documentation nie wchodzi do paska (decyzja Karola 27.11 18:30: dokumentacja wewnątrz sprawy). Wejście: kafel Manual w Case, Decision i na stanowisku.

### Sieć (menu boczne, kolejność z `KONCEPCJA.md` §6)

| Pozycja | Ekran | Kto widzi (uprawnienie) | Po zmianie |
|---|---|---|---|
| Cases & claims | `#/network/queue` | `case.read_network` | + New work order (koordynator, administrator), + zdanie, kto zakłada sprawy |
| Visits and technicians | `#/network/dispatch` | `workorder.assign` | ekran z MOJE-307 albo trasa usunięta razem z „New work order” |
| Devices | `#/network/devices` | `case.read_network` | z menu otwiera wyszukiwarkę, ze sprawy urządzenie sprawy |
| Partners | `#/network/partners` | `partner.manage` | ekran z MOJE-320 albo usunięta |
| Library | `#/network/library` | `library.read` | + filtr pakietu ze sprawy |
| Parts | `#/network/parts` | `parts.read` | ekran z MOJE-308 albo usunięta |
| Results | `#/network/metrics` | `metrics.read` | ekran z MOJE-310 albo usunięta |
| Admin | `#/network/admin` | `membership.manage` | ekran z MOJE-312 albo usunięta |

Uwaga do kodu: Visits and technicians nie ma ikony w `src/screens/network/_shell/Screen.svelte:24`, więc po odsłonięciu wpadnie na koniec listy z ikoną dokumentu.

### Juror (Start)

Open side-by-side demo · Technician · Phone 390 · Service Network · 1440 · Join · How it works (MOJE-314 albo bez linku) · Language.

## 5. Przejścia między rolami

**Kto zakłada sprawę i jak to widać w sieci**

1. Serwisant na miejscu: Capture → … → What leaves → Get decision. Zatwierdzony eksport staje się sprawą (`SharedCase`) i od razu pojawia się w Cases & claims (`src/screens/network/queue/Screen.svelte:106`). Po zmianie wiersz i nagłówek sprawy mówią „Opened by {technician} · {partner}, on site”.
2. Koordynator w sieci (po MOJE-307): New work order → zlecenie z polem `createdBy` (`src/domain/records.ts:126`) i wizyta przypisana serwisantowi → wiersz „Awaiting visit · Work order by {coordinator}” w Cases & claims → wizyta na Today serwisanta → serwisant otwiera wizytę i robi Capture → sprawa łączy się ze zleceniem (`workOrderId`, `records.ts:139`).
3. Pytanie do sieci: Decision → Ask network / Send STOP claim → sprawa w Needs decision albo STOP → odpowiedź w Case → licznik w Messages serwisanta.
4. Zgłoszenie gwarancyjne: Close visit → Send warranty claim → Adjudicate w kolejce → decyzja w Claim → status w Close visit i Messages serwisanta.
5. Część (po MOJE-308): Parts → Ship to case → status wysyłki w sprawie sieci i w Messages serwisanta.

**Z każdej sprawy w sieci: cztery drogi w jednym kliknięciu** (kafle skrótów K2 pod nagłówkiem Case)

| Kafel | Dokąd | Stan dziś |
|---|---|---|
| Manual | Library przefiltrowana do pakietu urządzenia, z cytatem decyzji | brak (dwa kliknięcia przez Devices) |
| Device history | Devices z urządzeniem sprawy | działa jako „History →” |
| Customer & site | sekcja w sprawie: pola miejsca, wcześniejsze zlecenia pod adresem, urządzenia pod adresem | brak |
| Technician | Partners, karta serwisanta sprawy | brak |

## 6. Komponenty (poziom ze wzorca Karola z 29.11 14:33)

Wzorzec jakości i układu, nie treści ani marki; tokeny i zasady `isiko-design` zostają (jeden czarny przycisk, kolor tylko ze znaczeniem, bez fioletu). Brakujące komponenty powstają w `src/ui` przed ekranami, które ich używają.

| Nr | Komponent | W `src/ui` dziś | Stan | Gdzie potrzebny |
|---|---|---|---|---|
| K1 | Karta główna sprawy z dwiema akcjami | `src/ui/CaseCard.svelte:11` (ciemna karta, kroki, jedno „Next” i link całej karty, `:19`–`:22`) | częściowo: brak dwóch przycisków | Today, Case, Close (np. Continue + Ask network) |
| K2 | Kafle skrótów z ikoną | brak | brak | Case serwisanta (Manual, Customer, Device history, Ask network), Case sieci (cztery drogi), stanowisko |
| K3 | Oś kroków agentów (zaplanowane, w toku, zweryfikowane) z godzinami | `src/ui/Timeline.svelte:3` (godzina, bez stanu), `src/ui/Stepper.svelte:20` (stan, bez godziny) | częściowo | Check (lokalny model → maska → ponowna kontrola), Decision, Case sieci, panel jurora, dziennik Admin |
| K4 | Kafle liczb z ikoną | brak | brak | Results, kolejka sieci, Devices, Partners, Customers, panel jurora (bajty wysłane i zatrzymane) |
| K5 | Wykres przewidywane a rzeczywiste | brak | brak | Results (decyzja na miejscu a wynik wizyty), panel jurora |
| K6 | Pasek pewności z procentem | brak | brak | Claim (kompletność dowodów), Check (ponowna kontrola, np. 10/12); tylko z rzeczywistej liczby, nigdy z wymyślonej pewności modelu |
| K7 | Lista wariantów z „najlepszym” i etykietami | brak (`src/ui/SegmentedControl.svelte` to wybór, nie lista wariantów) | brak | New work order i przydział (technik), Parts (źródło części), Decision (wynik wizyty) |
| K8 | Ekran „co się zmieni” (przed i po) | brak jako komponent; lokalnie w `src/screens/tech/approve/Screen.svelte` i `src/screens/tech/device/Station.svelte:302` | częściowo | What leaves, Simulator Write, Send warranty claim, decyzja w Claim, zmiana ról w Admin, New work order |
| K9 | Jeden główny przycisk na dole | `src/ui/Button.svelte:27` (`block`, `size="touch"`); przyklejenie tylko lokalnie w `src/screens/tech/mask/CaseMasks.svelte:173` | częściowo | każdy ekran kroku na telefonie |
| K10 | Pływający pasek nawigacji | `src/ui/BottomBar.svelte:32` (pełna szerokość z linią u góry; tylko Capture ma cień) | częściowo | pasek serwisanta na 390 |

Pozostałe cechy wzorca: szare tło i białe zaokrąglone karty (`src/ui/Card.svelte`, tokeny `src/ui/tokens.css`), duże liczby i ciche etykiety (`src/ui/Text.svelte`, `NumberSafeText.svelte`), kolor tylko przy statusie (`src/ui/Badge.svelte`). Na 1440 pływający pasek nie dotyczy sieci: tam zostaje `SideNav`.

## 7. Ekrany i ich komponenty

| Ekran | Komponenty |
|---|---|
| Start | Highlight, Button, Badge, ListRow; po zmianie SegmentedControl (język) |
| Today | SearchHeader, K1 CaseCard, VisitRow, Card, K10 BottomBar |
| Case (serwisant) | K1, K2, CheckItem, K9, K3 (historia urządzenia) |
| Capture | Photo, K9, K10 |
| Check | Photo, CheckItem, Banner, K3, K6, K9 |
| Mask | MaskOverlay, Button, K9 (przyklejony) |
| What leaves | K8, MaskOverlay, K9 |
| Decision | VerdictCard, CitationCard, Stepper, K2, K7, K9 |
| Close visit | K1, CheckItem, SegmentedControl, K8, K9 |
| Documentation (nowy) | K2 (wejście), ListRow, CitationCard, Field, Badge, K9 |
| Customers | Field, ListRow, Card, Badge, EmptyState, K4, K9 |
| Messages | ActiveCaseBar, ListRow, Field, K10 |
| Profile | Avatar, Card, ListRow, Badge, SegmentedControl, K4 |
| Stanowisko (5 kroków) | Stepper, CitationCard, Badge, K2, K3, K8 |
| Cases & claims | SavedViews, Table, Badge, VerdictCard, K3, K4 |
| Case (sieć) | Card, Photo, Badge, K2, K3, Field, K9 |
| Claim | VerdictCard, ListRow, Badge, K6, K8 |
| Devices | Card, Avatar, ListRow, Badge, K3, K4 |
| Library | ListRow, Badge, Banner, CitationCard |
| Visits and technicians (nowy) | Table, K7, K8, Badge |
| Partners (nowy) | Table, Avatar, Badge, K4 |
| Parts (nowy) | Table, ListRow, K4, K7, K9 |
| Results (nowy) | K4, K5 |
| Admin (nowy) | Table, SegmentedControl, K8, K3 |
| How it works / Model & data (nowy) | Text, Card, K3, K4 |

## 8. Lista zmian

Szacunek to czas jednej sesji (wątku), bez czekania na przegląd. Kolejność: najpierw komponenty, potem drogi z trzech pytań Karola, potem ekrany za zaślepkami.

| Nr | Zmiana | Pliki | Zgłoszenie | Szacunek |
|---|---|---|---|---|
| 1 | Komponenty K2 kafle skrótów, K4 kafle liczb, K6 pasek pewności; K1 z dwiema akcjami, K9 przyklejony przycisk, K10 pływający pasek, K3 stan kroku w osi | `src/ui/**` | nowe pod MOJE-569 (S0-4) | 3 h |
| 2 | Komponenty K5 wykres, K7 lista wariantów, K8 „co się zmieni” | `src/ui/**` | nowe pod MOJE-569 | 3 h |
| 3 | Sprawa sieci: cztery kafle (Manual z filtrem pakietu, Device history, Customer & site z wcześniejszymi zleceniami pod adresem, Technician), „Opened by”, menu Devices bez `?case=` | `src/screens/network/case/**`, `library/**`, `devices/**` | MOJE-569 | 2 h |
| 4 | Documentation serwisanta z „Ask the manual”, wejścia z Case, Decision i stanowiska | `src/screens/tech/docs/**`, `case/**`, `decision/**`, `device/**` | MOJE-318 | 3 h |
| 5 | Kartoteka klientów we wspólnej piaskownicy, Case → klient, klikalne urządzenia i wizyty | `src/screens/tech/customers/**`, `case/**` | MOJE-302 + nowe | 2 h |
| 6 | Historia urządzenia ze streszczeniem po obu stronach | `src/screens/network/devices/**`, `src/screens/tech/case/**` | MOJE-370 (w toku) | w toku |
| 7 | New work order w kolejce, Visits and technicians, wizyta na Today serwisanta, zdanie „kto zakłada sprawy” | `src/screens/network/dispatch/**`, `queue/**` | MOJE-307 | 3 h |
| 8 | Partners z kartą serwisanta | `src/screens/network/partners/**` | MOJE-320 | 2 h |
| 9 | Parts i wysyłka części do sprawy | `src/screens/network/parts/**` | MOJE-308 | 3 h |
| 10 | Admin: członkowie, role jako dane, dziennik zdarzeń | `src/screens/network/admin/**` | MOJE-312 | 3 h |
| 11 | Results | `src/screens/network/metrics/**` | MOJE-310 | 2 h |
| 12 | How it works i panel „Model & data” | `src/screens/how/**`, `public/**` | MOJE-314 | 2 h |
| 13 | Przełącznik PL/EN i pełny tekst polski na każdym ekranie z mapy | słownik + wszystkie ekrany | MOJE-570 | 6 h |
| 14 | Profile: Switch to network; Today: „New case” w pustym stanie | `src/screens/tech/profile/**`, `today/**` | MOJE-569 | 1 h |
| 15 | Usunięcie `Placeholder.svelte` i filtra `menuRoutes`; trasy niezrobionych ekranów usunięte razem z linkami | `src/app/router.ts`, `src/app/Placeholder.svelte`, `route.ts` | MOJE-569 (integrator) | 0,5 h |

Razem ok. 35 h pracy sesji; zmiany 3–5 i 7–12 idą równolegle po zmianach 1–2. Kryteria odbioru: `tests/unit/ui/ACCEPTANCE-569.md`.

## 9. Ograniczenia mapy

- Mapa powstała z czytania kodu 5522fb3, bez uruchamiania aplikacji (zgodnie ze zleceniem: bez Chromium i testów E2E). Stany „działa” wynikają z kodu i danych seedu, nie z przeklikania.
- Ekrany nowe (Documentation, Visits and technicians, Partners, Parts, Results, Admin, How it works) nie mają prototypu MOJE-230; mapa opisuje ich treść, nie wygląd. Wygląd zatwierdza Karol.
- Zakres G5 i kolejność kawałków ustala koordynator koordynatorów (MOJE-534) po akceptacji mapy przez Karola.
