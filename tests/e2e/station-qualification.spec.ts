import { expect, test } from '@playwright/test';

test('stored catalogue instructions stay closed at the station after the qualification has expired', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2031-02-01T12:00:00Z'));
  await page.goto('/?demo=fixture&case=C-2284#/tech/device');
  await page.getByRole('button', { name: 'Sanitize log →' }).click();
  await page.getByRole('button', { name: 'Approve telemetry →' }).click();
  await expect(page.getByRole('heading', { name: 'Cloud Diagnosis' })).toBeVisible();
  const procedure = page.locator('ol.steps li');
  await expect(page.getByText(/No valid/).first()).toBeVisible();
  await expect(procedure).toHaveCount(0, { timeout: 1000 });
  await expect(page.getByRole('button', { name: 'Open simulator →' })).toBeDisabled();
});
