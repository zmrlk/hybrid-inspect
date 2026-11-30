import { expect, test } from '@playwright/test';

const shots = process.env.SHOTS;
test.use({ serviceWorkers: 'block' });

for (const width of [390, 1440]) {
  test(`demo shop offers follow the allowed washer action at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.addInitScript(() => Reflect.deleteProperty(globalThis, 'LanguageModel'));
    const requests: string[] = [];
    page.on('request', request => requests.push(request.url()));
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

    await page.goto('/#/tech/customers');
    await button('Add customer').click();
    await page.getByLabel('Customer name').fill('Nora Vestergaard');
    await button('Use demo address').click();
    await button('Save customer').click();
    await button('Add device').click();
    await button('Demo: use a fictional nameplate photo').click();
    await button('Save device').click();
    await button('Photograph fault').click();
    await page.getByRole('button', { name: /Does not drain, E21/ }).click();
    await page.getByRole('link', { name: 'Fill card manually' }).click();

    const offers = page.getByRole('region', { name: 'Nearby parts · demo shops' });
    await page.getByRole('radio', { name: /Empty the drum and clean the drain filter/ }).check();
    await expect(page.getByText('p. 14', { exact: true })).toBeVisible();
    await expect(offers).toHaveCount(0);

    await button('Pick another fault').click();
    await page.getByRole('radio', { name: /Replace drain pump/ }).click();
    await expect(offers.getByText('Part needed · WV7-DP-01 · in stock at 2 demo shops nearby')).toBeVisible();
    await expect(offers.getByText('Unverified')).toHaveCount(3);
    await expect(offers.getByText('Zolqemvix · demo')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await offers.scrollIntoViewIfNeeded();
    if (shots) await page.screenshot({ path: `${shots}/offers-${width}.png`, fullPage: true });

    await page.getByText(/WV-7 · WV7-25-04417/).first().click();
    await page.getByLabel('Symptom').fill('Leak under the machine near the socket, tingle from the cabinet, E51');
    await button('Save card on this device').click();
    await expect(page.getByText('Do not touch the machine. Switch off the circuit at the breaker and stop work.')).toBeVisible();
    await expect(offers).toHaveCount(0);
    if (shots) await page.screenshot({ path: `${shots}/offers-stop-${width}.png`, fullPage: true });
    expect(requests.filter(url => /shop|nominatim/i.test(url) && !url.includes('/demo/'))).toEqual([]);
  });
}
