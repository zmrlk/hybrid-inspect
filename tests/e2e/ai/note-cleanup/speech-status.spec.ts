import { expect, test } from '@playwright/test';

// No SpeechRecognition stub: the browser's own API runs, which in the headless shell used to crash the tab.
test('checking local dictation with the real speech API keeps the capture screen alive', async ({ page }) => {
  let crashed = false;
  page.on('crash', () => { crashed = true; });
  await page.goto('/#/tech/capture');
  await page.getByRole('region', { name: 'Voice note' }).getByRole('button').first().click();
  const field = page.getByRole('textbox', { name: 'Field note' });
  await expect(field).toBeVisible();
  await page.getByRole('button', { name: 'Check local dictation' }).click();
  const outcome = page.getByText('Local dictation is unavailable. Type your field note.')
    .or(page.getByText('Microphone unavailable. Type your field note.'))
    .or(page.getByRole('button', { name: 'Dictate on device' }));
  await expect(outcome).toBeVisible({ timeout: 10_000 });
  await field.fill('Fan rattles after the power cut.');
  await expect(field).toHaveValue('Fan rattles after the power cut.');
  expect(crashed).toBe(false);
});
