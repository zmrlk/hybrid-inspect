import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFileSync, statSync } from 'node:fs';
import type { CollectionName, DocOf } from '../../../../../src/data/repository';
import type { ServiceDecision } from '../../../../../src/domain';

interface Example {
  WorkOrder: DocOf<'workOrders'>[];
  SharedCase: DocOf<'cases'>[];
  Technician: DocOf<'technicians'>[];
  Visit: DocOf<'visits'>[];
  DocLibraryEntry: DocOf<'docLibrary'>[];
  FieldAction: DocOf<'fieldActions'>[];
  StopRule: DocOf<'stopRules'>[];
}
function fixture<T>(name: string): T {
  return JSON.parse(readFileSync('contracts/examples/' + name + '.json', 'utf8')) as T;
}
const example = fixture<Example>('case-1-heat-pump-fix-on-site');
const stopped = fixture<Example>('case-3-industrial-pump-stop');
const otherKinds = fixture<{ ServiceDecision: ServiceDecision[] }>('decisions-other-kinds');
const exampleHeat = example.SharedCase[0];
const heat = { ...exampleHeat, id: 'C-2284', payload: { ...exampleHeat.payload,
  card: { ...exampleHeat.payload.card, equipment: 'Tavmelby AW-9' } } };
const decision = { ...heat.decision!, origin: 'demo_fixture' as const, ms: 0, bytesSent: 0,
  partsAvailability: [{ partNumber: 'AW9-HC-01', name: 'Drain heater cable', inVan: 1, inWarehouse: 8 }] };
const approve = (page: Page) => page.getByRole('checkbox', { name: decision.safetyFirst[0], exact: true });
const approvedSafety = example.FieldAction.find(a => a.id === decision.fieldActionId)!.safety;
const steps = (page: Page) => page.getByRole('checkbox', { name: decision.steps[0], exact: true });

async function confirmSafety(page: Page) {
  for (const item of approvedSafety) {
    await expect(steps(page)).toHaveCount(0);
    await page.getByText(item, { exact: true }).click();
  }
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
  await expect(approve(page)).toBeEnabled();
});

test('reveals only the approved procedure and closes it when its source or authorization changes', async ({ page }) => {
  await expect(page.getByText('Demo fixture', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /AW-9 service manual.*p\. 14/ })).toHaveAttribute('href', /aw9-service-manual\.pdf#page=14$/);
  await expect(steps(page)).toHaveCount(0);
  await confirmSafety(page);
  await steps(page).press('Space');
  const next = page.getByRole('checkbox', { name: decision.steps[1], exact: true });
  await expect(next).toBeEnabled();
  await approve(page).press('Space');
  await expect(steps(page)).toHaveCount(0);
  await page.getByText(approvedSafety[0], { exact: true }).click();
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
  await put(page, 'cases', { ...heat, decision: { ...decision, summary: 'Manual not attached: auxiliary guide. Retained repair decision.', stopRuleIds: ['active_stop_rule'] } });
  await expect(page.getByText(/auxiliary guide/)).toHaveCount(0);
  await expect(approve(page)).toBeEnabled();
});

test('a new hazard on the work order closes an already revealed procedure', async ({ page }) => {
  await confirmSafety(page);
  await put(page, 'workOrders', { ...example.WorkOrder[0], id: heat.workOrderId!, reportedSymptom: 'Safety switch bypass' });
  await expect(page.getByRole('alert').getByText('Stop work on site')).toBeVisible();
  await expect(steps(page)).toHaveCount(0);
  await expect(page.getByText('Manual', { exact: true }).first()).toBeVisible();
});

