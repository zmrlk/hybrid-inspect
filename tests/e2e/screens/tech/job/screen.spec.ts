import { expect, test, type BrowserContext, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const NOMINATIM = 'https://nominatim.openstreetmap.org/reverse';
const PRIVATE = ['Ana Sample', '0199', 'Flat 3', 'Sample Street', 'Ring twice', 'Sampleton'];

interface Sent { url: string; body: string }

/** Records every request leaving the page; Nominatim gets a fixed fictional answer, everything else off-origin fails. */
async function watch(context: BrowserContext, page: Page) {
  const sent: Sent[] = [];
  await context.route(/^https?:/, async (route) => {
    const request = route.request();
    const url = request.url();
    if (new URL(url).origin === new URL(page.url() || 'http://localhost').origin && request.method() === 'GET') return route.continue();
    sent.push({ url, body: request.postData() ?? '' });
    if (url.startsWith(NOMINATIM)) {
      return route.fulfill({ json: { address: { road: 'Sample Street', house_number: '14', postcode: '00-001', city: 'Sampleton' } } });
    }
    return route.abort();
  });
  return sent;
}

function privateLeaks(sent: Sent[]) {
  return sent.filter((r) => PRIVATE.some((text) => decodeURIComponent(r.url).includes(text) || r.body.includes(text)));
}

const tomorrow = () => {
  const d = new Date(Date.now() + 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

for (const width of [390, 1440]) {
  test(`add customer from location, take the photo path and get paid at ${width}px without a local model`, async ({ page, context }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 50.0812345, longitude: 19.8912345 });
    await page.addInitScript(() => delete (globalThis as { LanguageModel?: unknown }).LanguageModel);
    await page.goto('/#/tech/today');
    const sent = await watch(context, page);

    await page.getByRole('button', { name: 'Add customer' }).click();
    await expect(page.getByText('Your approximate location is sent to OpenStreetMap')).toBeVisible();
    expect(sent.filter((r) => r.url.startsWith(NOMINATIM))).toEqual([]);
    await page.getByLabel('Customer name').fill('Ana Sample');
    await page.getByRole('button', { name: 'Use my location' }).click();
    await expect(page.getByLabel('Street address')).toHaveValue('Sample Street 14, 00-001 Sampleton');
    await expect(page.getByRole('status')).toContainText('Approximate address');
    await page.getByLabel('Flat or apartment').fill('3');
    await page.getByLabel('Phone').fill('+00 555 0199');
    await page.screenshot({ path: info.outputPath(`01-add-customer-${width}.png`), fullPage: true });
    await page.getByRole('button', { name: 'Save customer' }).click();
    await expect(page.getByRole('heading', { name: 'Ana Sample' })).toBeVisible();
    await expect(page.getByText('Sample Street 14, 00-001 Sampleton, Flat 3')).toBeVisible();

    await page.getByRole('button', { name: 'New job for this customer' }).click();
    await page.getByRole('radio', { name: 'Offer' }).check({ force: true });
    await page.getByLabel('Device').fill('Tavmelby AW-9 heat pump');
    await page.getByLabel('Reported fault').fill('No hot water, error E2 on the display.');
    await page.getByRole('button', { name: 'Save job' }).click();
    await expect(page.getByRole('heading', { name: 'Tavmelby AW-9 heat pump' })).toBeVisible();

    await page.getByRole('button', { name: 'Draft note on device' }).click();
    await expect(page.getByLabel('Note text')).toHaveValue(/Reported: No hot water, error E2/);
    await expect(page.getByText(/Manual result:/).first()).toBeVisible();
    await page.getByRole('button', { name: 'Quote from catalog on device' }).click();
    await expect(page.getByText(/Manual result:/).nth(1)).toBeVisible();
    await page.getByRole('button', { name: 'Add item' }).click();
    await page.getByRole('button', { name: /Call-out fee/ }).click();
    await page.getByRole('button', { name: 'Add item' }).click();
    await page.getByRole('button', { name: /Heat pump flow temperature sensor/ }).click();
    await expect(page.getByText('€99.00').first()).toBeVisible();
    await page.getByLabel('Date (YYYY-MM-DD)').fill('2020-01-01');
    await page.getByRole('button', { name: 'Save next visit' }).click();
    await expect(page.getByText('Use a future date as YYYY-MM-DD.')).toBeVisible();
    await page.getByLabel('Date (YYYY-MM-DD)').fill(tomorrow());
    await page.getByLabel('Reason').fill('Check pressure after the sensor swap');
    await page.getByRole('button', { name: 'Save next visit' }).click();
    await page.screenshot({ path: info.outputPath(`02-job-${width}.png`), fullPage: true });

    // The job's own case opens the existing photo path, and returning finds the same job by its case.
    await page.getByRole('button', { name: 'Take photo' }).click();
    await expect(page).toHaveURL(/#\/tech\/capture/);
    await page.evaluate(() => { location.hash = '#/tech/job'; });
    await expect(page.getByRole('heading', { name: 'Tavmelby AW-9 heat pump' })).toBeVisible();

    await page.getByRole('button', { name: 'Take payment' }).click();
    await expect(page.getByLabel('Amount received (EUR)')).toHaveValue('99');
    await page.getByLabel('Amount received (EUR)').fill('abc');
    await page.getByRole('button', { name: 'Mark paid' }).click();
    await expect(page.getByText('Enter the amount received')).toBeVisible();
    await page.getByLabel('Amount received (EUR)').fill('99');
    await page.getByRole('radio', { name: 'Card' }).check({ force: true });
    await page.getByRole('button', { name: 'Mark paid' }).click();
    await expect(page.getByText('Paid · Card · €99.00')).toBeVisible();
    await page.screenshot({ path: info.outputPath(`03-paid-${width}.png`), fullPage: true });

    // The customer message is written on this phone; nothing leaves it until the technician opens their own app.
    const before = sent.length;
    await page.getByRole('button', { name: 'Draft message to customer' }).click();
    const message = page.getByLabel('Message text');
    await expect(message).toHaveValue(/Hello Ana Sample, .*Payment received: €99\.00\. Next visit: \d{1,2} [A-Z][a-z]{2} \d{4} \(Check pressure after the sensor swap\)\./);
    await expect(page.getByText('No on-device model: the message is assembled from this job.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open SMS' })).toHaveAttribute('href', /^sms:%2B00%20555%200199\?body=Hello%20Ana%20Sample/);
    expect(sent.slice(before)).toEqual([]);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/customer-message-en-${width}.png`, fullPage: true });
    await page.screenshot({ path: info.outputPath(`03b-message-${width}.png`), fullPage: true });
    await page.getByRole('button', { name: 'Customer history' }).click();
    await expect(page.getByText(/Tavmelby AW-9 heat pump · .*Paid · Card · €99.00/)).toBeVisible();
    await page.screenshot({ path: info.outputPath(`04-history-${width}.png`), fullPage: true });

    await page.getByRole('link', { name: 'Today' }).click();
    await expect(page.getByText('Follow-up ' + tomorrow())).toHaveCount(0);
    await page.getByRole('button', { name: 'Summarize my day on device' }).click();
    await expect(page.getByText('Paid today: 1, €99.00 received.')).toBeVisible();
    await page.screenshot({ path: info.outputPath(`05-today-${width}.png`), fullPage: true });

    const lookups = sent.filter((r) => r.url.startsWith(NOMINATIM));
    expect(lookups).toHaveLength(1);
    expect(new URL(lookups[0].url).searchParams.get('lat')).toBe('50.0812');
    expect(privateLeaks(sent)).toEqual([]);
  });
}

test('denied location makes no lookup and the demo visit opens in one click with a fictional address', async ({ page, context }) => {
  await page.goto('/#/tech/today');
  const sent = await watch(context, page);
  await page.getByRole('button', { name: 'Add customer' }).click();
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByRole('status')).toContainText(/Location (not shared|unavailable)/);
  await page.getByRole('button', { name: 'Use demo address' }).click();
  await expect(page.getByLabel('Street address')).toHaveValue('14 Sample Street, Sampleton');
  await page.getByRole('button', { name: 'Save customer' }).click();
  await expect(page.getByText('Enter the customer name.')).toBeVisible();

  await page.getByRole('link', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'Load demo visit' }).click();
  await expect(page.getByRole('heading', { name: 'Tavmelby AW-9 heat pump' })).toBeVisible();
  await expect(page.getByText(/Ana Sample \(demo customer\)/)).toBeVisible();
  await expect(page.getByText(/14 Sample Street, Sampleton, Flat 3/)).toBeVisible();
  expect(sent.filter((r) => r.url.startsWith(NOMINATIM))).toEqual([]);
  expect(privateLeaks(sent)).toEqual([]);
});

test('new back-office features read in Polish and stay on the phone at 390px', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    delete (globalThis as { LanguageModel?: unknown }).LanguageModel;
    localStorage.setItem('redactbay.locale', 'pl');
  });
  await page.goto('/#/tech/customers');
  const sent = await watch(context, page);
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
  await button('Dodaj klienta').click();
  await page.getByLabel('Nazwa klienta').fill('Ana Sample');
  await button('Użyj adresu demo').click();
  await button('Zapisz klienta').click();
  const shot = async (name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/pl-390-${name}.png`, fullPage: true }); };
  await button('Dodaj urządzenie').click();
  await page.getByRole('radio', { name: /WV-7/ }).click({ force: true });
  await button('Zapisz urządzenie').click();
  await expect(button('Dodaj numer ze zdjęcia')).toBeVisible();
  await shot('01-serial-from-photo');
  await button('Nowe zlecenie dla tego klienta').click();
  await page.getByRole('textbox', { name: 'Urządzenie' }).fill('Velqorvex WV-7');
  await page.getByLabel('Zgłoszona usterka').fill('E21, woda w bębnie.');
  await button('Zapisz zlecenie').click();
  await button('Dodaj pozycję').click();
  await button(/Call-out fee/).click();
  await button('Przyjmij płatność').click();
  await button('Oznacz jako opłacone').click();
  await button('Szkic wiadomości do klienta').click();
  await expect(page.getByText(/^Opłacone · Gotówka · 45,00\s€$/).first()).toBeVisible();
  await expect(page.getByLabel('Treść wiadomości')).toHaveValue(/^Dzień dobry, Ana Sample, dziś wykonaliśmy serwis urządzenia Velqorvex WV-7: E21, woda w bębnie\. Otrzymana płatność: 45,00\s€\. Kolejna wizyta nie jest potrzebna\./);
  await expect(page.getByText('Brak modelu na urządzeniu: wiadomość złożona z danych zlecenia.')).toBeVisible();
  await shot('02-customer-message');
  await button('Historia klienta').click();
  await expect(page.getByText(/Velqorvex WV-7 · E21, woda w bębnie\. · Opłacone · Gotówka · 45,00\s€/)).toBeVisible();
  await shot('03-history');
  await page.getByRole('link', { name: /^Dziś/ }).click();
  await expect(page.getByRole('heading', { name: 'Moje zlecenia' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Velqorvex WV-7 .*Opłacone$/ })).toBeVisible();
  await button('Podsumuj mój dzień na urządzeniu').click();
  await expect(page.getByText(/Opłacone dziś: 1, otrzymano 45,00\s€\./)).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/Paid today|Unpaid jobs|Follow-ups due|€\d/);
  await shot('04-today');
  await page.getByRole('button', { name: /^Velqorvex WV-7 .*Opłacone$/ }).click();
  await button('Protokół wizyty').click();
  await expect(page.getByRole('heading', { name: 'Protokół wizyty' }).first()).toBeVisible();
  await expect(page.locator('main')).toContainText(/Razem\s*45,00\s€/);
  await expect(page.locator('main')).toContainText(/Opłacone · Gotówka · 45,00\s€/);
  await expect(page.locator('main')).not.toContainText(/€\d|\.\./);
  await shot('05-report');
  expect(sent).toEqual([]);
});
