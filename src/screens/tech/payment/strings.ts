/**
 * UI text of the payment screen in the shape `defineStrings({ en, pl })` expects (MOJE-570);
 * `s` is the English set until the shared dictionary is merged and picks the locale.
 */
const en = {
  title: 'Payment',
  loading: 'Opening local records…',
  loadFailed: 'Local customer files could not be opened.',
  retry: 'Try again',
  noJob: 'Open a job to take its payment.',
  jobs: 'View jobs',
  quoted: (total: string) => `Quoted ${total}`,
  amount: 'Amount received (EUR)',
  method: 'Method',
  markPaid: 'Mark paid',
  leaveUnpaid: 'Close as unpaid',
  amountInvalid: 'Enter the amount received, for example 140 or 140.50.',
  recordOnly: 'Records the payment on this phone. No money is moved.',
  paid: (label: string) => label,
  savedHistory: (name: string) => `Saved to ${name}’s visit history.`,
  history: 'Customer history',
  backToJob: 'Back to job',
  unpaid: 'Other unpaid jobs',
};

const pl: typeof en = {
  title: 'Płatność',
  loading: 'Otwieram lokalną kartotekę…',
  loadFailed: 'Nie udało się otworzyć lokalnej kartoteki klientów.',
  retry: 'Spróbuj ponownie',
  noJob: 'Otwórz zlecenie, żeby przyjąć płatność.',
  jobs: 'Pokaż zlecenia',
  quoted: (total: string) => `Wycena ${total}`,
  amount: 'Otrzymana kwota (EUR)',
  method: 'Sposób',
  markPaid: 'Oznacz jako opłacone',
  leaveUnpaid: 'Zamknij jako nieopłacone',
  amountInvalid: 'Wpisz otrzymaną kwotę, np. 140 albo 140,50.',
  recordOnly: 'Zapisuje płatność w tym telefonie. Nie przesyła pieniędzy.',
  paid: (label: string) => label,
  savedHistory: (name: string) => `Zapisane w historii klienta ${name}.`,
  history: 'Historia klienta',
  backToJob: 'Wróć do zlecenia',
  unpaid: 'Inne nieopłacone zlecenia',
};

export const strings = { en, pl };
export const s = strings.en;
