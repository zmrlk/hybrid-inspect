import { expect, test, type Page } from '@playwright/test';

// Field path without a local model: customer, washer, fault photo, decision with a manual quote or STOP,
// then the technician's own case goes to the network, which replies, the reply reaches the technician
// and the repair job is paid.
// Screenshots go to SHOTS when set, so a reviewer can look at every step at both widths.
const shots = process.env.SHOTS;
test.use({ serviceWorkers: 'block' });

async function walk(page: Page, width: number, lang: 'en' | 'pl', label = '') {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await page.addInitScript((locale) => {
    Reflect.deleteProperty(globalThis, 'LanguageModel');
    localStorage.setItem('redactbay.locale', locale);
  }, lang);
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ latitude: 50.0614, longitude: 19.9366 });
  await page.route('https://nominatim.openstreetmap.org/**', (route) => route.fulfill({
    json: { address: { road: 'Sample Street', house_number: '14', postcode: '00-001', city: 'Sampleton' } },
  }));
  let n = 0;
  const shot = async (name: string) => {
    if (shots) await page.screenshot({ path: `${shots}/${lang}-${width}${label && '-' + label}-${String(++n).padStart(2, '0')}-${name}.png`, fullPage: true });
  };
  return shot;
}

/** Scrolls to the end and fails when screen content ends under the fixed bottom navigation. */
async function expectClearOfNavigation(page: Page) {
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    document.querySelector('.content')?.scrollTo(0, Number.MAX_SAFE_INTEGER);
  });
  const overlap = await page.evaluate(() => {
    const nav = document.querySelector('nav[aria-label]')?.getBoundingClientRect();
    const content = document.querySelector('.content');
    if (!nav || !content) return 'missing';
    const bottoms = [...content.querySelectorAll('*')]
      .filter((el) => (el as HTMLElement).offsetParent && !el.closest('nav'))
      .map((el) => el.getBoundingClientRect().bottom);
    return Math.max(...bottoms) - nav.top;
  });
  expect(overlap).not.toBe('missing');
  expect(overlap as number).toBeLessThanOrEqual(0);
}

