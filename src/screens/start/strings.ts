import { defineStrings } from '../../lib/i18n/index.svelte';

const en = {
  heroLead: "Keep the customer ",
  heroHighlight: "on the device",
  heroEnd: ". Send the network a complete case.",
  aiReady: "On device AI ready",
  manualMode: "Manual mode",
  intro: "On-device AI masks personal data on photos, voice notes, and USB logs before cloud Gemini cites the manual page or files a 5/5 warranty claim.",
  tryDemo: "Try the demo",
  washerUnavailable: "Could not load the washer example. Try again.",
  launchDemo: "Open side-by-side demo",
  pairDevice: "Pair second device (10-min join code)",
  technicianEntry: "Technician · Phone 390",
  networkEntry: "Service Network · 1440",
  joinCode: "Join code",
  joinSession: "Join",
  resetDemo: "Reset demo",
  sharedFailure: "Shared demo unavailable",
  demoCases: "Demo cases",
  onSite: "Fix on site",
  localStep: "1 · On device (0 B)",
  maskTitle: "Mask PII locally",
  maskHint: "Reads serials, masks faces and phone notes, strips Wi-Fi keys from logs.",
  exportStep: "2 · What leaves",
  approveExport: "Approve export",
  exportHint: "Clear receipt of what stays on the device vs. the masked JPEG and 6-field card.",
  cloudStep: "3 · Cloud decision",
  decisionTitle: "Cited fix or STOP",
  decisionHint: "Cites the exact PDF manual page for repair or sends a 5/5 warranty claim.",
  authRequired: 'An anonymous sign-in is required for the demo.',
  invalidDemo: 'Invalid demo ID.',
  invalidCode: 'Invalid join code.',
  ownerSeed: 'Only the demo owner can seed this session.',
  expired: 'This demo session expired.',
  ownerReset: 'Only the demo owner can reset this session.',
  resetId: 'Reset requires a new demo ID.',
  unknownFailure: (message: string) => message,
};

const pl = {
  heroLead: "Zachowaj dane klienta ",
  heroHighlight: "na urządzeniu",
  heroEnd: ". Wyślij do sieci pełne zgłoszenie.",
  aiReady: "Lokalny model jest gotowy",
  manualMode: "Tryb ręczny",
  intro: "Model na urządzeniu maskuje dane osobowe na zdjęciach, w notatkach głosowych i dziennikach z USB. Następnie Gemini w chmurze wskazuje stronę instrukcji lub składa zgłoszenie gwarancyjne z kompletem dowodów (5/5).",
  tryDemo: "Wypróbuj demo",
  washerUnavailable: "Nie udało się wczytać przykładu z pralką. Spróbuj ponownie.",
  launchDemo: "Otwórz pokaz na dwóch urządzeniach",
  pairDevice: "Połącz drugie urządzenie (kod ważny 10 minut)",
  technicianEntry: "Serwisant · Telefon 390",
  networkEntry: "Sieć serwisowa · 1440",
  joinCode: "Kod dołączenia",
  joinSession: "Dołącz",
  resetDemo: "Uruchom pokaz od nowa",
  sharedFailure: "Wspólny pokaz jest niedostępny",
  demoCases: "Przykładowe sprawy",
  onSite: "Naprawa na miejscu",
  localStep: "1 · Na urządzeniu (0 B)",
  maskTitle: "Ukryj dane osobowe na urządzeniu",
  maskHint: "Odczytuje numery seryjne, ukrywa twarze i dane w notatkach telefonicznych oraz usuwa hasła Wi-Fi z dzienników.",
  exportStep: "2 · Dane do wysłania",
  approveExport: "Zatwierdź wysyłkę",
  exportHint: "Sprawdź, które dane zostają na urządzeniu. Do wysyłki trafiają zdjęcie JPEG po maskowaniu i karta z 6 polami.",
  cloudStep: "3 · Decyzja w chmurze",
  decisionTitle: "Naprawa według instrukcji lub STOP",
  decisionHint: "Wskazuje konkretną stronę instrukcji PDF z opisem naprawy lub wysyła kompletne zgłoszenie gwarancyjne (5/5).",
  authRequired: 'Aby uruchomić pokaz, zaloguj się anonimowo.',
  invalidDemo: 'Nieprawidłowy identyfikator pokazu.',
  invalidCode: 'Nieprawidłowy kod dołączenia.',
  ownerSeed: 'Tylko właściciel pokazu może wczytać dane początkowe.',
  expired: 'Sesja pokazu wygasła.',
  ownerReset: 'Tylko właściciel może uruchomić pokaz od nowa.',
  resetId: 'Ponowne uruchomienie wymaga nowego identyfikatora pokazu.',
  unknownFailure: (_message: string) => 'Nie udało się wykonać operacji. Spróbuj ponownie.',
};

export const strings = defineStrings({ en, pl });

const errorKeys = ['authRequired', 'invalidDemo', 'invalidCode', 'ownerSeed', 'expired', 'ownerReset', 'resetId'] as const;

export function demoFailure(message: string): string {
  if (message === strings.washerUnavailable) return message;
  const key = errorKeys.find((key) => en[key] === message);
  return key ? strings[key] : strings.unknownFailure(message);
}
