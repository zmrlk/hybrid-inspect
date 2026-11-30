import type { CustomerDirectory } from './directory';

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
