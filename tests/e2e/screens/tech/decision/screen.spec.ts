import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { CollectionName, DocOf } from '../../../../../src/data/repository';
import type { ServiceDecision } from '../../../../../src/domain';

interface Example {
  SharedCase: DocOf<'cases'>[];
  Technician: DocOf<'technicians'>[];
  Visit: DocOf<'visits'>[];
  DocLibraryEntry: DocOf<'docLibrary'>[];
  FieldAction: DocOf<'fieldActions'>[];
  WarrantyClaim: DocOf<'claims'>[];
}
function fixture<T>(name: string): T {
  return JSON.parse(readFileSync('contracts/examples/' + name + '.json', 'utf8')) as T;
}
const example = fixture<Example>('case-1-heat-pump-fix-on-site');
const stopped = fixture<Example>('case-3-industrial-pump-stop');
const otherKinds = fixture<{ ServiceDecision: ServiceDecision[] }>('decisions-other-kinds');
const exampleHeat = example.SharedCase[0];
const heat = { ...exampleHeat, id: 'C-2284', payload: { ...exampleHeat.payload,
  card: { ...exampleHeat.payload.card, equipment: 'Aurel AW-9' } } };
const decision = { ...heat.decision!, origin: 'demo_fixture' as const, ms: 0, bytesSent: 0,
  partsAvailability: [{ partNumber: 'AW9-HC-01', name: 'Drain heater cable', inVan: 1, inWarehouse: 8 }] };
const approve = (page: Page) => page.getByRole('checkbox', { name: decision.safetyFirst[0], exact: true });
const second = (page: Page) => page.getByRole('checkbox', { name: decision.safetyFirst[1], exact: true });
const steps = (page: Page) => page.getByRole('checkbox', { name: decision.steps[0], exact: true });

async function confirmSafety(page: Page) {
  await approve(page).check();
  await expect(steps(page)).toHaveCount(0);
  await second(page).check();
  await expect(steps(page)).toBeEnabled();
}

async function put<C extends CollectionName>(page: Page, collection: C, doc: DocOf<C>) {
  await page.evaluate(({ collection, doc }) => {
    const channel = new BroadcastChannel('redactbay-demo:local');
    channel.postMessage({ t: 'put', c: collection, doc });
    channel.close();
  }, { collection, doc });
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-28T12:00:00Z'));
  await page.goto('/?case=C-2284#/tech/decision');
  await expect(page.getByRole('heading', { name: 'Decision', level: 1 })).toBeAttached();
  await put(page, 'cases', { ...heat, decision });
  await expect(approve(page)).toBeEnabled();
});

test('reveals only the approved procedure and closes it when its source or authorization changes', async ({ page }) => {
  await expect(page.getByText('Demo fixture', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /AW-9 service manual.*p\. 14/ })).toHaveAttribute('href', /aw9-service-manual\.pdf#page=14$/);
  await expect(steps(page)).toHaveCount(0);
  await confirmSafety(page);
  await steps(page).check();
  const next = page.getByRole('checkbox', { name: decision.steps[1], exact: true });
  await expect(next).toBeEnabled();
  await second(page).uncheck();
  await expect(steps(page)).toHaveCount(0);
  await second(page).check();
  await expect(steps(page)).not.toBeChecked();
  await expect(next).toBeDisabled();
  const action = example.FieldAction.find(a => a.id === decision.fieldActionId)!;
  await put(page, 'fieldActions', { ...action, approvedBy: null });
  await expect(page.getByText('Engineer approval is missing or withdrawn.')).toBeVisible();
  await expect(steps(page)).toHaveCount(0);
  await put(page, 'fieldActions', { ...action, packId: 'other_pack' });
  await expect(page.getByText('No matching catalogue action for this device.')).toBeVisible();
  await put(page, 'fieldActions', action);
  await expect(approve(page)).toBeEnabled();
  const doc = example.DocLibraryEntry.find(d => d.id === decision.docAnswer.citations[0].docId)!;
  await put(page, 'docLibrary', { ...doc, status: 'retired' });
  await expect(page.getByText(/verified manufacturer citation.*missing/)).toBeVisible();
  await expect(steps(page)).toHaveCount(0);
  await put(page, 'docLibrary', doc);
  await expect(approve(page)).toBeEnabled();
  const tech = example.Technician.find(t => t.id === heat.technicianId)!;
  await put(page, 'technicians', { ...tech, authorizations: tech.authorizations.map(a => ({ ...a, validUntil: '2026-11-27' })) });
  await expect(page.getByText(/authorization.*expired on 2026-11-27/)).toBeVisible();
  await expect(approve(page)).toHaveCount(0);
  await put(page, 'technicians', tech);
  await expect(approve(page)).toBeEnabled();
  await put(page, 'cases', { ...heat, decision: { ...decision, stopRuleIds: ['active_stop_rule'] } });
  await expect(page.getByRole('alert')).toContainText('A stop rule applies to this case.');
  await expect(approve(page)).toHaveCount(0);
  await expect(steps(page)).toHaveCount(0);
});

