import type { Repository } from '../../../data/repository';
import type { Device, SharedCase, SiteContact, WorkOrder } from '../../../domain';
import { ordersAtSite } from '../dispatch/dispatch';

export interface CaseContext {
  device: Device | null;
  order: WorkOrder | null;
  /** Site the technician approved with the case, else the one on the network's own work order. */
  site: SiteContact | null;
  siteSource: 'case' | 'work_order' | null;
  /** Other work orders of the network at the same address, newest first. */
  earlier: WorkOrder[];
}

/** Network-side context of one shared case; every part is optional and a failed read leaves it empty. */
export async function loadCaseContext(repo: Repository, networkId: string, shared: SharedCase): Promise<CaseContext> {
  const [device, order, orders] = await Promise.all([
    repo.get('devices', shared.deviceId).catch(() => null),
    shared.workOrderId ? repo.get('workOrders', shared.workOrderId).catch(() => null) : null,
    repo.list('workOrders', { networkId }).catch(() => [] as WorkOrder[]),
  ]);
  const site = shared.payload.site ?? order?.site ?? null;
  return {
    device, order, site,
    siteSource: shared.payload.site ? 'case' : order?.site ? 'work_order' : null,
    earlier: ordersAtSite(orders, site, shared.workOrderId).filter(o => Date.parse(o.reportedAt) <= Date.parse(shared.createdAt)),
  };
}

/** Library narrowed to the device's pack and model. */
export const manualLink = (device: Device | null) => device
  ? `#/network/library?pack=${encodeURIComponent(device.packId)}&model=${encodeURIComponent(device.model)}`
  : '#/network/library';
