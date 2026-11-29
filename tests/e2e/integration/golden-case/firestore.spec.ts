import { expect, test, type Page } from '@playwright/test';
import cases from '../../../../public/demo/washer/cases.json' with { type: 'json' };
import { firestoreDevice, hasFirestoreEmulators } from '../../firestoreDevice';

const washer = cases.find(record => record.id === 'wv-01')!;
const card = washer.expectedCard;
const reply = 'Drain filter service confirmed. Run the final drain cycle.';
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });

async function pair(network: Page, tech: Page) {
  await network.goto('/');
  await button(network, 'Open side-by-side demo').click();
  await expect(network).toHaveURL(/sandbox=.*#\/network\/queue$/, { timeout: 60_000 });
  const sandbox = new URL(network.url()).searchParams.get('sandbox')!;
  await network.goto('/?sandbox=' + sandbox + '#/');
  await button(network, /Pair second device/).click();
  const code = await network.getByText(new RegExp('^' + sandbox + '-[2-9A-Z]{12}$')).innerText();
  await tech.goto('/');
  await tech.getByLabel('Join code').fill(code);
  await button(tech, 'Join').click();
  await expect(tech).toHaveURL(/sandbox=.*#\/tech\/today$/);
  await tech.goto('/?sandbox=' + sandbox + '&demo=fixture#/tech/today');
  return sandbox;
}

async function planVisit(network: Page, sandbox: string) {
  const morning = new Date();
  morning.setHours(8, 0, 0, 0);
  await network.clock.setFixedTime(morning);
  await network.goto('/?sandbox=' + sandbox + '#/network/dispatch?new');
  const form = network.getByRole('dialog');
  await form.getByLabel('Find device by serial or model').fill(card.serialNumber!);
  await form.getByRole('radio', { name: /WV7-25-04417/ }).check();
  await form.getByLabel('Street and number').fill('14 Sample Street');
  await form.getByLabel('Postal code').fill('00-576');
  await form.getByLabel('City').fill('Sampleton');
  await form.getByLabel('Symptom').fill(card.symptom!);
  await form.getByRole('radio', { name: /Sam Rivera/ }).check();
  await button(network, 'Create work order').click();
  const order = network.getByRole('listitem').filter({ hasText: card.serialNumber! });
  await expect(order).toContainText('Visit 1 · Planned');
  return (await order.innerText()).match(/WO-[A-F0-9]{12}/)![0].toLowerCase().replace('-', '_');
}

async function createJob(tech: Page) {
  await button(tech, 'Add customer').click();
  await tech.getByLabel('Customer name').fill('Ari Sample');
  await button(tech, 'Use demo address').click();
  await button(tech, 'Save customer').click();
  await button(tech, 'New job for this customer').click();
  await tech.getByLabel('Device', { exact: true }).fill(card.equipment!);
  await tech.getByLabel('Reported fault').fill(card.symptom!);
  await button(tech, 'Save job').click();
  await button(tech, 'Add item').click();
  await button(tech, /Call-out fee/).click();
  await button(tech, 'Take photo').click();
}

async function approveWasher(tech: Page, orderId: string) {
  await tech.getByRole('region', { name: 'Voice note' }).getByRole('button').first().click();
  await tech.getByLabel('Field note').fill(washer.note);
  await button(tech, 'Done').click();
  await tech.getByLabel('Choose device photo').setInputFiles('public' + washer.file);
  await tech.getByRole('link', { name: /Check photo|Fill card manually/ }).click();
  await button(tech, 'Fill card manually').click();
  const form = tech.getByRole('dialog');
  await form.getByLabel('Model', { exact: true }).fill(card.equipment!);
  await form.getByLabel('Serial number').fill(card.serialNumber!);
  await form.getByLabel('Symptom').fill(card.symptom!);
  await button(tech, 'Save card on this device').click();
  await tech.getByRole('link', { name: /Review what leaves/ }).click();
  await tech.getByText('Choose grid area', { exact: true }).click();
  await button(tech, 'left').click();
  await button(tech, 'Check masked export').click();
  await tech.getByRole('link', { name: 'Continue to approval' }).click();
  await button(tech, new RegExp(orderId)).click();
  await tech.getByText(/I checked the masked photo/).click();
  await button(tech, /Approve & get decision/i).click();
  await expect(tech).toHaveURL(/#\/tech\/decision$/);
  await expect(tech.getByText('FA-201', { exact: true })).toBeVisible();
  await expect(tech.getByRole('link', { name: /WV-7 service manual.*14/ })).toHaveAttribute('href', /#page=14$/);
  await expect(tech.getByText(washer.expectedDecision.citation!.quote!, { exact: false }).first()).toBeVisible();
}

test.skip(!hasFirestoreEmulators, 'Requires the Firestore and Auth emulators.');
test('a new washer job goes through dispatch, approval and network reply to payment', async ({ browser }, info) => {
  test.setTimeout(120_000);
  const network = await firestoreDevice(browser);
  const tech = await firestoreDevice(browser, info.repeatEachIndex % 2 ? 1440 : 390);
  tech.setDefaultTimeout(8000);
  network.setDefaultTimeout(8000);
  try {
    await tech.context().addInitScript(() => delete (globalThis as { LanguageModel?: unknown }).LanguageModel);
    const sandbox = await pair(network, tech);
    await createJob(tech);
    const orderId = await planVisit(network, sandbox);
    await approveWasher(tech, orderId);
    const id = new URL(tech.url()).searchParams.get('case')!;
    await network.getByRole('link', { name: /^Cases & claims/ }).click();
    await button(network, /^All\b/).click();
    await network.getByRole('searchbox').fill(card.serialNumber!);
    await network.getByRole('table').getByRole('link', { name: /WV-7/ }).click();
    expect(new URL(network.url()).searchParams.get('case')).toBe(id);
    await expect(network.getByRole('heading', { level: 1 })).toContainText('WV-7');
    await network.getByRole('textbox', { name: /^Reply to / }).fill(reply);
    await button(network, /Send reply/).click();
    await tech.getByRole('navigation', { name: 'Technician' }).getByRole('link', { name: /^Messages/ }).click();
    await expect(tech.getByText(reply, { exact: true })).toBeVisible();
    await tech.getByRole('link', { name: 'Today', exact: true }).click();
    await button(tech, /WV-7.*Ari Sample/).click();
    await expect(tech.getByRole('heading', { name: card.equipment! })).toBeVisible();
    await button(tech, 'Take payment').click();
    await tech.getByRole('radio', { name: 'Card', exact: true }).check({ force: true });
    await button(tech, 'Mark paid').click();
    await button(tech, 'Customer history').click();
    await expect(tech.getByText(/Velqorvex WV-7.*Paid · Card · €45.00/)).toBeVisible();

    await tech.goto('/?sandbox=' + sandbox + '&case=C-2288#/tech/decision');
    await expect(tech.getByText(/No Brevaro authorization|Ask the network to review this case/).first()).toBeVisible();
    await expect(tech.getByText('FA-208', { exact: true })).toHaveCount(0);
    await tech.goto('/?sandbox=' + sandbox + '&case=C-2290#/tech/decision');
    await expect(tech.getByText('Collect missing evidence', { exact: true })).toBeVisible();
    await expect(tech.locator('figure').filter({ hasText: 'Halvorn pump warranty terms' })).toContainText('A legible serial number is required for any claim.');
  } catch (error) {
    for (const [name, page] of Object.entries({ tech, network })) {
      await info.attach(name, { body: await page.locator('body').innerText(), contentType: 'text/plain' });
    }
    throw error;
  } finally {
    await Promise.all([network.context().close(), tech.context().close()]);
  }
});
