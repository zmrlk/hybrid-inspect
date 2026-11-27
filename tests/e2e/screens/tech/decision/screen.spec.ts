import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import type { CollectionName, DocOf } from '../../../../../src/data/repository';
import type { ServiceDecision } from '../../../../../src/domain';

interface Example {
  SharedCase: DocOf<'cases'>[];
  Technician: DocOf<'technicians'>[];
  Visit: DocOf<'visits'>[];
  DocLibraryEntry: DocOf<'docLibrary'>[];
}
function fixture<T>(name: string): T {
  return JSON.parse(readFileSync('contracts/examples/' + name + '.json', 'utf8')) as T;
}
const example = fixture<Example>('case-1-heat-pump-fix-on-site');
const stopped = fixture<Example>('case-3-industrial-pump-stop');
const otherKinds = fixture<{ ServiceDecision: ServiceDecision[] }>('decisions-other-kinds');
const heat = example.SharedCase[0];
const decision = { ...heat.decision!, origin: 'demo_fixture' as const };
const approve = (page: Page) => page.getByRole('button', { name: 'Confirm conditions and view steps' });
const steps = (page: Page) => page.getByRole('heading', { name: 'Approved steps' });

async function put<C extends CollectionName>(page: Page, collection: C, doc: DocOf<C>) {
  await page.evaluate(({ collection, doc }) => {
    const id = sessionStorage.getItem('redactbay.decision.walkthrough');
    const channel = new BroadcastChannel('redactbay-demo:' + id);
    channel.postMessage({ t: 'put', c: collection, doc });
    channel.close();
  }, { collection, doc });
}

async function screenshot(page: Page, state: string) {
  const filename = state + '-' + page.viewportSize()!.width + '.png';
  const path = test.info().outputPath(filename);
  await page.screenshot({ path, fullPage: true });
  await test.info().attach(filename, { path, contentType: 'image/png' });
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-28T12:00:00Z'));
  await page.goto('/#/tech/decision');
  await expect(approve(page)).toBeEnabled();
});

test('reveals only the approved procedure and closes it when its source or authorization changes', async ({ page }) => {
  await expect(page.getByText('Demo fixture', { exact: true })).toBeVisible();
  await expect(page.getByText(/AW-9 service manual · PDF page 14/)).toBeVisible();
  await expect(steps(page)).toHaveCount(0);
  await approve(page).click();
  await expect(page.getByText(decision.steps[0], { exact: true })).toBeVisible();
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
});

test('requires fresh confirmation after reconnecting', async ({ page, context }) => {
  await put(page, 'cases', { ...heat, decision: { ...decision, origin: 'on_device' } });
  await context.setOffline(true);
  await expect(approve(page)).toBeDisabled();
  await context.setOffline(false);
  await expect(page.getByText('Offline decision', { exact: true })).toBeVisible();
  await expect(steps(page)).toHaveCount(0);
  await approve(page).click();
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
  await page.getByText('Record outcome', { exact: true }).click();
  await page.getByLabel('parts needed', { exact: true }).check();
  await page.getByRole('button', { name: 'Save visit outcome' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Visit outcome saved' })).toBeVisible();
  await page.goto('/#/tech/messages');
  await page.goto('/#/tech/decision');
  await expect(page.getByText('parts needed', { exact: true }).filter({ visible: true })).toBeVisible();
});

for (const width of [390, 1440]) {
  test.describe('Layout ' + width, () => {
    test.use({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });

    test('shows the decision, a safe handoff and a readable error at this width', async ({ page }) => {
      const longCase = { ...heat, payload: { ...heat.payload, card: { ...heat.payload.card, equipment: 'Aurel AW-9 outdoor unit with extended service enclosure and auxiliary heat exchanger' } } };
      await put(page, 'cases', { ...longCase, decision });
      await expect(page.getByText(/extended service enclosure/)).toBeVisible();
      await expect(approve(page)).toBeInViewport({ ratio: 1 });
      await screenshot(page, 'repair');
      const { violations } = await new AxeBuilder({ page }).include('.decision').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(violations.map(v => v.id)).toEqual([]);

      for (const other of otherKinds.ServiceDecision) {
        await put(page, 'cases', { ...longCase, decision: { ...other, origin: 'demo_fixture' } });
        await expect(page.getByText(other.summary, { exact: true })).toBeVisible();
        await expect(steps(page)).toHaveCount(0);
        await screenshot(page, other.kind);
      }

      const stop = stopped.SharedCase[0].decision!;
      await put(page, 'cases', { ...longCase, decision: { ...stop, origin: 'demo_fixture' } });
      await expect(page.getByRole('heading', { name: 'Stop work on site' })).toBeVisible();
      await expect(page.getByText('Warehouse · 3')).toBeVisible();
      const ask = page.getByRole('button', { name: 'Ask the service network' });
      await expect(ask).toBeInViewport({ ratio: 1 });
      await screenshot(page, 'stop');
      const sent = page.evaluate(() => new Promise(resolve => {
        const channel = new BroadcastChannel('redactbay-demo:' + sessionStorage.getItem('redactbay.decision.walkthrough'));
        channel.onmessage = ({ data }) => {
          if (data.c === 'messages') { channel.close(); resolve(data.doc); }
        };
      }));
      await ask.click();
      await expect(page.getByText('Review requested')).toBeVisible();
      expect(await sent).toMatchObject({ caseId: heat.id, from: { id: heat.technicianId }, kind: 'info_request' });

      await put(page, 'cases', { ...longCase, decision: { ...decision, docAnswer: { ...decision.docAnswer, citations: [] } } });
      await expect(page.getByText('Repair steps locked')).toBeVisible();
      await expect(approve(page)).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await screenshot(page, 'missing-source');
    });
  });
}
