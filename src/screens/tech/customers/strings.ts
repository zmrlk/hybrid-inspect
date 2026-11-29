/**
 * UI text of the customer screens in the shape `defineStrings({ en, pl })` expects (MOJE-570);
 * `s` is the English set until the shared dictionary is merged and picks the locale.
 */
const en = {
  addCustomer: 'Add customer',
  name: 'Customer name',
  street: 'Street address',
  flat: 'Flat or apartment',
  phone: 'Phone',
  notes: 'Access notes',
  save: 'Save customer',
  cancel: 'Cancel',
  useLocation: 'Use my location',
  locating: 'Finding your address…',
  useDemo: 'Use demo address',
  locationNotice: 'Your approximate location is sent to OpenStreetMap to suggest the street address. Nothing else leaves this device.',
  onPhone: 'Saved on this phone only.',
  found: 'Approximate address from your location. Check the house number and add the flat.',
  demo: 'Demo address: fictional, nothing was looked up.',
  denied: 'Location not shared. Type the address or use the demo address.',
  unavailable: 'Location unavailable. Type the address or use the demo address.',
  lookupFailed: 'Address lookup failed. Type the address or use the demo address.',
  nameRequired: 'Enter the customer name.',
  saveFailed: 'The customer was not saved on this device. Try again.',
  jobs: 'Jobs',
  newJob: 'New job for this customer',
  noJobs: 'No jobs recorded.',
  open: 'Open',
  osmCredit: 'Address data © OpenStreetMap contributors',
};

const pl: typeof en = {
  addCustomer: 'Dodaj klienta',
  name: 'Nazwa klienta',
  street: 'Adres',
  flat: 'Numer mieszkania',
  phone: 'Telefon',
  notes: 'Uwagi o dojeździe',
  save: 'Zapisz klienta',
  cancel: 'Anuluj',
  useLocation: 'Użyj mojej lokalizacji',
  locating: 'Szukam adresu…',
  useDemo: 'Użyj adresu demo',
  locationNotice: 'Przybliżona lokalizacja trafia do OpenStreetMap, żeby podpowiedzieć adres. Nic innego nie opuszcza tego urządzenia.',
  onPhone: 'Zapisane tylko w tym telefonie.',
  found: 'Przybliżony adres z lokalizacji. Sprawdź numer budynku i dopisz mieszkanie.',
  demo: 'Adres demo: fikcyjny, niczego nie wyszukano.',
  denied: 'Lokalizacja nie została udostępniona. Wpisz adres albo użyj adresu demo.',
  unavailable: 'Lokalizacja niedostępna. Wpisz adres albo użyj adresu demo.',
  lookupFailed: 'Nie udało się ustalić adresu. Wpisz adres albo użyj adresu demo.',
  nameRequired: 'Wpisz nazwę klienta.',
  saveFailed: 'Klient nie został zapisany na tym urządzeniu. Spróbuj ponownie.',
  jobs: 'Zlecenia',
  newJob: 'Nowe zlecenie dla tego klienta',
  noJobs: 'Brak zleceń.',
  open: 'Otwarte',
  osmCredit: 'Dane adresowe © autorzy OpenStreetMap',
};

export const strings = { en, pl };
export const s = strings.en;
