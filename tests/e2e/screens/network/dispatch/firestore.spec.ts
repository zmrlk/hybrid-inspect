import { expect, test } from '@playwright/test';
import { firestoreDevice, hasFirestoreEmulators } from '../../../firestoreDevice';

test.skip(!hasFirestoreEmulators, 'Requires the Auth and Firestore emulators.');

test('a separately paired technician receives the network assignment on Today', async ({ browser }) => {
  test.setTimeout(120_000);
  const network = await firestoreDevice(browser);
  const tech = await firestoreDevice(browser, 390);
  await network.goto('/');
  await network.getByRole('button', { name: 'Open side-by-side demo' }).click();
  await expect(network).toHaveURL(/\?sandbox=[2-9A-Z]{12}.*#\/network\/queue$/, { timeout: 60_000 });
  const sandbox = new URL(network.url()).searchParams.get('sandbox')!;
  await network.goto(`/?sandbox=${sandbox}#/`);
  await network.getByRole('button', { name: /Pair second device/ }).click();
  const code = await network.getByText(new RegExp(`^${sandbox}-[2-9A-Z]{12}$`)).innerText();
  await tech.goto('/');
  await tech.getByLabel('Join code').fill(code);
  await tech.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(tech).toHaveURL(new RegExp(`sandbox=${sandbox}.*#/tech/today$`));

  // The form offers a same-day appointment only during service hours.
  const morning = new Date();
  morning.setHours(8, 0, 0, 0);
  await network.clock.setFixedTime(morning);
  await network.goto(`/?sandbox=${sandbox}#/network/dispatch?new`);
  const form = network.getByRole('dialog', { name: 'New work order' });
  await form.getByRole('radio', { name: /AW-9/ }).first().check();
  await form.getByRole('textbox', { name: 'Street and number' }).fill('307 Example Road');
  await form.getByRole('textbox', { name: 'Postal code' }).fill('00-307');
  await form.getByRole('textbox', { name: 'City' }).fill('Sampleton');
  await form.getByRole('textbox', { name: 'Symptom' }).fill('Synthetic assignment from dispatch');
  await form.getByRole('radio', { name: /Leave unassigned/ }).check();
  await form.getByRole('button', { name: 'Create work order' }).click();
  const row = network.getByRole('listitem').filter({ hasText: 'Synthetic assignment from dispatch' });
  await expect(row).toContainText('Unassigned');
  await row.getByRole('button', { name: 'Assign' }).click();
  const plan = network.getByRole('dialog');
  await plan.getByRole('radio', { name: /Sam Rivera/ }).check();
  await plan.getByRole('button', { name: 'Plan visit' }).click();
  await expect(row).toContainText('Visit 1 · Planned');
  await expect(row).toContainText('Sam Rivera');

  const openCase = network.getByRole('link', { name: /Open case/ }).first();
  await expect(openCase).toHaveAttribute('href', new RegExp('sandbox=' + sandbox));
  await openCase.click();
  await expect(network).toHaveURL(url => url.hash === '#/network/case' && url.searchParams.get('sandbox') === sandbox);

  await tech.reload();
  const visit = tech.getByRole('list', { name: 'Visit schedule' }).locator('a[href*="case=visit_"]');
  await expect(visit).toHaveCount(1);
  await expect(visit).toContainText('AW-9');
  await tech.getByRole('button', { name: /^Sync status:/ }).click();
  const details = tech.getByRole('dialog', { name: 'Visit schedule' });
  await expect(details.getByText('Synthetic assignment from dispatch', { exact: true })).toBeVisible();
  await expect(details.getByRole('link', { name: /307 Example Road, 00-307, Sampleton/ })).toBeVisible();
});
