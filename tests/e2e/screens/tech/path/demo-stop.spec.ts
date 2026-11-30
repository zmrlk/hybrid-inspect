import { expect, test } from '@playwright/test';

// The hazard in a demo photo's note must stop the work before any symptom is typed.
const shots = process.env.SHOTS;
test.use({ serviceWorkers: 'block' });

for (const width of [390, 1440]) {
  test(`demo photo with water near the socket stops work without a typed symptom at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.addInitScript(() => { Reflect.deleteProperty(globalThis, 'LanguageModel'); });
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

    await page.goto('/#/tech/customers');
    await button('Add customer').click();
    await page.getByLabel('Customer name').fill('Nora Vestergaard');
    await button('Save customer').click();
    await button('Add device').click();
    await button('Demo: use a fictional nameplate photo').click();
    await expect(page.getByText('Velqorvex WV-7', { exact: true })).toBeVisible();
    await button('Save device').click();
    await expect(page.getByText('Velqorvex · WV7-25-04417')).toBeVisible();

    await button('Photograph fault').click();
    await page.getByRole('button', { name: /Leak under the machine near the socket/ }).click();
    await expect(page.getByText(/E51 on the display/)).toBeVisible();
    await page.getByRole('link', { name: 'Fill card manually' }).click();
    await expect(page.getByText('Manual mode · No local model')).toBeVisible();

    await expect(page.getByText('Do not touch the machine. Switch off the circuit at the breaker and stop work.')).toBeVisible();
    await expect(page.getByText(/Water near the socket, a tingle from the cabinet/)).toBeVisible();
    await expect(page.getByText('p. 6', { exact: true })).toBeVisible();
    await expect(page.getByRole('radio', { name: /Empty the drum and clean the drain filter/ })).toHaveCount(0);
    if (shots) await page.screenshot({ path: `${shots}/demo-stop-${width}.png`, fullPage: true });
  });
}
