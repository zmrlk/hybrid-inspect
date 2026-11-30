import { expect, it } from 'vitest';
import { localSandbox } from '../../../../../src/app/context.svelte';
import { packModels } from '../../../../../src/ai/identify/fault';
import { loadDirectory, updateDirectory } from '../../../../../src/screens/tech/customers/directory';
import { fillCaseSerial, fillDeviceSerial, saveDevice } from '../../../../../src/screens/tech/customers/devices';
import type { ActiveCaseDraft } from '../../../../../src/domain';
import type { DraftStore } from '../../../../../src/lib/drafts/activeCaseDraft';
import { createJob } from '../../../../../src/screens/tech/job/jobs';
import { fakeIndexedDb } from '../../../drafts/fakeIndexedDb';

it('registers a catalog washer manually, adds its serial later and links a job by device id', async () => {
  const { repo, demoId, uid } = localSandbox();
  const app = { repo, technicianId: 'tech_01', session: { demoId, uid, can: () => true } };
  const db = fakeIndexedDb();
  const washer = packModels(await repo.list('devicePacks')).find(row => row.model === 'WV-7')!;
  const [owner, other] = (await loadDirectory(app, db)).customers;
  const device = { id: 'local_device_1', model: washer.model, manufacturer: washer.pack.manufacturer,
    serialNumber: '', warrantyUntil: null, origin: 'manual' as const };
  await updateDirectory(app, directory => saveDevice(directory, owner.id, device), db);
  await updateDirectory(app, directory => saveDevice(directory, owner.id, { ...device, serialNumber: 'WV7-25-12345' }), db);
  const directory = await loadDirectory(app, db);
  expect(directory.devices.find(row => row.id === device.id)?.serialNumber).toBe('WV7-25-12345');
  expect(directory.customers[0].deviceIds.filter(id => id === device.id)).toHaveLength(1);
  const input = { customerId: owner.id, deviceId: device.id, device: '', kind: 'work_order' as const, fault: '', scheduledAt: '' };
  const ids = { job: 'job_1', case: 'case_1' };
  expect(createJob(directory, input, ids, new Date()).jobs?.at(-1)).toMatchObject({ deviceId: device.id, device: 'WV-7' });
  expect(() => createJob(directory, { ...input, customerId: other.id }, ids, new Date())).toThrow();
});

it('fills a missing serial on the device card and in the open case for that device only', async () => {
  const directory = { customers: [], devices: [
    { id: 'blank', model: 'WV-7', serialNumber: '', warrantyUntil: null },
    { id: 'kept', model: 'WV-7', serialNumber: 'WV7-25-00001', warrantyUntil: null },
  ] };
  const filled = fillDeviceSerial(fillDeviceSerial(directory, 'blank', 'WV7-25-04417'), 'kept', 'WV7-25-04417');
  expect(filled.devices.map(row => row.serialNumber)).toEqual(['WV7-25-04417', 'WV7-25-00001']);

  const card = { equipment: 'WV-7', serialNumber: null, symptom: null, workDone: null, nextStep: null, severity: null };
  const saved: ActiveCaseDraft[] = [];
  const draft = { id: 'case_1', deviceId: 'blank', card, maskedExport: { id: 'x' } } as unknown as ActiveCaseDraft;
  const store = { load: async () => draft, save: async (next: ActiveCaseDraft) => { saved.push(next); return { approvalRevoked: true }; } } as unknown as DraftStore;
  Object.defineProperty(globalThis.navigator, 'locks', { configurable: true, value: { request: (_: string, run: () => unknown) => run() } });
  await fillCaseSerial(store, 'case_1', 'other', 'WV7-25-04417');
  await fillCaseSerial(store, 'case_1', 'blank', 'WV7-25-04417');
  expect(saved).toHaveLength(1);
  expect(saved[0].card.serialNumber).toBe('WV7-25-04417');
  expect(saved[0].maskedExport).toBeNull();
});