test('manual, log and chat retain the active case', async ({ page }) => {
  await page.getByRole('tab', { name: 'Manual' }).click();
  await expect(page.getByText(decision.warranty.quote!, { exact: false })).toBeVisible();
  await page.getByRole('tab', { name: 'Log' }).click();
  await expect(page.getByRole('link', { name: 'Open Laptop' })).toHaveAttribute('href', '#/tech/device');
  await put(page, 'messages', {
    id: 'review_reply', caseId: heat.id, from: { role: 'net_coordinator', id: 'support' },
    text: 'Procedure confirmed for this unit.', kind: 'text', at: '2028-11-28T10:00:00Z', draftOrigin: null,
  });
  await page.getByRole('tab', { name: 'Chat' }).click();
  await expect(page.getByText('Procedure confirmed for this unit.', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Reply' })).toHaveAttribute('href', '#/tech/messages');
  await page.getByRole('tab', { name: 'Steps' }).click();
  await expect(steps(page)).toHaveCount(0);
});

test('keeps another technician’s approved case private', async ({ page }) => {
  await page.goto('/?case=case_ip_0003#/tech/decision');
  await expect(page.getByRole('heading', { name: 'Decision', level: 1 })).toBeAttached();
  await put(page, 'cases', stopped.SharedCase[0]);
  await expect(page.getByText('Case unavailable', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: /STOP · Rule/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ask network' })).toHaveCount(0);
});

test('requires fresh confirmation after reconnecting', async ({ page, context }) => {
  await put(page, 'cases', { ...heat, decision: { ...decision, origin: 'on_device' } });
  await context.setOffline(true);
  await expect(approve(page)).toBeDisabled();
  await context.setOffline(false);
  await expect(page.getByText('Offline decision', { exact: true })).toBeVisible();
  await expect(steps(page)).toHaveCount(0);
  await confirmSafety(page);
  await expect(steps(page)).toBeVisible();
  await context.setOffline(true);
  await expect(steps(page)).toHaveCount(0);
  await context.setOffline(false);
  await expect(approve(page)).toBeEnabled();
  await expect(steps(page)).toHaveCount(0);
});

test('persists the selected outcome for an open visit', async ({ page }) => {
  const visit = example.Visit.find(v => v.id === heat.visitId)!;
  await put(page, 'visits', { ...visit, status: 'on_site', outcome: null, completedAt: null });
  await page.getByRole('radio', { name: 'Parts needed' }).check();
  await page.getByRole('button', { name: 'Save: Parts needed' }).click();
  await expect(page).toHaveURL(/case=C-2284#\/tech\/close$/);
  await page.goto('/?case=C-2284#/tech/decision');
  await expect(page.getByRole('radio', { name: 'Parts needed' })).toBeChecked();
});

test('shows the five decisions and sends the STOP reason with the request', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const other of otherKinds.ServiceDecision) {
    const model = other.kind === 'collect_evidence' ? 'HX-450' : 'HX-1200';
    await put(page, 'cases', {
      ...stopped.SharedCase[0], id: heat.id, technicianId: heat.technicianId,
      payload: { ...stopped.SharedCase[0].payload, card: { ...stopped.SharedCase[0].payload.card,
        equipment: 'Halvorn ' + model + ' industrial pump', serialNumber: null, symptom: other.docAnswer.question },
        device: { model, serialNumber: null } },
      decision: { ...other, origin: 'demo_fixture' },
    });
    await expect(page.getByText(other.summary, { exact: true })).toBeVisible();
    await expect(steps(page)).toHaveCount(0);
    await capture(page, info, other.kind + '-390');
  }

  const stopCase = stopped.SharedCase[0];
  await put(page, 'cases', { ...stopCase, id: heat.id, technicianId: heat.technicianId,
    decision: { ...stopCase.decision!, origin: 'demo_fixture' } });
  await expect(page.getByRole('region', { name: /STOP · Rule/ })).toBeVisible();
  await expect(page.getByText(/Warehouse · 3/)).toBeVisible();
  await expect(page.getByText(stopCase.decision!.safetyFirst[0], { exact: true })).toBeVisible();
  const ask = page.getByRole('button', { name: 'Ask network' });
  const sent = page.evaluate(() => new Promise(resolve => {
    const channel = new BroadcastChannel('redactbay-demo:local');
    channel.onmessage = ({ data }) => {
      if (data.c === 'messages') { channel.close(); resolve(data.doc); }
    };
  }));
  await ask.click();
  await expect(page.getByText('Review requested')).toBeVisible();
  expect(await sent).toMatchObject({ caseId: heat.id, from: { id: heat.technicianId }, kind: 'info_request', text: expect.stringContaining(stopCase.decision!.summary) });

});

async function capture(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const viewport = page.viewportSize()!;
  await page.screenshot({ path: info.outputPath(name + '-viewport.png'), animations: 'disabled' });
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: viewport.width, height });
  const screenshot = info.outputPath(name + '.png');
  await page.screenshot({ path: screenshot, fullPage: true, animations: 'disabled' });
  await info.attach(name, { path: screenshot, contentType: 'image/png' });
  await page.setViewportSize(viewport);
}

for (const width of [390, 1440]) {
  test('decision, stop and missing authorization fit at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const visit = example.Visit.find(v => v.id === heat.visitId)!;
    await put(page, 'visits', { ...visit, status: 'on_site', outcome: null, completedAt: null });
    await approve(page).check();
    await expect(page.getByRole('button', { name: 'Save: Fixed on first visit' })).toBeEnabled();
    await capture(page, info, 'T05-' + width);
    const scan = () => new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect((await scan()).violations.map(v => v.id)).toEqual([]);

    const tech = example.Technician.find(t => t.id === heat.technicianId)!;
    await put(page, 'technicians', { ...tech, authorizations: [] });
    await put(page, 'cases', { ...heat, payload: { ...heat.payload,
      device: { ...heat.payload.device, serialNumber: 'AW9-' + 'X'.repeat(60) } }, decision });
    await expect(approve(page)).toHaveCount(0);
    await expect(page.getByText('Review before repair')).toBeVisible();
    await capture(page, info, 'authorization-' + width);

    const examplePump = stopped.SharedCase[0];
    const pump = { ...examplePump, id: 'C-2291', payload: { ...examplePump.payload,
      card: { ...examplePump.payload.card, equipment: 'Halvorn HX-850' } } };
    await page.goto('/?case=' + pump.id + '#/tech/decision');
    await expect(page.getByRole('heading', { name: 'Decision', level: 1 })).toBeAttached();
    await put(page, 'cases', { ...pump, technicianId: heat.technicianId,
      decision: { ...pump.decision!, origin: 'demo_fixture', ms: 0, bytesSent: 0 } });
    await put(page, 'claims', { ...stopped.WarrantyClaim[0], caseIds: [pump.id], technicianId: heat.technicianId });
    await expect(page.getByRole('region', { name: /STOP · Rule/ })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Claim evidence' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ask network' })).toBeEnabled();
    await expect(page.getByRole('group', { name: 'Repair steps' })).toHaveCount(0);
    await capture(page, info, 'T06-' + width);
    expect((await scan()).violations.map(v => v.id)).toEqual([]);
  });
}
