import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const docsUrl = (id: string) => '/?case=' + id + '#/tech/docs';
const QUOTE = 'E-HP: check the outdoor heat exchanger for dirt and the fan for free rotation.';

async function evidence(page: Page, name: string) {
  if (!process.env.DOCS_SCREENSHOTS) return;
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: join(process.env.DOCS_SCREENSHOTS, `${name}-${width}.png`), fullPage: true });
  }
}

/** Answers App Check and Firebase AI Logic like the cloud would; `answer` is the model's JSON text. */
async function fakeCloud(page: Page, answer: unknown, status = 200) {
  const sent: string[] = [];
  await page.route(/googleapis\.com/, async (route) => {
    const url = route.request().url();
    if (/exchangeDebugToken|exchangeRecaptcha/.test(url)) return route.fulfill({ json: { token: 'test-token', ttl: '3600s' } });
    if (/:generateContent/.test(url)) {
      sent.push(route.request().postData() ?? '');
      if (status !== 200) return route.fulfill({ status, json: { error: { code: status, message: 'quota exceeded', status: 'RESOURCE_EXHAUSTED' } } });
      return route.fulfill({ json: { candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(answer) }] }, finishReason: 'STOP' }] } });
    }
    return route.abort();
  });
  return sent;
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-28T12:00:00Z'));
});

test('lists the pack documents and the cited catalog action of the open case', async ({ page }) => {
  await page.goto(docsUrl('C-2284'));
  await expect(page.getByRole('heading', { name: 'Documentation', level: 1 })).toBeVisible();
  await expect(page.getByText('Tavmelby AW-9')).toBeVisible();
  const docs = page.getByRole('list', { name: 'Documents' });
  await expect(docs.getByRole('link', { name: /AW-9 service manual/ })).toHaveAttribute('href', '/demo/heat-pump/aw9-service-manual.pdf');
  await expect(docs.getByText(/Service manual · EN · 32 pages/)).toBeVisible();
  const action = page.getByRole('region', { name: 'Clean outdoor heat exchanger and check fan', exact: true });
  await expect(action.getByText('Chosen for this case')).toBeVisible();
  await expect(action.getByRole('link', { name: /p\. 14/ })).toHaveAttribute('href', /aw9-service-manual\.pdf#page=14$/);
  const check = page.getByRole('region', { name: /FA-104/ });
  await expect(check.getByText(/verify ΔT drops below 8\.0 K/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Community notes' })).toBeVisible();
  await evidence(page, 'docs-case');
});

test('a stop rule matching the fault comes first with its page', async ({ page }) => {
  await page.goto(docsUrl('C-2291'));
  await expect(page.getByRole('heading', { name: 'Documentation', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Scorch marks and dry running' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What to do' })).toHaveCount(0);
  await evidence(page, 'docs-stop');
});

test('answers a short question with a verified quote and the real source badge', async ({ page }) => {
  const sent = await fakeCloud(page, { found: true, answer: 'Replace the entire controller.', pdfPage: 14, quote: QUOTE });
  await page.goto(docsUrl('C-2284'));
  await page.getByLabel('Your question').fill('What should I check for E-HP high pressure?');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.locator('[aria-live=polite]').getByText(QUOTE, { exact: false })).toBeVisible();
  await expect(page.getByText('Replace the entire controller.')).toHaveCount(0);
  await expect(page.getByText('In the cloud', { exact: false }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /AW-9 service manual.*p\. 14/ }).first()).toHaveAttribute('href', /#page=14$/);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain('=== Page 14 ===');
  expect(sent[0]).not.toMatch(/C-2284|serialNumber|data:image/);
  await evidence(page, 'docs-answer');
});

test('shows Not found when the quote is not on the cited page', async ({ page }) => {
  await fakeCloud(page, { found: true, answer: 'Reset it twice.', pdfPage: 14, quote: 'Reset the controller twice.' });
  await page.goto(docsUrl('C-2284'));
  await page.getByLabel('Your question').fill('What should I check for E-HP high pressure?');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.getByText('Not found in the documentation')).toBeVisible();
  await expect(page.getByText('Reset it twice.')).toHaveCount(0);
});

test('a failed model call keeps the question and the documents', async ({ page }) => {
  await fakeCloud(page, null, 429);
  await page.goto(docsUrl('C-2284'));
  await expect(page.getByRole('button', { name: 'Ask', exact: true })).toBeDisabled();
  await page.getByLabel('Your question').fill('What should I check for E-HP high pressure?');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.getByText('The manual could not be searched. Check the connection and try again.')).toBeVisible();
  await expect(page.getByLabel('Your question')).toHaveValue('What should I check for E-HP high pressure?');
  await expect(page.getByRole('list', { name: 'Documents' })).toBeVisible();
  await evidence(page, 'docs-error');
});

test('without an open visit the screen offers the way back', async ({ page }) => {
  await page.goto(docsUrl('visit_unknown'));
  await expect(page.getByText('Open a visit first to see the documents of its device.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Documents' })).toHaveCount(0);
});

test('Case, Decision and the station open Documentation for the same case', async ({ page }) => {
  for (const screen of ['case', 'decision', 'device']) {
    await page.goto('/?case=C-2284#/tech/' + screen);
    if (screen === 'device') await evidence(page, 'entry-station');
    await page.getByRole('link', { name: 'Documentation' }).first().click();
    await expect(page).toHaveURL(/\?case=C-2284#\/tech\/docs$/);
    await expect(page.getByRole('heading', { name: 'Documentation', level: 1 })).toBeVisible();
  }
});
