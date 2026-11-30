import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createAppContext, localSandbox } from '../../../../../src/app/context.svelte';
import type { ActiveCaseDraft } from '../../../../../src/domain';
import { createJob } from '../../../../../src/screens/tech/job/jobs';
import { updateDirectory } from '../../../../../src/screens/tech/customers/directory';
import { ownCaseContext } from '../../../../../src/screens/tech/approve/ownCase';
import { catalogReplies } from '../../../../../src/screens/network/case/catalogReplies';
import { fakeIndexedDb } from '../../../drafts/fakeIndexedDb';

const device = { id: 'local_device_washer', model: 'WV-7', serialNumber: 'WV7-25-04417', warrantyUntil: null };
const customer = { id: 'customer', name: 'Alba Sample', address: 'Grove 18', email: 'alba@example.invalid',
  phone: '555-0179', notes: null, deviceIds: [device.id], history: [] };
const draft: ActiveCaseDraft = {
  id: 'own_case', deviceId: device.id, workOrderId: null, visitId: null, rawPhoto: null, maskedExport: null,
  note: '', masks: [], review: null, site: null, startedAt: '2026-11-29T12:00:00Z', updatedAt: '2026-11-29T12:00:00Z',
  card: { equipment: device.model, serialNumber: device.serialNumber, symptom: 'E21', workDone: null, nextStep: null, severity: null },
};

beforeEach(() => vi.stubGlobal('indexedDB', fakeIndexedDb()));
afterEach(() => vi.unstubAllGlobals());

async function setup(fault = 'E21') {
  const app = createAppContext(localSandbox());
  app.session.setRole('tech_owner');
  await updateDirectory(app, () => createJob({ customers: [customer], devices: [device] }, {
    customerId: customer.id, device: device.model, deviceId: device.id, kind: 'work_order', scheduledAt: '', fault,
  }, { case: draft.id, job: 'job_1' }, new Date(draft.startedAt)));
  return app;
}

it.each(['Alba', 'Sample', customer.phone, customer.email, customer.address])('rejects a local contact in the exported card (%s)', async contact => {
  const app = await setup();
  await expect(ownCaseContext(app, { ...draft, card: { ...draft.card, symptom: 'Report from ' + contact } })).rejects.toThrow();
});

it('retains a stop from the private job report and offers only its verified manual citation to the network', async () => {
  const app = await setup('Alba Sample reported E51');
  const context = await ownCaseContext(app, draft);
  expect(context?.decision).toMatchObject({ kind: 'stop', steps: [], fieldActionId: null });
  expect(JSON.stringify(context?.decision)).not.toContain(customer.name);
  const record = (await app.repo.list('cases'))[0];
  const text = readFileSync('public/demo/washer/wv7-service-manual.txt', 'utf8');
  vi.stubGlobal('fetch', vi.fn(async () => new Response(text)));
  const choices = await catalogReplies(app.repo, { ...record, visitId: null, workOrderId: null, deviceId: device.id,
    decision: context!.decision, payload: { ...record.payload, site: null, card: draft.card, device: { model: device.model, serialNumber: device.serialNumber } } });
  expect(choices).toHaveLength(1);
  expect(choices[0]).toMatchObject({ id: 'stop', text: expect.stringMatching(/STOP[\s\S]*p\. \d+/) });
});

it('opens the job for a device case with the fault from the approved card', async () => {
  const app = createAppContext(localSandbox());
  app.session.setRole('tech_owner');
  await updateDirectory(app, () => ({ customers: [customer], devices: [device], jobs: [] }));
  await ownCaseContext(app, draft);
  const { loadDirectory } = await import('../../../../../src/screens/tech/customers/directory');
  const jobs = (await loadDirectory(app)).jobs ?? [];
  expect(jobs).toEqual([expect.objectContaining({ caseId: draft.id, deviceId: device.id, fault: 'E21' })]);
});
