import type { Repository } from '../../../data/repository';
import type { SharedCase, Visit } from '../../../domain';

export interface ScheduledVisit {
  visit: Visit;
  model: string | null;
  symptom: string | null;
  serial: string | null;
  serialMismatch: boolean;
  sharedCase: SharedCase | null;
  address: string | null;
}

/** One technician's visits for the local calendar day, including completed and cancelled stops. */
export async function readSchedule(repo: Repository, technicianId: string, day: Date): Promise<ScheduledVisit[]> {
  const assigned = await repo.list('visits', { technicianId });
  const today = assigned.filter((v) => new Date(v.plannedStart).toDateString() === day.toDateString());
  today.sort((a, b) => Date.parse(a.plannedStart) - Date.parse(b.plannedStart) || a.id.localeCompare(b.id));
  if (!today.length) return [];

  const orders = await repo.list('workOrders', { assignedTechnicianId: technicianId });
  const byId = new Map(orders.map((order) => [order.id, order]));
  const deviceIds = new Set(today.flatMap((v) => byId.get(v.workOrderId)?.deviceId ?? []));
  const devices = new Map(await Promise.all(Array.from(deviceIds, async (id) => [id, await repo.get('devices', id)] as const)));

  return Promise.all(today.map(async (visit) => {
    const order = byId.get(visit.workOrderId);
    const site = order?.site;
    const device = order && devices.get(order.deviceId);
    const caseId = visit.caseIds.at(-1);
    // A local case can still be awaiting approval or unavailable offline.
    const record = caseId && order ? await repo.get('cases', caseId).catch(() => null) : null;
    const sharedCase = record?.technicianId === technicianId && record.visitId === visit.id
      && record.workOrderId === order?.id && record.deviceId === order.deviceId ? record : null;
    const capturedSerial = sharedCase?.payload.device.serialNumber;
    const expectedSerial = device?.serialOnWarrantyCard ?? device?.serialNumber;
    return {
      visit,
      model: device?.model ?? null,
      serial: device?.serialNumber ?? null,
      serialMismatch: Boolean(expectedSerial && (capturedSerial ?? device?.serialNumber) !== expectedSerial),
      sharedCase,
      symptom: order?.reportedSymptom ?? null,
      address: site ? [site.addressLine, site.postalCode, site.city].join(', ') : null,
    };
  }));
}