for (const width of [390, 1440]) {
  for (const decision of ['repair', 'stop'] as const) test(`customer to network reply after ${decision} without a local model at ${width}px`, async ({ page }) => {
    test.setTimeout(150_000);
    const shot = await walk(page, width, 'en', decision);
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
    const link = (name: string) => page.getByRole('link', { name, exact: true });
    const gotoHash = (hash: string) => page.evaluate(value => { location.hash = value; }, hash);

    await page.goto('/#/tech/customers');
    await button('Add customer').click();
    await page.getByLabel('Customer name').fill('Nora Vestergaard');
    await button('Use my location').click();
    await expect(page.getByLabel('Street address')).toHaveValue('Sample Street 14, 00-001 Sampleton');
    await page.getByLabel('Flat or apartment').fill('12B');
    await expect(page.getByRole('button', { name: 'New case' })).toHaveCount(0);
    await shot('customer-form');
    await button('Save customer').click();
    await expect(page.getByText('Sample Street 14, 00-001 Sampleton, Flat 12B')).toBeVisible();
    await expect(page.getByRole('button', { name: 'New case' })).toHaveCount(0);
    await shot('customer-saved');

    await button('Add device').click();
    await page.locator('input[type=file]').first().setInputFiles('public/demo/washer/images/wv-01.png');
    await expect(page.getByText(/Reading a nameplate needs the on-device model/)).toBeVisible();
    await shot('plate-without-model');
    await button('Demo: use a fictional nameplate photo').click();
    await expect(page.getByText('Velqorvex WV-7', { exact: true })).toBeVisible();
    await expect(page.getByRole('radio')).toHaveCount(0);
    await expect(button('Save device')).toBeInViewport();
    await expect(page.getByLabel('Serial number (optional)')).toHaveValue('WV7-25-04417');
    await expect(page.getByText('Demo fixture', { exact: false }).first()).toBeVisible();
    await expect(button('Save device')).toBeEnabled();
    await page.waitForTimeout(300);
    await shot('device-from-demo-plate');
    await button('Save device').click();
    await expect(page.getByText('Velqorvex · WV7-25-04417')).toBeVisible();
    await shot('device-saved');

    await button('Photograph fault').click();
    await expect(page.getByRole('button', { name: /Leak under the machine near the socket/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Customers' }).first()).toHaveAttribute('href', '#/tech/customers');
    await shot('capture-demo-photos');
    await page.getByRole('button', { name: /Does not drain, E21/ }).click();
    await expect(page.getByText(/E21 on the display/)).toBeVisible();
    await shot('capture-photo');

    await page.getByRole('link', { name: 'Fill card manually' }).click();
    await expect(page.getByText('Manual mode · No local model')).toBeVisible();
    await page.getByRole('radio', { name: /Empty the drum and clean the drain filter/ }).check();
    await expect(page.getByText(/E21: empty the drum through the emergency drain hose/)).toBeVisible();
    await expect(page.getByText('p. 14', { exact: true })).toBeVisible();
    await expectClearOfNavigation(page);
    await shot('decision-quote');

    if (decision === 'stop') {
      await page.getByText(/WV-7 · WV7-25-04417/).first().click();
      await page.getByLabel('Symptom').fill('Leak under the machine near the socket, tingle from the cabinet, E51');
      await button('Save card on this device').click();
      await expect(page.getByText('Do not touch the machine. Switch off the circuit at the breaker and stop work.')).toBeVisible();
      await expect(page.getByText(/Water near the socket, a tingle from the cabinet/)).toBeVisible();
      await expect(page.getByText('p. 6', { exact: true })).toBeVisible();
      await expectClearOfNavigation(page);
      await shot('decision-stop');
    }

    const customerData = /Nora|Vestergaard|Sample Street|Sampleton|12B/;
    const review = link('Review what leaves →');
    await review.scrollIntoViewIfNeeded();
    await review.click();
    await page.getByText('Choose grid area', { exact: true }).click();
    const grid = page.getByRole('group', { name: 'Add a mask by location' });
    await grid.scrollIntoViewIfNeeded();
    const heights = await grid.getByRole('button').evaluateAll(cells => cells.map(cell => cell.getBoundingClientRect().height));
    expect(heights).toHaveLength(9);
    expect(new Set(heights).size).toBe(1);
    expect(heights[0]).toBeGreaterThanOrEqual(44);
    await shot('mask-grid');
    await button('left').click();
    await expect(page.getByText(/Not checked on this device: no on-device model/)).toBeVisible();
    await button('Check masked export').click();
    await shot('mask');
    await link('Continue to approval').click();
    await page.getByRole('checkbox').check();
    await expect(page.locator('main')).not.toContainText(customerData);
    // A card edit in another tab rebuilds the open preview; the button then sends the new version.
    const other = await page.context().newPage();
    await other.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await other.goto(page.url().replace(/#.*$/, '#/tech/check'));
    await other.getByText(/WV-7 · WV7-25-04417/).first().click();
    await other.getByLabel('Work done').fill('Drain filter cleaned');
    await other.getByRole('button', { name: 'Save card on this device', exact: true }).click();
    await expect(other.getByText('Card saved on this device.', { exact: true })).toBeVisible();
    await other.close();
    await expect(page.getByText('The draft changed. Review the new preview and approve it again.')).toBeVisible();
    await shot('approval');
    await button('Approve & send to network').click();
    await expect(page).toHaveURL(/#\/tech\/messages$/);
    const caseId = new URL(page.url()).searchParams.get('case')!;
    await shot('sent');
    const plan = page.getByRole('list', { name: 'Own jobs today' });
    await gotoHash('/tech/today');
    await expect(plan.getByRole('listitem').filter({ hasText: 'WV-7' })).toContainText('Waiting for network');
    await expect(plan).toContainText('Network reply pending');
    await plan.scrollIntoViewIfNeeded();
    await shot('today-waiting');

    await gotoHash('/');
    await link('Service Network · 1440').click();
    await expect(page.locator('main')).not.toContainText('Checking priority…');
    await expect(page.getByRole('link', { name: /^Open case C-\d+ →$/ })).toHaveAttribute('href', new RegExp(caseId));
    const row = page.locator(`a[aria-label^="Open "][href*="${caseId}"]`).first();
    await row.scrollIntoViewIfNeeded();
    await shot('network-queue');
    await row.click();
    await expect(page.locator('main')).not.toContainText(customerData);
    const reply = page.getByRole('radio', { name: decision === 'stop' ? 'STOP' : /Empty the drum and clean the drain filter/ });
    await reply.scrollIntoViewIfNeeded();
    await reply.check();
    await shot('network-reply');
    await button('Send reply →').click();
    await expect(page.getByText('Reply sent.', { exact: true })).toBeVisible();
    await shot('network-sent');

    const answer = decision === 'stop' ? 'Do not touch the machine' : 'On-site repair';
    await gotoHash('/');
    await link('Technician · Phone 390').click();
    await page.locator('nav a[href="#/tech/messages"]').click();
    await expect(page.locator('.thread')).toContainText(answer);
    await expect(page.locator('.thread')).toContainText('Velqorvex WV-7 service manual');
    await shot('messages-reply');
    const last = page.locator('.thread li').last();
    await last.evaluate(el => el.scrollIntoView({ block: 'end' }));
    const [box, nav] = await Promise.all([last.boundingBox(), page.getByRole('navigation', { name: 'Technician' }).boundingBox()]);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(nav!.y);
    await shot('messages-reply-end');
    await gotoHash('/tech/job');
    await expect(page.locator('main')).toContainText(answer);
    await shot('job-reply');
    if (decision === 'stop') return;

    await button('Add item').click();
    await button(/Call-out fee/).click();
    await button('Take payment').click();
    await page.getByRole('radio', { name: 'Card', exact: true }).check({ force: true });
    await button('Mark paid').click();
    await expect(page.getByText(/Paid · Card · €45\.00/).first()).toBeVisible();
    await shot('paid');
    await button('Draft message to customer').click();
    await expect(page.getByLabel('Message text')).toHaveValue(/today we serviced your WV-7: E21\. Payment received: €45\.00\./);
    await shot('customer-message');
    await button('Customer history').click();
    const visit = page.getByText(/^WV-7 · .*Empty the drum and clean the drain filter · Paid · Card · €45\.00$/);
    await visit.scrollIntoViewIfNeeded();
    await expect(visit).toBeInViewport();
    await expectClearOfNavigation(page);
    await expect(page.getByText(/^\d{1,2} [A-Z][a-z]{2} \d{4}$/).first()).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/en-${width}-repair-19-visit-history.png` });
    await shot('customer-history');

    await gotoHash('/tech/payment');
    await button('Visit report').click();
    const report = page.getByRole('article', { name: 'Visit report' });
    for (const text of ['Velqorvex WV-7', 'WV7-25-04417', 'Empty the drum and clean the drain filter', 'p. 14', 'Paid · Card · €45.00']) {
      await expect(report).toContainText(text);
    }
    await expect(report.getByText('Manual', { exact: true })).toBeVisible();
    await shot('visit-report');
    await page.emulateMedia({ media: 'print' });
    await expect(button('Print or save as PDF')).toBeHidden();
    if (shots) await page.screenshot({ path: `${shots}/en-${width}-repair-22-visit-report-print.png`, fullPage: true });
    await page.emulateMedia({ media: 'screen' });
    await gotoHash('/tech/today');
    await expect(plan.getByRole('listitem').filter({ hasText: 'WV-7' })).toContainText('Paid');
    await expect(page.getByText('Done · Paid')).toBeInViewport();
    if (shots) await page.screenshot({ path: `${shots}/en-${width}-repair-22-today-top.png` });
    await plan.evaluate(el => el.scrollIntoView({ block: 'center' }));
    const bar = await page.getByRole('navigation', { name: 'Technician' }).boundingBox();
    expect(Math.round(bar!.y + bar!.height)).toBe(page.viewportSize()!.height);
    await shot('today-paid');
    await gotoHash('/tech/profile');
    await page.getByRole('group', { name: 'Language' }).getByRole('radio', { name: 'PL' }).check({ force: true });
    await gotoHash('/tech/today');
    await expect(page.getByRole('list', { name: 'Moje zlecenia na dziś' })).toContainText('Opłacone');
    await page.getByRole('list', { name: 'Moje zlecenia na dziś' }).scrollIntoViewIfNeeded();
    await shot('today-paid-pl');
    await gotoHash('/tech/payment');
    await button('Protokół wizyty').click();
    await expect(page.getByRole('article', { name: 'Protokół wizyty' })).toContainText('Podpis klienta');
    await expect(page.getByRole('article', { name: 'Protokół wizyty' })).toContainText('Opłacone');
    await shot('visit-report-pl');
  });

  test(`the decision screen ends above the navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto('/?case=C-2284#/tech/decision');
    await expect(page.getByRole('navigation', { name: 'Technician' }).locator('[aria-current="page"]')).toHaveAccessibleName('Capture');
    await expect(page.getByRole('status')).toHaveCount(0);
    await expectClearOfNavigation(page);
    if (shots) await page.screenshot({ path: `${shots}/en-${width}-10-decision-screen-end.png` });
  });
}

test('the same path reads in Polish', async ({ page }) => {
  test.setTimeout(90_000);
  const shot = await walk(page, 390, 'pl');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/#/tech/customers');
  await button('Dodaj klienta').click();
  await page.getByLabel('Nazwa klienta').fill('Nora Vestergaard');
  await button('Użyj adresu demo').click();
  await button('Zapisz klienta').click();
  await expect(page.getByText('Brak zapisanego e-maila')).toBeVisible();
  await button('Dodaj urządzenie').click();
  await button('Demo: użyj zdjęcia fikcyjnej tabliczki').click();
  await button('Zapisz urządzenie').click();
  await expect(page.getByText('Brak daty gwarancji')).toBeVisible();
  await shot('customer-device');
  await button('Zrób zdjęcie awarii').click();
  await expect(page.getByLabel('Zdjęcia demo tego fikcyjnego urządzenia')).toBeVisible();
  await shot('capture');
  await page.getByRole('button', { name: /Does not drain, E21/ }).click();
  await page.getByRole('link', { name: 'Wypełnij kartę ręcznie' }).click();
  await shot('check');
  await page.getByRole('radio', { name: /Empty the drum and clean the drain filter/ }).check();
  await expect(page.getByText(/E21: empty the drum through the emergency drain hose/)).toBeVisible();
  await shot('decision-quote');
  await page.getByText(/WV-7 · WV7-25-04417/).first().click();
  await page.getByLabel('Objaw').fill('Leak under the machine near the socket, E51');
  await button('Zapisz kartę na tym urządzeniu').click();
  await expect(page.getByText(/Water near the socket/)).toBeVisible();
  await expect(page.getByText('s. 6', { exact: true })).toBeVisible();
  await shot('decision-stop');
});

test('the network side and a decision read in Polish at 1440px', async ({ page }) => {
  const shot = await walk(page, 1440, 'pl');
  await page.route(/^https:\/\/(?!nominatim)/, route => route.abort());
  await page.goto('/?demo=fixture&model=unavailable');
  await page.getByRole('link', { name: /^Sieć serwisowa/ }).click();
  const queue = page.getByRole('main');
  await expect(queue.getByText(/s\. 3: “Scorch marks/)).toBeVisible();
  await expect(queue).not.toContainText(/\bp\. \d/);
  await expect(queue).not.toContainText(/\d\.\d+ KB/);
  await shot('network-queue');

  await page.getByRole('link', { name: /Otwórz sprawę/ }).first().click();
  await expect(page.getByText(/Diagnoza · Reguła SR-04/)).toBeVisible();
  await expect(page.getByText(/Cytowane strony: s\. 3/)).toBeVisible();
  await expect(page.getByLabel(/^Odpowiedź do: /)).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText(/Rule SR-04|\bp\. \d/);
  await shot('network-case');

  await page.getByRole('link', { name: /^Biblioteka/ }).first().click();
  await expect(page.getByText(/32 s\./).first()).toBeVisible();
  await shot('network-library');

  await page.getByRole('link', { name: /^Wizyty i serwisanci/ }).first().click();
  await expect(page.getByText(/w zakładce Dziś serwisanta/)).toBeVisible();
  await shot('network-dispatch');

  await page.goto('/?demo=fixture&case=C-2284#/tech/decision');
  await expect(page.getByRole('region', { name: 'NAPRAWA NA MIEJSCU · OBJĘTE GWARANCJĄ' })).toBeVisible();
  await expect(page.getByText('Sprawdzony status gwarancji · Objęte gwarancją')).toBeVisible();
  await shot('tech-decision');
});

for (const width of [390, 1440]) {
  test(`Messages counts a new network reply until it is read and leads back to Start at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.route(/^https:\/\//, route => route.abort());
    // The Start link only changes the hash, so every query parameter of the demo, `sandbox` included, stays.
    const search = '?jury=wv-01&demo=fixture&probe=kept';
    await page.goto('/' + search + '#/tech/messages');
    const tab = page.getByRole('link', { name: /^Messages/ }).last();
    await expect(page.getByText('C-2284 · AW-9', { exact: true })).toBeVisible();
    const unread = async () => Number((await tab.getAttribute('aria-label'))?.match(/(\d+) unread/)?.[1] ?? 0);
    const before = await unread();

    await page.evaluate(() => {
      const peer = new BroadcastChannel('redactbay-demo:local');
      peer.postMessage({ t: 'put', c: 'messages', doc: { id: 'msg_network_reply_test', caseId: 'C-2284',
        from: { role: 'net_admin', id: 'synthetic_dispatcher' }, text: 'Synthetic network reply.', draftOrigin: null,
        at: new Date().toISOString(), kind: 'text' } });
      peer.close();
    });
    await expect.poll(unread).toBe(before + 1);
    await page.getByText('C-2284 · AW-9', { exact: true }).click();
    await expect(page.getByText('Synthetic network reply.')).toBeVisible();
    // Seeded demo replies never count, so opening the thread clears the badge.
    expect(before).toBe(0);
    await expect.poll(unread).toBe(0);
    if (shots) await page.screenshot({ path: `${shots}/messages-start-${width}.png`, fullPage: true });

    await page.getByRole('link', { name: 'Start', exact: true }).click();
    await expect(page).toHaveURL(url => url.hash === '#/'
      && [...new URLSearchParams(search)].every(([key, value]) => url.searchParams.get(key) === value));
  });
}

for (const [width, lang] of [[390, 'en'], [1440, 'en'], [390, 'pl']] as const) {
  test(`a serial read from a second photo fills the case and the device card at ${width}px in ${lang}`, async ({ page }) => {
    test.setTimeout(90_000);
    const shot = await walk(page, width, lang, 'serial');
    const en = lang === 'en';
    const button = (name: string) => page.getByRole('button', { name, exact: true });

    await page.goto('/#/tech/customers');
    await button(en ? 'Add customer' : 'Dodaj klienta').click();
    await page.getByLabel(en ? 'Customer name' : 'Nazwa klienta').fill('Nora Vestergaard');
    await button(en ? 'Save customer' : 'Zapisz klienta').click();
    await button(en ? 'Add device' : 'Dodaj urządzenie').click();
    await page.getByRole('radio', { name: /WV-7/ }).click();
    await button(en ? 'Save device' : 'Zapisz urządzenie').click();
    await expect(button(en ? 'Add serial from photo' : 'Dodaj numer ze zdjęcia')).toBeVisible();
    await shot('device-without-serial');

    await button(en ? 'Photograph fault' : 'Zrób zdjęcie awarii').click();
    await page.getByRole('button', { name: en ? /Does not drain, E21/ : /E21/ }).first().click();
    await page.getByRole('link', { name: en ? 'Fill card manually' : 'Wypełnij kartę ręcznie' }).click();
    await expect(page.getByText(en ? 'Serial number · to add' : 'Numer seryjny · do uzupełnienia').first()).toBeVisible();
    const demoPlate = button(en ? 'Demo: read a fictional nameplate photo' : 'Demo: odczytaj zdjęcie fikcyjnej tabliczki');
    await demoPlate.scrollIntoViewIfNeeded();
    await shot('case-serial-to-add');
    await demoPlate.click();
    await expect(page.getByText(en ? 'Serial WV7-25-04417 added.' : 'Dodano numer WV7-25-04417.', { exact: false })).toBeVisible();
    await expect(page.getByText(en ? 'Demo fixture' : 'Dane demo', { exact: false }).first()).toBeVisible();
    await expect(page.getByText('WV-7 · WV7-25-04417').first()).toBeVisible();
    await shot('case-serial-added');

    await page.getByRole('link', { name: en ? 'Customers' : 'Klienci' }).first().click();
    await page.getByRole('button', { name: /Nora Vestergaard/ }).click();
    await expect(page.getByText('Velqorvex · WV7-25-04417')).toBeVisible();
    await expect(button(en ? 'Add serial from photo' : 'Dodaj numer ze zdjęcia')).toHaveCount(0);
    await shot('device-card-serial');
  });
}

test('an appliance outside the demo packs reaches the network without a guessed repair at 390px', async ({ page }) => {
  test.setTimeout(90_000);
  await walk(page, 390, 'en');
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
  await page.goto('/#/tech/customers');
  await button('Add customer').click();
  await page.getByLabel('Customer name').fill('Juror Sample');
  await button('Use demo address').click();
  await button('Save customer').click();
  await button('Add device').click();
  await expect(page.getByText(/^Not listed\? Choose Other model and type the brand and model\./)).toBeVisible();
  await expect(button('Save device')).toBeDisabled();
  await page.getByRole('radio', { name: /Other model/ }).click({ force: true });
  await page.getByLabel('Manufacturer', { exact: true }).fill('Nordwash');
  await page.getByLabel('Model', { exact: true }).fill('NW-500');
  await page.getByLabel('Serial number (optional)').fill('NW5-24-0091');
  await button('Save device').click();
  await expect(page.getByText('Nordwash · NW5-24-0091')).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/own-appliance-390-device.png`, fullPage: true });

  await button('New job for this customer').click();
  await page.getByRole('textbox', { name: 'Device' }).fill('Nordwash NW-500 washing machine');
  await page.getByLabel('Reported fault').fill('F05 on the display, water stays in the drum');
  await button('Save job').click();
  await button('Take photo').click();
  await page.locator('input[type=file]').first().setInputFiles('public/demo/washer/images/wv-01.png');
  await page.getByRole('link', { name: 'Fill card manually' }).click();
  await button('Fill card manually').click();
  await page.getByLabel('Model', { exact: true }).fill('Nordwash NW-500');
  await page.getByLabel('Serial number', { exact: true }).fill('NW5-24-0091');
  await page.getByLabel('Symptom', { exact: true }).fill('F05 on the display, water stays in the drum');
  await button('Save card on this device').click();
  await expect(page.getByText(/^No manufacturer pack for this model yet, so there is no catalogue repair\./)).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/own-appliance-390-check.png`, fullPage: true });

  await page.getByRole('link', { name: /^Review what leaves/ }).click();
  const surface = page.getByRole('img', { name: 'Mask selection' });
  await surface.scrollIntoViewIfNeeded();
  const box = (await surface.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.05, box.y + box.height * 0.1);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4, { steps: 4 });
  await page.mouse.up();
  await button('Check masked export').click();
  await page.getByRole('link', { name: 'Continue to approval' }).or(button('Continue to approval')).first().click();
  await page.getByRole('checkbox', { name: /^I checked the masked photo/ }).check({ force: true });
  await button('Approve & send to network').click();
  await expect(page).toHaveURL(/#\/tech\/messages/);
  await page.evaluate(() => { location.hash = '#/tech/decision'; });
  await expect(page.getByText(/^No manufacturer pack for this model yet\. The network will review the case\./)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Documentation' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Messages' })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/own-appliance-390-decision.png`, fullPage: true });
});

test('a device saved as Other model opens the fault photo and Check names the missing pack at 390px', async ({ page }) => {
  test.setTimeout(60_000);
  await walk(page, 390, 'en');
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
  await page.goto('/#/tech/customers');
  await button('Add customer').click();
  await page.getByLabel('Customer name').fill('Juror Sample');
  await button('Use demo address').click();
  await button('Save customer').click();
  await button('Add device').click();
  await page.getByRole('radio', { name: /Other model/ }).click({ force: true });
  await page.getByLabel('Manufacturer', { exact: true }).fill('Nordwash');
  await page.getByLabel('Model', { exact: true }).fill('NW-500');
  await button('Save device').click();
  await button('Photograph fault').click();
  await expect(page).toHaveURL(/#\/tech\/capture/);
  await page.locator('input[type=file]').first().setInputFiles('public/demo/washer/images/wv-01.png');
  await page.getByRole('link', { name: 'Fill card manually' }).click();
  await button('Fill card manually').click();
  await expect(page.getByLabel('Model', { exact: true })).toHaveValue(/NW-500/);
  await page.getByLabel('Symptom', { exact: true }).fill('F05 on the display');
  await button('Save card on this device').click();
  await expect(page.getByText(/^No manufacturer pack for this model yet, so there is no catalogue repair\./)).toBeVisible();
  await expect(page.getByRole('radio', { name: /Empty the drum/ })).toHaveCount(0);
  if (shots) await page.screenshot({ path: `${shots}/own-appliance-390-device-check.png`, fullPage: true });
});

test('a pack model typed as Other model still stops work on the socket leak at 390px', async ({ page }) => {
  test.setTimeout(60_000);
  await walk(page, 390, 'en');
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
  await page.goto('/#/tech/customers');
  await button('Add customer').click();
  await page.getByLabel('Customer name').fill('Juror Sample');
  await button('Use demo address').click();
  await button('Save customer').click();
  await button('Add device').click();
  await page.getByRole('radio', { name: /Other model/ }).click({ force: true });
  await page.getByLabel('Manufacturer', { exact: true }).fill('Velqorvex');
  await page.getByLabel('Model', { exact: true }).fill('WV-7 washer');
  await button('Save device').click();
  await button('Photograph fault').click();
  await expect(page).toHaveURL(/#\/tech\/capture/);
  await page.locator('input[type=file]').first().setInputFiles('public/demo/washer/images/wv-03.png');
  await page.getByRole('link', { name: 'Fill card manually' }).click();
  await button('Fill card manually').click();
  await expect(page.getByLabel('Model', { exact: true })).toHaveValue(/WV-7 washer/);
  await page.getByLabel('Symptom', { exact: true }).fill('Leak under the machine near the socket, tingle from the cabinet, E51');
  await button('Save card on this device').click();
  await expect(page.getByText('Do not touch the machine. Switch off the circuit at the breaker and stop work.')).toBeVisible();
  await expect(page.getByText(/Water near the socket, a tingle from the cabinet/)).toBeVisible();
  await expect(page.getByText('p. 6', { exact: true })).toBeVisible();
  await expect(page.getByText(/^No manufacturer pack for this model yet/)).toHaveCount(0);
  await expect(page.getByRole('radio', { name: /Empty the drum/ })).toHaveCount(0);
  if (shots) await page.screenshot({ path: `${shots}/other-model-wv7-stop-390.png`, fullPage: true });
});
