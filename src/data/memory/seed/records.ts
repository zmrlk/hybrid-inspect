/**
 * Baseline demo sandbox: the three contract examples plus planned visits, giving
 * 5 technicians, 12 visits and 3 device families. Fictional brands and people only.
 */
import case1 from '../../../../contracts/examples/case-1-heat-pump-fix-on-site.json';
import case2 from '../../../../contracts/examples/case-2-espresso-fix-on-site.json';
import case3 from '../../../../contracts/examples/case-3-industrial-pump-stop.json';
import network from '../../../../contracts/examples/network.json';
import washer from '../../../../public/demo/washer/pack.json';
import { DEFAULT_ROLES, type Device } from '../../../domain';
import type { CollectionName, DemoSeed } from '../../repository';
import { EXTRA_COMPANIES, EXTRA_PART_STOCK, EXTRA_TECHNICIANS } from './network';
import { applyWalkthrough } from './walkthrough';
import { plannedRecords } from './visits';

/** Record names used in `contracts/examples` mapped to sandbox collections. */
const COLLECTION_OF: Record<string, CollectionName> = {
  Network: 'networks', Company: 'companies', Technician: 'technicians', Device: 'devices', WorkOrder: 'workOrders',
  Visit: 'visits', SharedCase: 'cases', Message: 'messages', WarrantyClaim: 'claims', PartStock: 'partStock',
  PartShipment: 'partShipments', DevicePack: 'devicePacks', FieldAction: 'fieldActions', StopRule: 'stopRules',
  DocLibraryEntry: 'docLibrary', AuditEvent: 'auditEvents', Membership: 'memberships',
};

/** Builds a fresh copy on every call, so a reset never reuses records mutated by a previous run. */
export function buildExampleSeed(): DemoSeed {
  const seed: Record<string, unknown[]> = { roles: [...DEFAULT_ROLES] };
  for (const file of [network, case1, case2, case3, { ...washer, PartStock: [] }] as Record<string, unknown[]>[]) {
    for (const [name, records] of Object.entries(file)) {
      const c = COLLECTION_OF[name];
      if (c) seed[c] = [...(seed[c] ?? []), ...records];
    }
  }
  const planned = plannedRecords(seed.devices as Device[]);
  seed.companies = [...seed.companies, ...EXTRA_COMPANIES];
  seed.technicians = [...seed.technicians, ...EXTRA_TECHNICIANS];
  seed.partStock = [...(seed.partStock ?? []), ...EXTRA_PART_STOCK];
  seed.devices = [...seed.devices, ...planned.devices];
  seed.workOrders = [...seed.workOrders, ...planned.workOrders];
  seed.visits = [...seed.visits, ...planned.visits];
  return structuredClone(seed) as DemoSeed;
}

/** The four walkthrough visits start on the local calendar day the sandbox is created. */
export function buildWalkthroughRecords(day = new Date()): DemoSeed {
  const seed = buildExampleSeed();
  applyWalkthrough(seed, day);
  return seed;
}
