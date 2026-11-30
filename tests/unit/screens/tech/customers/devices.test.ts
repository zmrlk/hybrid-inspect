import { expect, it } from 'vitest';
import { localSandbox } from '../../../../../src/app/context.svelte';
import { packModels } from '../../../../../src/ai/identify/fault';
import { loadDirectory, updateDirectory } from '../../../../../src/screens/tech/customers/directory';
import { saveDevice } from '../../../../../src/screens/tech/customers/devices';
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
