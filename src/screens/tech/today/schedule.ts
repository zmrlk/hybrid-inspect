import type { Repository } from '../../../data/repository';
import type { Visit } from '../../../domain';

export interface ScheduledVisit {
  visit: Visit;
  model: string | null;
  symptom: string | null;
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

  return today.map((visit) => {
    const order = byId.get(visit.workOrderId);
    const site = order?.site;
    return {
      visit,
      model: order ? devices.get(order.deviceId)?.model ?? null : null,
      symptom: order?.reportedSymptom ?? null,
      address: site ? [site.addressLine, site.postalCode, site.city].join(', ') : null,
    };
  });
}