test('rebuilds legacy STOP citations from the matched rule on screen', async ({ page }) => {
  const record = stopped.SharedCase[0];
  const old = record.decision!;
  const unrelated = { ...old.docAnswer.citations[0], quote: 'Legacy model citation' };
  await put(page, 'cases', { ...record, id: heat.id, technicianId: heat.technicianId,
    decision: { ...old, kind: 'stop', stopRuleIds: [], summary: 'Obsolete instruction', safetyFirst: ['Obsolete safety'], docAnswer: { ...old.docAnswer, citations: [unrelated] } } });
  await expect(page.getByRole('region', { name: /STOP · RULE/ })).toBeVisible();
  await expect(page.getByText(stopped.StopRule[0].source.quote, { exact: false })).toBeVisible();
  await expect(page.getByText(unrelated.quote, { exact: false })).toHaveCount(0);
  await expect(page.getByText(/Obsolete (instruction|safety)|HX-IMP-850/)).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText(stopped.StopRule[0].message);
});

test('retains only a stored rule ID from this pack when its original error code is unavailable', async ({ page }) => {
  const record = stopped.SharedCase[0];
  const rule = stopped.StopRule[0];
  await put(page, 'cases', { ...record, id: heat.id, technicianId: heat.technicianId,
    payload: { ...record.payload, card: { ...record.payload.card, symptom: 'Ordinary noise', severity: 'LOW' } },
    decision: { ...record.decision!, kind: 'stop', stopRuleIds: ['foreign', rule.id], summary: 'Stale instruction' } });
  await expect(page.getByRole('alert')).toContainText(rule.message);
  await expect(page.getByText(rule.source.quote, { exact: false })).toBeVisible();
  await expect(page.getByText('Stale instruction', { exact: true })).toHaveCount(0);
});

interface DemoCase {
  id: string;
  expected: { card?: DocOf<'cases'>['payload']['card']; stopRuleIds?: string[] };
  expectedCard?: DocOf<'cases'>['payload']['card'];
  expectedDecision?: { stopRuleIds: string[] };
}
for (const [family, data] of [
  ['heat-pump', example], ['halvorn', stopped], ['espresso', fixture<Example>('case-2-espresso-fix-on-site')],
] as const) {
  const cases = JSON.parse(readFileSync(`public/demo/${family}/cases.json`, 'utf8')) as DemoCase[];
  for (const sample of cases) {
    test(`restores the rule verdict for demo ${sample.id}`, async ({ page }) => {
      const record = data.SharedCase[0];
      const expectedIds = sample.expectedDecision?.stopRuleIds ?? sample.expected.stopRuleIds ?? [];
      const old = { ...record.decision!, kind: 'stop' as const, stopRuleIds: ['obsolete'], summary: 'Obsolete instruction' };
      const card = sample.expectedCard ?? sample.expected.card!;
      await put(page, 'workOrders', { ...data.WorkOrder[0], reportedSymptom: card.symptom ?? 'Routine inspection' });
      await put(page, 'cases', { ...record, id: heat.id, technicianId: heat.technicianId, decision: old,
        payload: { ...record.payload, card } });
      if (expectedIds.length) {
        const rule = data.StopRule.find(rule => rule.id === expectedIds[0]);
        const packs = JSON.parse(readFileSync('src/rules/stop-rules.json', 'utf8')) as { packs: { rules: Example['StopRule'] }[] };
        const instruction = rule?.message ?? packs.packs.flatMap(pack => pack.rules).find(rule => rule.id === expectedIds[0])!.message;
        await expect(page.getByRole('alert')).toContainText(instruction);
      } else {
        await expect(page.getByText('No current stop rule confirms the stored decision. Ask the network to review this case.', { exact: true }).first()).toBeVisible();
        await expect(page.getByRole('region', { name: /STOP · RULE/ })).toHaveCount(0);
      }
      await expect(page.getByText(old.summary, { exact: true })).toHaveCount(0);
    });
  }
}

