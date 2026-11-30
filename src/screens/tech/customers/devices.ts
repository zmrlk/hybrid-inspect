import type { CustomerDirectory } from './directory';
import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';

export type LocalDevice = CustomerDirectory['devices'][number];

/** Save the device and its customer association in the same directory transaction. */
export function saveDevice(directory: CustomerDirectory, customerId: string, device: LocalDevice): CustomerDirectory {
  const owner = directory.customers.find(customer => customer.id === customerId);
  if (!owner || !device.model.trim()) throw new Error('Invalid device or customer.');
  const existing = directory.devices.some(row => row.id === device.id);
  if (existing && !owner.deviceIds.includes(device.id)) throw new Error('Device belongs to another customer.');
  return {
    ...directory,
    customers: directory.customers.map(customer => customer !== owner || owner.deviceIds.includes(device.id)
      ? customer : { ...owner, deviceIds: [...owner.deviceIds, device.id] }),
    devices: existing ? directory.devices.map(row => row.id === device.id ? device : row) : [...directory.devices, device],
  };
}

/** A serial read later fills the device card only when it has none, so a recorded serial is never replaced. */
export function fillDeviceSerial(directory: CustomerDirectory, deviceId: string, serial: string): CustomerDirectory {
  return {
    ...directory,
    devices: directory.devices.map(row => row.id === deviceId && !row.serialNumber ? { ...row, serialNumber: serial } : row),
  };
}

/** The open case for the same device gets the serial when its card has none; the save withdraws any approval. */
export async function fillCaseSerial(store: DraftStore, caseId: string, deviceId: string, serial: string) {
  await navigator.locks.request('capture:' + caseId, async () => {
    const draft = await store.load(caseId);
    if (!draft || draft.deviceId !== deviceId || draft.card.serialNumber) return;
    await store.save({ ...draft, card: { ...draft.card, serialNumber: serial }, maskedExport: null, updatedAt: new Date().toISOString() });
  });
}
