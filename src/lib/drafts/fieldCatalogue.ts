import type { Repository } from '../../data/repository';

/** Prime the signed-in workspace's Firestore cache before the technician loses connectivity. */
export async function cacheFieldCatalogue(repo: Repository, technicianId: string, networkId: string) {
  if (repo.demoId === 'local') return;
  const [orders] = await Promise.all([
    repo.list('workOrders', { assignedTechnicianId: technicianId }),
    repo.list('visits', { technicianId }),
    repo.get('technicians', technicianId),
    repo.list('docLibrary', { networkId }),
    repo.list('partStock', { networkId }),
  ]);
  const deviceIds = new Set(orders.filter(order => order.status !== 'closed').map(order => order.deviceId));
  const devices = await Promise.all([...deviceIds].map(id => repo.get('devices', id)));
  const packs = new Set(devices.flatMap(device => device ? [device.packId] : []));
  await Promise.all([...packs].flatMap(packId => [
    repo.get('devicePacks', packId), repo.list('fieldActions', { packId, status: 'approved' }),
    repo.list('stopRules', { packId }),
  ]));
}