test('manual, log and chat retain the active case', async ({ page }) => {
  await page.getByRole('tab', { name: 'Manual' }).click();
  await expect(page.locator('blockquote').filter({ hasText: decision.warranty.quote! })).toBeVisible();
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

test('legacy catalog records show their titles when a display code is absent', async ({ page }) => {
  const action = { ...example.FieldAction.find(a => a.id === decision.fieldActionId)! };
  await expect(page.getByText('FA-104', { exact: true })).toBeVisible();
  delete action.displayCode;
  await put(page, 'fieldActions', action);
  await expect(page.getByText('FA-104', { exact: true })).toHaveCount(0);
  await expect(page.getByText(action.title, { exact: true })).toBeVisible();
  await expect(page.getByText(action.id, { exact: true })).toHaveCount(0);

  await page.goto('/?case=C-2291#/tech/decision');
  await expect(page.getByRole('region', { name: 'STOP · RULE SR-04' })).toBeVisible();
  const rule = { ...stopped.StopRule.find(r => r.id === stopped.SharedCase[0].decision!.stopRuleIds[0])! };
  delete rule.displayCode;
  await put(page, 'stopRules', rule);
  await expect(page.getByRole('region', { name: 'STOP · ' + rule.title.toUpperCase() })).toBeVisible();
  await expect(page.getByRole('alert')).not.toContainText(rule.id);
});

test('keeps another technician’s approved case private', async ({ page }) => {
  await page.goto('/?case=case_ip_0003#/tech/decision');
  await expect(page.getByRole('heading', { name: 'Decision', level: 1 })).toBeAttached();
  await put(page, 'cases', stopped.SharedCase[0]);
  await expect(page.getByText('Case unavailable', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: /STOP · RULE/ })).toHaveCount(0);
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
  await page.getByText('Parts needed', { exact: true }).click();
  await page.getByRole('button', { name: 'Save: Parts needed' }).click();
  await expect(page).toHaveURL(/case=C-2284#\/tech\/close$/);
  await page.goto('/?case=C-2284#/tech/decision');
  await expect(page.getByRole('radio', { name: 'Parts needed' })).toBeChecked();
});

test('saves an escalation and opens Close after a fixed outcome', async ({ page }) => {
  await page.getByText('Escalate', { exact: true }).click();
  await page.getByRole('button', { name: 'Save: Escalate' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Visit outcome saved' })).toBeVisible();
  await expect(page).toHaveURL(/#\/tech\/decision$/);
  await page.getByRole('radio', { name: 'Fixed', exact: true }).press('Space');
  await page.getByRole('button', { name: 'Save: Fixed on first visit' }).click();
  await expect(page).toHaveURL(/case=C-2284#\/tech\/close$/);
});

test('shows the five decisions and sends the STOP reason with the request', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const other of otherKinds.ServiceDecision) {
    const model = other.kind === 'collect_evidence' ? 'HX-450' : 'HX-1200';
    const quote = 'A legible serial number is required for any claim.';
    const checked = other.kind === 'collect_evidence' ? {
      ...other, warranty: { ...other.warranty, quote }, docAnswer: { ...other.docAnswer, citations: other.docAnswer.citations.map(c => ({ ...c, quote })) },
    } : other;
    await put(page, 'workOrders', { ...stopped.WorkOrder[0], reportedSymptom: other.docAnswer.question });
    await put(page, 'cases', {
      ...stopped.SharedCase[0], id: heat.id, technicianId: heat.technicianId,
      payload: { ...stopped.SharedCase[0].payload, card: { ...stopped.SharedCase[0].payload.card,
        equipment: 'Halvorn ' + model + ' industrial pump', serialNumber: null, symptom: other.docAnswer.question },
        device: { model, serialNumber: null } },
      decision: { ...checked, origin: 'demo_fixture' },
    });
    const summary = other.kind === 'file_warranty_claim' ? 'File a warranty claim. Warranty: COVERED (p. 1): ' + checked.warranty.quote
      : other.kind === 'collect_evidence' ? 'Collect: nameplate photo, failed part kept. Warranty: INSUFFICIENT_EVIDENCE (p. 2): ' + quote
      : 'Ask the network to review this case.';
    await expect(page.getByText(summary, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(other.summary, { exact: true })).toHaveCount(0);
    await expect(steps(page)).toHaveCount(0);
    await capture(page, info, other.kind + '-390');
  }

  const stopCase = stopped.SharedCase[0];
  await put(page, 'cases', { ...stopCase, id: heat.id, technicianId: heat.technicianId,
    decision: { ...stopCase.decision!, origin: 'demo_fixture' } });
  await expect(page.getByRole('region', { name: /STOP · RULE/ })).toBeVisible();
  await expect(page.getByText(/Warehouse 3/)).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText(stopped.StopRule[0].message);
  await expect(page.getByRole('img', { name: 'Approved export' })).toHaveCount(0);
  const send = page.getByRole('button', { name: 'Send STOP claim' });
  const sent = page.evaluate(() => new Promise(resolve => {
    const channel = new BroadcastChannel('redactbay-demo:local');
    channel.onmessage = ({ data }) => {
      if (data.c === 'messages') { channel.close(); resolve(data.doc); }
    };
  }));
  await send.click();
  await expect(page.getByText('Review requested')).toBeVisible();
  await expect(send).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Ask network' })).toHaveAttribute('href', '#/tech/messages');
  expect(await sent).toMatchObject({ caseId: heat.id, from: { id: heat.technicianId }, kind: 'info_request', text: expect.stringContaining(stopped.StopRule[0].message) });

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

async function viewport(page: Page, width: number) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
}

async function checkAccessibility(page: Page) {
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations.map(v => v.id)).toEqual([]);
}

for (const width of [390, 1440]) {
  test('decision and missing authorization fit at ' + width, async ({ page }, info) => {
    await viewport(page, width);
    const firstCheck = approve(page);
    const save = page.getByRole('button', { name: 'Save: Fixed on first visit' });
    await expect(page.getByRole('region', { name: 'FIX ON SITE · COVERED', exact: true })).toBeVisible();
    await expect(page.getByText('4 steps', { exact: true })).toBeVisible();
    await expect(steps(page)).toHaveCount(0);
    await firstCheck.click({ position: { x: 4, y: 4 } });
    await expect(firstCheck).toBeChecked();
    await expect(steps(page)).toBeEnabled();
    await expect(save).toBeEnabled();
    if (width === 390) {
      for (const control of [firstCheck, save, page.getByText('Parts needed', { exact: true }), page.getByRole('tab', { name: 'Steps' })]) {
        const bounds = await control.boundingBox();
        expect(bounds?.width).toBeGreaterThanOrEqual(56);
        expect(bounds?.height).toBeGreaterThanOrEqual(56);
      }
      await expect(save).toHaveCSS('transition-duration', '0s');
    }
    await capture(page, info, 'T05-' + width);
    await checkAccessibility(page);

    const tech = example.Technician.find(t => t.id === heat.technicianId)!;
    await put(page, 'technicians', { ...tech, authorizations: [] });
    await put(page, 'cases', { ...heat, payload: { ...heat.payload,
      device: { ...heat.payload.device, serialNumber: 'AW9-' + 'X'.repeat(60) } }, decision });
    await expect(approve(page)).toHaveCount(0);
    await expect(page.getByText('Ask the network to review this case.', { exact: true }).first()).toBeVisible();
    await capture(page, info, 'authorization-' + width);
  });

  test('stop fits at ' + width, async ({ page }, info) => {
    await viewport(page, width);
    await page.goto('/?case=C-2291#/tech/decision');
    await expect(page.getByRole('region', { name: /STOP · RULE/ })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Claim evidence' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send STOP claim' })).toBeEnabled();
    await expect(page.getByRole('link', { name: 'Ask network' })).toHaveAttribute('href', '#/tech/messages');
    const handoff = page.getByRole('region', { name: 'Approved export' });
    await expect(handoff).toContainText('To: Halvorn Warranty Desk');
    const jpegBytes = statSync('src/data/memory/seed/images/C-2291.jpg').size;
    await expect(handoff).toContainText(`Approved JPEG · ${Math.ceil(jpegBytes / 1000)} KB`);
    await expect(handoff.getByRole('img')).toHaveJSProperty('complete', true);
    expect(await handoff.getByRole('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(page.getByText('Van 0 · Warehouse 2')).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Repair steps' })).toHaveCount(0);
    await capture(page, info, 'T06-' + width);
    await checkAccessibility(page);
  });
}
