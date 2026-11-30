import { expect, test, type Page } from '@playwright/test';

async function role(page: Page, name: RegExp) {
  await page.locator('summary').filter({ hasText: 'Role:' }).click();
  await page.getByRole('radio', { name }).check();
  await page.locator('summary').filter({ hasText: 'Role:' }).click();
}

/** Switches role on the queue first: a network screen refuses the default technician role. */
async function open(page: Page, hash: string, caseId = '', as = /^Coordinator/) {
  await page.goto((caseId ? '/?case=' + caseId : '/') + '#/network/queue');
  await role(page, as);
  await page.evaluate(h => { location.hash = h; }, hash);
}

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const width of [1440, 390]) {
  test(`coordinator creates a work order that lands on the technician's Today at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, '/network/queue');
    await expect(page.getByText('Cases are opened by technicians in the field')).toBeVisible();
    await page.getByRole('link', { name: 'New work order' }).click();
    await expect(page).toHaveURL(/#\/network\/dispatch\?new$/);
    const sheet = page.getByRole('dialog', { name: 'New work order' });
    await expect(sheet).toBeVisible();

    await sheet.getByRole('button', { name: 'Create work order' }).click();
    await expect(sheet.getByText('Required')).toHaveCount(4);
    await expect(sheet.getByRole('heading', { name: 'New work order' })).toBeInViewport();
    await expect(sheet.getByRole('button', { name: 'Create work order' })).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath(`dispatch-errors-${width}.png`), fullPage: true });

    await sheet.getByRole('textbox', { name: /Find device/ }).fill('AW9-24');
    await sheet.getByRole('radio', { name: /AW9-24/ }).first().check();
    await sheet.getByRole('textbox', { name: 'Street and number' }).fill('Building C, entrance from the courtyard, 1234 Very Long Example Boulevard');
    await sheet.getByRole('textbox', { name: 'Postal code' }).fill('00-001');
    await sheet.getByRole('textbox', { name: 'City' }).fill('Sampleton');
    const symptom = 'Outdoor unit stops after ten minutes and shows a flashing code on the controller; customer reports it started after the storm';
    await sheet.getByRole('textbox', { name: 'Symptom' }).fill(symptom);
    const tech = sheet.getByRole('group', { name: 'Technician' }).getByRole('radio').first();
    await tech.check();
    const techName = (await tech.locator('xpath=ancestor::label').innerText()).split('\n')[0]!.trim();
    await page.screenshot({ path: testInfo.outputPath(`dispatch-form-${width}.png`), fullPage: true });
    await sheet.getByRole('button', { name: 'Create work order' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('status').filter({ hasText: 'Visit planned' })).toBeVisible();
    const row = page.getByRole('list', { name: /Work orders/ }).getByRole('listitem').filter({ hasText: symptom });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Scheduled');
    await expect(row).toContainText('Visit 1 · Planned');
    await expect(row).toContainText(techName.replace(/Best match/, '').trim());
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`dispatch-${width}.png`), fullPage: true });
  });
}

test('an unassigned order waits without a visit, then gets one; the second visit counts up', async ({ page }) => {
  await open(page, '/network/dispatch?new');
  const sheet = page.getByRole('dialog', { name: 'New work order' });
  await sheet.getByRole('radio').first().check();
  await sheet.getByRole('textbox', { name: 'Street and number' }).fill('7 Quiet Street');
  await sheet.getByRole('textbox', { name: 'Postal code' }).fill('00-009');
  await sheet.getByRole('textbox', { name: 'City' }).fill('Sampleton');
  await sheet.getByRole('textbox', { name: 'Symptom' }).fill('Unassigned check');
  await sheet.getByRole('radio', { name: /Leave unassigned/ }).check();
  await sheet.getByRole('button', { name: 'Create work order' }).click();
  const row = page.getByRole('listitem').filter({ hasText: 'Unassigned check' });
  await expect(row).toContainText('Unassigned');
  await expect(row).toContainText('No visit planned');
  await row.getByRole('button', { name: 'Assign' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Plan visit' }).click();
  await expect(row).toContainText('Visit 1 · Planned');

  const symptom = await page.getByRole('listitem').filter({ hasText: 'Second visit needed' }).first().locator('p').first().innerText();
  const second = page.getByRole('listitem').filter({ hasText: symptom });
  await second.getByRole('button', { name: 'Cancel visit' }).click();
  await expect(second).toContainText('Cancelled');
  await second.getByRole('button', { name: 'Plan next visit' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Plan visit' }).click();
  await expect(second).toContainText('Visit 3 · Planned');
});

test('a visit planned for today shows on the assigned technician\'s Today', async ({ page }) => {
  const morning = new Date();
  morning.setHours(8, 0, 0, 0);
  await page.clock.setFixedTime(morning);
  await open(page, '/network/dispatch?new');
  const sheet = page.getByRole('dialog', { name: 'New work order' });
  const slots = sheet.getByRole('group', { name: 'Start' }).getByRole('radio');
  await slots.first().check();
  await sheet.getByRole('textbox', { name: /Find device/ }).fill('AW9');
  await sheet.getByRole('radio', { name: /AW9/ }).first().check();
  await sheet.getByRole('textbox', { name: 'Street and number' }).fill('5 Today Road');
  await sheet.getByRole('textbox', { name: 'Postal code' }).fill('00-005');
  await sheet.getByRole('textbox', { name: 'City' }).fill('Sampleton');
  await sheet.getByRole('textbox', { name: 'Symptom' }).fill('Dispatched from the network today');
  // The local owner acts as tech_01 (Sam Rivera) on the technician side.
  await sheet.getByRole('group', { name: 'Technician' }).getByRole('radio', { name: /Sam Rivera/ }).check();
  await sheet.getByRole('button', { name: 'Create work order' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Visit planned' })).toBeVisible();
  // Switching to a technician role moves the shell to Today.
  await page.locator('summary').filter({ hasText: 'Role:' }).click();
  await page.getByRole('radio', { name: /^Owner technician/ }).check();
  await expect(page).toHaveURL(/#\/tech\/today/);
  // A visit without a case opens by its visit id; seeded visits open their cases.
  await expect(page.getByRole('list', { name: 'Visit schedule' }).locator('a[href*="case=visit_"]')).toHaveCount(1);
});

test('case tiles lead to the manual, device history, customer and the opener', async ({ page }) => {
  await open(page, '/network/case', 'C-2291', /^Administrator/);
  const tiles = page.getByRole('navigation', { name: 'Case shortcuts' });
  await expect(tiles.getByRole('link', { name: 'Manual' })).toHaveAttribute('href', /#\/network\/library\?pack=.+&model=.+/);
  await expect(page.getByText(/^Opened by .+ · \d/)).toBeVisible();
  await tiles.getByRole('button', { name: /Customer & site/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Customer & site' });
  await expect(sheet.getByText('The full customer file stays with the technician')).toBeVisible();
  await expect(sheet.getByText(/Earlier work orders at this address/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();

  await tiles.getByRole('link', { name: 'Manual' }).click();
  await expect(page.getByText(/^Showing /)).toBeVisible();
  await page.getByRole('link', { name: 'Show all' }).click();
  await expect(page.getByText(/^Showing /)).toHaveCount(0);

  await page.evaluate(() => { location.hash = '/network/case'; });
  await page.getByRole('navigation', { name: 'Case shortcuts' }).getByRole('link', { name: 'Device history' }).click();
  await expect(page).toHaveURL(/#\/network\/devices\?from=case$/);
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Devices');
  await page.getByRole('link', { name: /^Devices/ }).first().click();
  await expect.poll(() => new URL(page.url()).searchParams.get('case')).toBeNull();
  await expect(page.getByRole('textbox', { name: 'Search serial number' })).toBeVisible();
});

test('the Polish case links retain their language and device context', async ({ page }) => {
  await open(page, '/network/case', 'C-2291', /^Administrator/);
  await page.getByRole('radio', { name: 'PL', exact: true }).check();
  const shortcuts = page.getByRole('navigation', { name: 'Skróty sprawy' });
  await shortcuts.getByRole('link', { name: 'Instrukcja' }).click();
  await expect(page.getByRole('heading', { name: 'Biblioteka', exact: true })).toBeVisible();
  await expect(page.getByText(/^Pokazuję:/)).toBeVisible();
  await page.evaluate(() => { location.hash = '/network/queue'; });
  await page.getByRole('link', { name: 'Nowe zlecenie' }).click();
  await expect(page.getByRole('dialog', { name: 'Nowe zlecenie' })).toBeVisible();
});

test('two dispatch tabs assigning the same order show one visit in both queues', async ({ page, context }) => {
  await open(page, '/network/dispatch?new');
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('radio').first().check();
  await sheet.getByRole('textbox', { name: 'Street and number' }).fill('8 Sample Street');
  await sheet.getByRole('textbox', { name: 'Postal code' }).fill('00-009');
  await sheet.getByRole('textbox', { name: 'City' }).fill('Sampleton');
  await sheet.getByRole('textbox', { name: 'Symptom' }).fill('Concurrent local assignment');
  await sheet.getByRole('radio', { name: /Leave unassigned/ }).check();
  await sheet.getByRole('button', { name: 'Create work order' }).click();
  const peer = await context.newPage();
  await open(peer, '/network/dispatch');
  const rows = [page, peer].map(p => p.getByRole('listitem').filter({ hasText: 'Concurrent local assignment' }));
  for (const row of rows) await row.getByRole('button', { name: 'Assign' }).click();
  const forms = [page, peer].map(p => p.getByRole('dialog'));
  await Promise.all(forms.map(form => form.getByRole('button', { name: 'Plan visit' }).click()));
  await expect.poll(async () => (await Promise.all(forms.map(form => form.getByRole('alert').count())))
    .reduce((total, count) => total + count, 0)).toBe(1);
  for (const row of rows) await expect(row).toContainText('Visit 1 · Planned');
});
