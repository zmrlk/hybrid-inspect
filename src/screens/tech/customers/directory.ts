import { privacyStrings } from '../../../lib/privacy/strings';
import type { AppContext } from '../../../app/context.svelte';
import type { Repository } from '../../../data/repository';
import type { Customer, Device } from '../../../domain';
import type { AiOrigin } from '../../../lib/contracts';

type DirectoryContext = Pick<AppContext, 'technicianId'> & {
  session: Pick<AppContext['session'], 'demoId' | 'uid' | 'can'>;
  repo: Pick<Repository, 'get'>;
};

type DeviceSummary = Pick<Device, 'id' | 'model' | 'serialNumber' | 'warrantyUntil'> & { manufacturer?: string; origin?: AiOrigin };

export type JobKind = 'offer' | 'work_order';
export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'free';

/** One priced line; `unitEur` is copied from the price list when the line is added, never from a model. */
export interface QuoteLine { itemId: string; label: string; qty: number; unitEur: number }

export type Payment =
  | { status: 'unpaid' }
  | { status: 'paid'; method: PaymentMethod; amountEur: number; paidAt: string };

/** The technician's own job (an offer they found or a work order), kept on this device only. */
export interface Job {
  id: string;
  customerId: string;
  kind: JobKind;
  device: string;
  deviceId?: string;
  fault: string;
  /** Local wall time `YYYY-MM-DDTHH:mm`, or null when not agreed yet. */
  scheduledAt: string | null;
  /** Case id the job opens in Capture and Check. */
  caseId: string;
  createdAt: string;
  note: string;
  noteOrigin: AiOrigin | null;
  quote: QuoteLine[];
  quoteOrigin: AiOrigin | null;
  followUp: { date: string; reason: string; origin: AiOrigin } | null;
  payment: Payment;
  closedAt: string | null;
}

export interface CustomerDirectory {
  customers: Customer[];
  devices: DeviceSummary[];
  /** Absent in directories stored before jobs existed. */
  jobs?: Job[];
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

function scope(app: DirectoryContext): string {
  const { session, technicianId } = app;
  if (!technicianId || !session.can('customer.local')) throw new Error('Customer directory access is unavailable.');
  return JSON.stringify([session.demoId, session.uid, technicianId]);
}

async function openFiles(factory: IDBFactory): Promise<IDBDatabase> {
  const open = factory.open('redactbay-customer-files', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('directories');
  return result(open);
}

function hasDemoCustomers({ session, technicianId }: DirectoryContext): boolean {
  return session.demoId === 'local' && session.uid === 'local_owner' && technicianId === 'tech_01';
}

/** Privacy checks read names in the technician's local scope without fetching or initializing devices. */
export async function localCustomerNames(app: DirectoryContext, factory: IDBFactory = indexedDB): Promise<string[]> {
  if (!app.session.can('customer.local')) return [];
  const key = scope(app);
  try {
    const db = await openFiles(factory);
    try {
      const cached: CustomerDirectory | undefined = await result(db.transaction('directories').objectStore('directories').get(key));
      return (cached?.customers ?? (hasDemoCustomers(app) ? demoCustomers : [])).map(customer => customer.name);
    } finally {
      db.close();
    }
  } catch {
    throw new Error(privacyStrings.directoryUnavailable);
  }
}

/** Reads the device-only snapshot. On first use a local demo gets synthetic records, other scopes start empty. */
export async function loadDirectory(
  app: DirectoryContext,
  factory: IDBFactory = indexedDB,
): Promise<CustomerDirectory> {
  const key = scope(app);
  const repo = app.repo;
  const db = await openFiles(factory);
  try {
    const cached: CustomerDirectory | undefined = await result(db.transaction('directories').objectStore('directories').get(key));
    if (cached !== undefined) return cached;
    if (!hasDemoCustomers(app)) return { customers: [], devices: [] };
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

/**
 * Applies `change` to the stored directory inside one write transaction, so a save from another tab
 * between the read and the write is not overwritten with an older copy. Resolves to the stored result.
 */
export async function updateDirectory(
  app: DirectoryContext,
  change: (directory: CustomerDirectory) => CustomerDirectory,
  factory: IDBFactory = indexedDB,
): Promise<CustomerDirectory> {
  const key = scope(app);
  const initial = await loadDirectory(app, factory);
  const db = await openFiles(factory);
  try {
    return await new Promise<CustomerDirectory>((resolve, reject) => {
      const tx = db.transaction('directories', 'readwrite');
      const store = tx.objectStore('directories');
      const current = store.get(key);
      let next: CustomerDirectory;
      current.onsuccess = () => {
        try {
          next = change((current.result as CustomerDirectory | undefined) ?? initial);
          store.put(next, key);
        } catch (cause) {
          tx.abort();
          reject(cause);
        }
      };
      tx.oncomplete = () => resolve(next);
      tx.onabort = () => reject(tx.error ?? new Error('The customer file was not saved.'));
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
