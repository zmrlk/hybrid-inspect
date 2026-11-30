import type { Repository } from '../../data/repository';
import { primePackDocuments } from '../../screens/tech/approve/decision';

/** Prime the workspace's Firestore cache and the pack manuals' text before the technician loses connectivity. */
export async function cacheFieldCatalogue(repo: Repository, technicianId: string, networkId: string) {
  const [orders, , , library] = await Promise.all([
    repo.list('workOrders', { assignedTechnicianId: technicianId }),
    repo.list('visits', { technicianId }),
    repo.get('technicians', technicianId),
    repo.list('docLibrary', { networkId }),
    repo.list('partStock', { networkId }),
  ]);
  const deviceIds = new Set(orders.filter(order => order.status !== 'closed').map(order => order.deviceId));
  const devices = await Promise.all([...deviceIds].map(id => repo.get('devices', id)));
  const packs = new Set(devices.flatMap(device => device ? [device.packId] : []));
  const [loaded] = await Promise.all([
    Promise.all([...packs].map(packId => repo.get('devicePacks', packId))),
    ...[...packs].flatMap(packId => [repo.list('fieldActions', { packId, status: 'approved' }), repo.list('stopRules', { packId })]),
  ]);
  const docIds = new Set(loaded.flatMap(pack => pack?.docIds ?? []));
  await primePackDocuments(library.filter(entry => docIds.has(entry.id)));
}
