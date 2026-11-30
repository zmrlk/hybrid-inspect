import { PAYLOAD_CARD_FIELDS } from '../../lib/privacy/payload';
import { defineStrings } from '../../lib/i18n/index.svelte';

const en = {
  heroLead: "Keep the customer ",
  heroHighlight: "on the device",
  heroEnd: ". Send the network a complete case.",
  aiReady: "On device AI ready",
  manualMode: "Manual mode",
  intro: "Photograph the faulty appliance, mask personal data on this device, get a fix that cites the manufacturer's manual page or a STOP, and send the case to the service network.",
  tryDemo: "Try the demo",
  launchDemo: "Open side-by-side demo",
  pairDevice: "Pair second device (10-min join code)",
  technicianEntry: "Technician · Phone 390",
  networkEntry: "Service Network · 1440",
  joinCode: "Join code",
  joinSession: "Join",
  resetDemo: "Reset demo",
  sharedFailure: "Shared demo unavailable",
  localStep: "1 · On device (0 B)",
  maskTitle: "Photo and mask on this device",
  maskHint: "The raw photo and note stay here. Cover personal data such as a phone number on a sticker; Gemini Nano in Chrome flags it when available.",
  exportStep: "2 · What leaves",
  approveExport: "Approve export",
  exportHint: `Check exactly what leaves: the masked JPEG and up to ${PAYLOAD_CARD_FIELDS.length} service card fields.`,
  cloudStep: "3 · Cloud decision",
  decisionTitle: "Cited fix or STOP",
  decisionHint: "A fix from the approved catalogue with the manual page it cites, or STOP when a safety rule applies. The case then goes to the service network.",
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
  intro: "Zrób zdjęcie zepsutego urządzenia, ukryj dane osobowe na tym urządzeniu, otrzymaj naprawę z cytatem ze strony instrukcji producenta albo STOP i wyślij zgłoszenie do sieci serwisowej.",
  tryDemo: "Wypróbuj demo",
  launchDemo: "Otwórz pokaz na dwóch urządzeniach",
  pairDevice: "Połącz drugie urządzenie (kod ważny 10 minut)",
  technicianEntry: "Serwisant · Telefon 390",
  networkEntry: "Sieć serwisowa · 1440",
  joinCode: "Kod dołączenia",
  joinSession: "Dołącz",
  resetDemo: "Uruchom pokaz od nowa",
  sharedFailure: "Wspólny pokaz jest niedostępny",
  localStep: "1 · Na urządzeniu (0 B)",
  maskTitle: "Zdjęcie i maska na tym urządzeniu",
  maskHint: "Surowe zdjęcie i notatka zostają tutaj. Zakryj dane osobowe, np. numer telefonu na karteczce; Gemini Nano w Chrome wskazuje je, gdy jest dostępny.",
  exportStep: "2 · Dane do wysłania",
  approveExport: "Zatwierdź wysyłkę",
  exportHint: `Sprawdź, co dokładnie wychodzi: zdjęcie JPEG po maskowaniu i karta serwisowa z najwyżej ${PAYLOAD_CARD_FIELDS.length} polami.`,
  cloudStep: "3 · Decyzja w chmurze",
  decisionTitle: "Naprawa według instrukcji lub STOP",
  decisionHint: "Naprawa z zatwierdzonego katalogu z cytowaną stroną instrukcji albo STOP, gdy obowiązuje reguła bezpieczeństwa. Potem zgłoszenie trafia do sieci serwisowej.",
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
  const key = errorKeys.find((key) => en[key] === message);
  return key ? strings[key] : strings.unknownFailure(message);
}
