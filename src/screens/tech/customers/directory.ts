import type { AppContext } from '../../../app/context.svelte';
import type { Repository } from '../../../data/repository';
import type { Customer, Device } from '../../../domain';

type DirectoryContext = Pick<AppContext, 'technicianId'> & {
  session: Pick<AppContext['session'], 'demoId' | 'uid' | 'can'>;
  repo: Pick<Repository, 'get'>;
};

type DeviceSummary = Pick<Device, 'id' | 'model' | 'serialNumber' | 'warrantyUntil'>;

export interface CustomerDirectory {
  customers: Customer[];
  devices: DeviceSummary[];
}

const demoCustomers: Customer[] = [
  {
    id: 'customer_demo_01', name: 'Halden Residence (Mira Halden)', phone: '+00 555 0142',
    email: 'mira@example.invalid', address: '12 Example Lane', notes: null,
    deviceIds: ['dev_hp_0001'],
    history: [{ visitId: 'visit_hp_0001', date: '2026-11-28', summary: 'Heat pump repaired on site.' }],
  },
  {
    id: 'customer_demo_02', name: 'Cafe Sample Square', phone: null, email: 'cafe@example.invalid',
    address: '3 Sample Square', notes: 'Back door', deviceIds: ['dev_es_0002'], history: [],
  },
  {
    id: 'customer_demo_03', name: 'Sampleton Plant 4', phone: null, email: null,
    address: '1 Industry Road', notes: null, deviceIds: ['dev_ip_0003', 'dev_0016', 'dev_0017'], history: [],
  },
  {
    id: 'customer_demo_04', name: 'Halden Workshop (Ola Halden)', phone: null, email: 'ola@example.invalid',
    address: '20 Example Lane, Building Four, North Service Entrance, Sampleton', notes: null,
    deviceIds: ['dev_0010'], history: [],
  },
];

async function demoDirectory(repo: Pick<Repository, 'get'>): Promise<CustomerDirectory> {
  const ids = demoCustomers.flatMap((c) => c.deviceIds);
  const devices = await Promise.all(ids.map((id) => repo.get('devices', id)));
  return {
    customers: demoCustomers,
    devices: devices.flatMap((device) => device ? [{
      id: device.id, model: device.model, serialNumber: device.serialNumber, warrantyUntil: device.warrantyUntil,
    }] : []),
  };
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Reads the device-only snapshot. On first use a local demo gets synthetic records, other scopes start empty. */
export async function loadDirectory(
  app: DirectoryContext,
  factory: IDBFactory = indexedDB,
): Promise<CustomerDirectory> {
  const { session, technicianId } = app;
  if (!technicianId || !session.can('customer.local')) throw new Error('Customer directory access is unavailable.');
  const key = JSON.stringify([session.demoId, session.uid, technicianId]);
  const localDemo = session.demoId === 'local' && session.uid === 'local_owner' && technicianId === 'tech_01';
  const repo = app.repo;
  const open = factory.open('redactbay-customer-files', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('directories');
  const db = await result(open);
  try {
    const cached: CustomerDirectory | undefined = await result(db.transaction('directories').objectStore('directories').get(key));
    if (cached !== undefined) return cached;
    if (!localDemo) return { customers: [], devices: [] };
    const seed = await demoDirectory(repo);
    // Recheck in a write transaction in case another tab populated the directory during the device reads.
    return await new Promise<CustomerDirectory>((resolve, reject) => {
      const tx = db.transaction('directories', 'readwrite');
      const store = tx.objectStore('directories');
      const current = store.get(key);
      current.onsuccess = () => {
        if (current.result === undefined) store.put(seed, key);
      };
      tx.oncomplete = () => resolve(current.result ?? seed);
      tx.onabort = () => reject(tx.error ?? new Error('Local directory initialization was interrupted.'));
    });
  } finally {
    db.close();
  }
}

/** Search results retain customer ids even when names and addresses match. */
export function searchCustomers(directory: CustomerDirectory, query: string): Customer[] {
  const needle = query.trim().toLowerCase();
  return directory.customers.filter((c) =>
    [c.name, c.address, ...directory.devices.filter((d) => c.deviceIds.includes(d.id)).flatMap((d) => [d.model, d.serialNumber])]
      .some((field) => field?.toLowerCase().includes(needle)),
  );
}
