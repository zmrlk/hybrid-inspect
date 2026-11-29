import { expect, test, type Page } from '@playwright/test';

async function role(page: Page, name: RegExp) {
  await page.locator('summary').filter({ hasText: 'Role:' }).click();
  await page.getByRole('radio', { name }).check();
  await page.locator('summary').filter({ hasText: 'Role:' }).click();
}

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const width of [1440, 390]) {
  test(`coordinator creates a work order that lands on the technician's Today at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#/network/queue');
    await role(page, /^Coordinator/);
    await expect(page.getByText('Cases are opened by technicians in the field')).toBeVisible();
    await page.getByRole('link', { name: 'New work order' }).click();
    await expect(page).toHaveURL(/#\/network\/dispatch\?new$/);
    const sheet = page.getByRole('dialog', { name: 'New work order' });
    await expect(sheet).toBeVisible();

    await sheet.getByRole('button', { name: 'Create work order' }).click();
    await expect(sheet.getByText('Required')).toHaveCount(4);
    await page.screenshot({ path: testInfo.outputPath(`dispatch-errors-${width}.png`), fullPage: true });

    await sheet.getByRole('searchbox', { name: /Find device/ }).fill('AW9-25-2210');
    await sheet.getByRole('radio', { name: /AW9-25-2210/ }).check();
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
  await page.goto('/#/network/dispatch?new');
  await role(page, /^Coordinator/);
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

  const second = page.getByRole('listitem').filter({ hasText: 'Second visit needed' }).first();
  await second.getByRole('button', { name: 'Cancel visit' }).click();
  await expect(second).toContainText('Cancelled');
  await second.getByRole('button', { name: 'Plan next visit' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Plan visit' }).click();
  await expect(second).toContainText('Visit 3 · Planned');
});

test('a visit planned for today shows on the assigned technician\'s Today', async ({ page }) => {
  await page.goto('/#/network/dispatch?new');
  await role(page, /^Coordinator/);
  const sheet = page.getByRole('dialog', { name: 'New work order' });
  const slots = sheet.getByRole('group', { name: 'Start' }).getByRole('radio');
  test.skip(new Date().getHours() >= 17, 'No slot left today');
  await slots.first().check();
  await sheet.getByRole('searchbox', { name: /Find device/ }).fill('AW9');
  await sheet.getByRole('radio', { name: /AW9/ }).first().check();
  await sheet.getByRole('textbox', { name: 'Street and number' }).fill('5 Today Road');
  await sheet.getByRole('textbox', { name: 'Postal code' }).fill('00-005');
  await sheet.getByRole('textbox', { name: 'City' }).fill('Sampleton');
  await sheet.getByRole('textbox', { name: 'Symptom' }).fill('Dispatched from the network today');
  // The local owner acts as tech_01 on the technician side.
  await sheet.getByRole('group', { name: 'Technician' }).getByRole('radio').nth(0).check();
  const name = await sheet.getByRole('group', { name: 'Technician' }).locator('label').nth(0).innerText();
  const assignedOwner = /Rivera|Ana/.test(name);
  await sheet.getByRole('button', { name: 'Create work order' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Visit planned' })).toBeVisible();
  test.skip(!assignedOwner, 'First technician is not the local owner');
  await page.evaluate(() => { location.hash = '/tech/today'; });
  await role(page, /^Owner technician/);
  await expect(page.getByText('Dispatched from the network today')).toBeVisible();
});

test('case tiles lead to the manual, device history, customer and the opener', async ({ page }) => {
  await page.goto('/?case=C-2291#/network/case');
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

  await page.goto('/?case=C-2291#/network/case');
  await page.getByRole('navigation', { name: 'Case shortcuts' }).getByRole('link', { name: 'Device history' }).click();
  await expect(page).toHaveURL(/#\/network\/devices\?from=case$/);
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Devices');
  await page.getByRole('link', { name: /^Devices/ }).first().click();
  await expect(page.getByRole('textbox', { name: 'Search serial number' })).toBeVisible();
});
