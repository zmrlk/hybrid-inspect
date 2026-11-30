import { writable } from 'svelte/store';
import type { AppContext } from '../../../app/context.svelte';
import type { Unsubscribe } from '../../../data/repository';
import {
  matchingAuthorizations, assertTransition, type DevicePack, type Device, type Permission, type SiteContact, type Technician, type Visit, type WorkOrder,
} from '../../../domain';

type Scope = Pick<AppContext, 'repo' | 'session'>;

export interface OrderRow {
  order: WorkOrder;
  device: Device | null;
  technician: Technician | null;
  /** Visits of the order by sequence; the last one is the current stop. */
  visits: Visit[];
  last: Visit | null;
}

export interface DispatchView {
  ready: boolean;
  rows: OrderRow[];
  technicians: Technician[];
  devices: Device[];
  packs: DevicePack[];
  /** Every visit of the network, for technician load. */
  visits: Visit[];
}

export interface NewOrder {
  deviceId: string;
  site: SiteContact;
  symptom: string;
  /** Empty leaves the order unassigned and plans no visit. */
  technicianId: string;
  plannedStart: string;
}

/** Hash query of the current address, e.g. `#/network/dispatch?technician=tech_01`. */
export const hashParams = () => new URLSearchParams(location.hash.split('?')[1] ?? '');

export function buildRows(orders: readonly WorkOrder[], visits: readonly Visit[], devices: readonly Device[], technicians: readonly Technician[]): OrderRow[] {
  return orders.map((order) => {
    const own = visits.filter((v) => v.workOrderId === order.id).sort((a, b) => a.sequence - b.sequence);
    return {
      order, visits: own, last: own.at(-1) ?? null,
      device: devices.find((d) => d.id === order.deviceId) ?? null,
      technician: technicians.find((t) => t.id === order.assignedTechnicianId) ?? null,
    };
  }).sort((a, b) => Date.parse(b.order.reportedAt) - Date.parse(a.order.reportedAt) || b.order.id.localeCompare(a.order.id));
}

export const nextSequence = (visits: readonly Visit[]) => Math.max(0, ...visits.map((v) => v.sequence)) + 1;

/** A new visit needs no open one: the last stop is completed or cancelled, or there is none. */
export const canPlanVisit = (row: OrderRow) =>
  !['resolved', 'closed', 'cancelled'].includes(row.order.status) && (!row.last || row.last.status === 'completed' || row.last.status === 'cancelled');

export function authorized(tech: Technician, device: Device | null, today: string, packs: readonly DevicePack[]): boolean {
  const pack = packs.find(p => p.id === device?.packId);
  if (!device || !pack) return false;
  return matchingAuthorizations(tech.authorizations, pack.manufacturer, device.family).some((a) => (!a.validUntil || a.validUntil >= today));
}

/** Planned or on-site visits of the technician on the calendar day of `at`. */
export function load(visits: readonly Visit[], technicianId: string, at: string): number {
  const day = new Date(at).toDateString();
  return visits.filter((v) => v.technicianId === technicianId && v.status !== 'cancelled' && v.status !== 'completed'
    && new Date(v.plannedStart).toDateString() === day).length;
}

/** Authorized technician with the fewest stops that day; null when nobody is authorized. */
export function bestTechnician(technicians: readonly Technician[], visits: readonly Visit[], device: Device | null, at: string, packs: readonly DevicePack[]): string | null {
  const today = new Date(at).toISOString().slice(0, 10);
  const fit = technicians.filter((t) => authorized(t, device, today, packs))
    .sort((a, b) => load(visits, a.id, at) - load(visits, b.id, at) || a.id.localeCompare(b.id));
  return fit[0]?.id ?? null;
}

const normal = (s: string) => s.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');

/** Other orders at the same street address and postal code, newest first. */
export function ordersAtSite(orders: readonly WorkOrder[], site: SiteContact | null, exceptId: string | null): WorkOrder[] {
  if (!site) return [];
  const address = normal(site.addressLine);
  const city = normal(site.city);
  const postalCode = normal(site.postalCode);
  return orders.filter((o) => o.id !== exceptId && o.site && normal(o.site.addressLine) === address
    && normal(o.site.city) === city && normal(o.site.postalCode) === postalCode)
    .sort((a, b) => Date.parse(b.reportedAt) - Date.parse(a.reportedAt));
}

/** Three start times to choose from: the next full hour today (until 17:00), tomorrow 08:00 and 12:00. */
export function slots(now: Date): string[] {
  const out: Date[] = [];
  const soon = new Date(now);
  soon.setHours(now.getHours() + 1, 0, 0, 0);
  if (soon.getHours() <= 17 && soon.toDateString() === now.toDateString()) out.push(soon);
  for (const hour of [8, 12]) {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(hour, 0, 0, 0);
    out.push(d);
  }
  return out.map((d) => d.toISOString());
}

