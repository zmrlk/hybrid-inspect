import { expect, test } from '@playwright/test';

for (const width of [390, 1440]) {
  test('nearby parts on a demo visit at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto('/#/tech/today');
    await page.getByRole('button', { name: 'Load demo visit' }).click();
    const panel = page.getByRole('region', { name: 'Nearby parts · demo shops' });
    await panel.getByLabel('Part number').fill('AW9-TS-01');
    await expect(panel.getByText('Unverified')).toHaveCount(3);
    await panel.getByText('Availability', { exact: true }).click();
    await expect(panel.getByText('Zolqemvix · demo')).toBeVisible();
    await panel.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.screenshot({ path: info.outputPath('shops-' + width + '.png') });
    const bounds = await panel.boundingBox();
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width + 1);
    await panel.getByRole('button', { name: 'Record order' }).first().click();
    await expect(panel.getByText(/Ordered · AW9-TS-01 · Zolqemvix · demo/)).toBeVisible();
    await page.getByRole('button', { name: 'Take payment' }).click();
    await page.getByText('Free visit', { exact: true }).click();
    await page.getByRole('button', { name: 'Mark paid' }).click();
    await page.getByRole('button', { name: 'Customer history' }).click();
    await expect(page.getByText(/AW9-TS-01 · Zolqemvix · demo/)).toBeVisible();
  });
}

test('the confirmed washer repair opens offers without retyping the part', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'LanguageModel', { value: undefined }));
  await page.goto('/#/tech/today');
  await page.getByRole('button', { name: 'Load demo visit' }).click();
  await page.getByRole('button', { name: 'Take photo' }).click();
  await page.getByLabel('Choose device photo').setInputFiles('public/demo/washer/images/wv-01.png');
  await page.getByRole('link', { name: 'Fill card manually' }).click();
  await page.getByRole('radio', { name: /WV-7/ }).check();
  const fault = page.getByRole('region', { name: 'Likely fault' });
  await fault.getByRole('radio', { name: /Replace drain pump/ }).check();
  await expect(fault.getByText('Manual', { exact: true })).toBeVisible();
  await page.evaluate(() => { location.hash = '#/tech/job'; });
  await expect(page.getByLabel('Part number')).toHaveValue('WV7-DP-01');
  await expect(page.getByText('Unverified')).toHaveCount(3);
});