/** Field name → reason, for the fields the form must have before anything is written. */
export function validate(form: NewOrder): Partial<Record<'device' | 'addressLine' | 'postalCode' | 'city' | 'symptom', true>> {
  const missing: Partial<Record<'device' | 'addressLine' | 'postalCode' | 'city' | 'symptom', true>> = {};
  if (!form.deviceId) missing.device = true;
  if (!form.site.addressLine.trim()) missing.addressLine = true;
  if (!form.site.postalCode.trim()) missing.postalCode = true;
  if (!form.site.city.trim()) missing.city = true;
  if (!form.symptom.trim()) missing.symptom = true;
  return missing;
}

const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;

/** Work orders, visits and technicians of the member's network, with the coordinator's writes. */
export function openDispatch(app: Scope) {
  const { repo, session } = app;
  const { networkId } = session.membership;
  const parts = { packs: [] as DevicePack[], orders: [] as WorkOrder[], visits: [] as Visit[], devices: [] as Device[], technicians: [] as Technician[] };
  const loaded = new Set<string>();
  const state = writable<DispatchView>({ ready: false, packs: [], rows: [], technicians: [], devices: [], visits: [] });
  const set = <K extends keyof typeof parts>(key: K, docs: (typeof parts)[K]) => {
    parts[key] = docs;
    loaded.add(key);
    state.set({
      packs: parts.packs, ready: loaded.size === 5, rows: buildRows(parts.orders, parts.visits, parts.devices, parts.technicians),
      technicians: [...parts.technicians].sort((a, b) => a.displayName.localeCompare(b.displayName)),
      devices: parts.devices, visits: parts.visits,
    });
  };
  const off: Unsubscribe[] = [
    repo.subscribe('devicePacks', {}, (docs) => set('packs', docs)),
    repo.subscribe('workOrders', { networkId }, (docs) => set('orders', docs)),
    repo.subscribe('visits', {}, (docs) => set('visits', docs)),
    repo.subscribe('devices', { networkId }, (docs) => set('devices', docs)),
    repo.subscribe('technicians', { networkId }, (docs) => set('technicians', docs)),
  ];
  const permissions = () => session.role.permissions as readonly Permission[];

  function visit(order: WorkOrder, technicianId: string, sequence: number, plannedStart: string): Visit {
    return {
      id: newId('visit'), workOrderId: order.id, technicianId, sequence, status: 'planned', plannedStart,
      arrivedAt: null, completedAt: null, outcome: null, partsUsed: [], caseIds: [],
    };
  }

  /** Commit the visit and the assignment together. */
  async function schedule(order: WorkOrder, technicianId: string, sequence: number, plannedStart: string, creating = false) {
    const next = visit(order, technicianId, sequence, plannedStart);
    if (order.status !== 'scheduled') assertTransition('workOrder', order.status, 'scheduled', permissions());
    await repo.scheduleVisit(order, next, creating);
  }

  return {
    subscribe: state.subscribe,
    async create(form: NewOrder): Promise<string> {
      const order: WorkOrder = {
        id: newId('wo'), networkId, deviceId: form.deviceId, status: 'open', priority: 'normal',
        reportedSymptom: form.symptom.trim(), failureAt: null, reportedAt: new Date().toISOString(),
        site: {
          addressLine: form.site.addressLine.trim(), postalCode: form.site.postalCode.trim(), city: form.site.city.trim(),
          contactName: form.site.contactName?.trim() || null, contactPhone: form.site.contactPhone?.trim() || null,
          accessNotes: form.site.accessNotes?.trim() || null,
        },
        assignedTechnicianId: null, visitIds: [], claimId: null, createdBy: { role: session.role.id, id: session.uid },
      };
      if (!form.technicianId) {
        await repo.put('workOrders', order);
        return order.id;
      }
      await schedule(order, form.technicianId, 1, form.plannedStart, true);
      return order.id;
    },
    /** Assigns an unassigned order or plans the next visit after a completed or cancelled one. */
    async plan(row: OrderRow, technicianId: string, plannedStart: string) {
      if (!canPlanVisit(row)) throw new Error('The current visit is still open.');
      await schedule(row.order, technicianId, nextSequence(row.visits), plannedStart);
    },
    async cancel(v: Visit) {
      assertTransition('visit', v.status, 'cancelled', permissions());
      await repo.put('visits', { ...v, status: 'cancelled' });
    },
    dispose() { off.forEach((f) => f()); },
  };
}
