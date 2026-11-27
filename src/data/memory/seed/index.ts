/**
 * Baseline demo sandbox: the three contract examples plus planned visits, giving
 * 5 technicians, 12 visits and 3 device families. Fictional brands and people only.
 */
import case1 from '../../../../contracts/examples/case-1-heat-pump-fix-on-site.json';
import case2 from '../../../../contracts/examples/case-2-espresso-fix-on-site.json';
import case3 from '../../../../contracts/examples/case-3-industrial-pump-stop.json';
import network from '../../../../contracts/examples/network.json';
import { DEFAULT_ROLES, type Device, type Technician, type Visit, type WorkOrder } from '../../../domain';
import type { CollectionName, DemoSeed } from '../../repository';

/** Record names used in `contracts/examples` mapped to sandbox collections. */
const COLLECTION_OF: Record<string, CollectionName> = {
  Network: 'networks', Company: 'companies', Technician: 'technicians', Device: 'devices', WorkOrder: 'workOrders',
  Visit: 'visits', SharedCase: 'cases', Message: 'messages', WarrantyClaim: 'claims', PartStock: 'partStock',
  PartShipment: 'partShipments', DevicePack: 'devicePacks', FieldAction: 'fieldActions', StopRule: 'stopRules',
  DocLibraryEntry: 'docLibrary', AuditEvent: 'auditEvents', Membership: 'memberships',
};

const EXTRA_TECHNICIANS: Technician[] = [
  {
    id: 'tech_04', networkId: 'net_aurel', companyId: 'co_tech_01', displayName: 'Dev R.',
    authorizations: [{ manufacturer: 'Aurel', family: 'heat_pump', level: 'installer_commissioning', validUntil: '2027-12-31', grantedBy: 'net_admin_01' }],
    certifications: [{ kind: 'f_gas', grade: null, scope: null, number: 'FG-000-0004', validUntil: '2029-06-30', verifiedBy: { id: 'net_admin_01', at: '2026-01-10T09:00:00Z' } }],
    vanStockId: null, uids: ['uid_tech_04'],
  },
  {
    id: 'tech_05', networkId: 'net_aurel', companyId: 'co_tech_02', displayName: 'Eli S.',
    authorizations: [
      { manufacturer: 'Brevaro', family: 'espresso_machine', level: 'service', validUntil: '2027-12-31', grantedBy: 'net_admin_01' },
      { manufacturer: 'Halvorn Industrial Pumps', family: 'industrial_pump', level: 'installer', validUntil: '2027-06-30', grantedBy: 'net_admin_01' },
    ],
    certifications: [{ kind: 'electrical', grade: 'E', scope: 'G1', number: 'SEP-E-0005', validUntil: '2030-02-28', verifiedBy: { id: 'net_admin_01', at: '2026-01-10T09:00:00Z' } }],
    vanStockId: null, uids: ['uid_tech_05'],
  },
];

/** Planned visits for the coming days: [device template, serial, technician, symptom, planned start]. */
const PLANNED: [string, string, string, string, string][] = [
  ['dev_hp_0001', 'AW9-25-2210', 'tech_01', 'Annual service due', '2026-11-30T08:00:00Z'],
  ['dev_hp_0001', 'AW9-24-0931', 'tech_04', 'Unit short-cycles in the morning', '2026-11-30T10:30:00Z'],
  ['dev_hp_0001', 'AW9-25-1544', 'tech_04', 'Error E-LP after power cut', '2026-12-01T09:00:00Z'],
  ['dev_es_0002', 'BD2-25-0102', 'tech_02', 'Steam wand weak', '2026-11-30T07:30:00Z'],
  ['dev_es_0002', 'BD2-23-0877', 'tech_05', 'Grinder jams on dark roast', '2026-11-30T12:00:00Z'],
  ['dev_es_0002', 'BD2-24-0390', 'tech_02', 'Boiler pressure gauge reads zero', '2026-12-01T08:00:00Z'],
  ['dev_ip_0003', 'HX450-25-0044', 'tech_03', 'Vibration above normal at full load', '2026-11-30T09:00:00Z'],
  ['dev_ip_0003', 'HX1200-24-0012', 'tech_05', 'Seal weeping at the shaft', '2026-12-01T13:00:00Z'],
  ['dev_ip_0003', 'HX850-25-0301', 'tech_03', 'Commissioning check after relocation', '2026-12-02T08:00:00Z'],
];

function plannedRecords(devices: Device[]): { devices: Device[]; workOrders: WorkOrder[]; visits: Visit[] } {
  const out = { devices: [] as Device[], workOrders: [] as WorkOrder[], visits: [] as Visit[] };
  PLANNED.forEach(([templateId, serialNumber, technicianId, symptom, plannedStart], i) => {
    const n = String(i + 10).padStart(4, '0');
    const template = devices.find((d) => d.id === templateId)!;
    const model = template.family === 'industrial_pump' ? `HX-${serialNumber.slice(2, serialNumber.indexOf('-'))}` : template.model;
    const device: Device = {
      ...template, id: `dev_${n}`, model, serialNumber, serialOnWarrantyCard: serialNumber, serviceHistory: [...template.serviceHistory],
    };
    out.devices.push(device);
    out.workOrders.push({
      id: `wo_${n}`, networkId: device.networkId, deviceId: device.id, status: 'scheduled', priority: 'normal',
      reportedSymptom: symptom, failureAt: null, reportedAt: '2026-11-27T16:00:00Z',
      site: { addressLine: `${i + 20} Example Lane`, postalCode: '00-001', city: 'Sampleton', contactName: 'Site contact', contactPhone: '+00 000 000 000', accessNotes: null },
      assignedTechnicianId: technicianId, visitIds: [`visit_${n}`], claimId: null,
      createdBy: { role: 'net_coordinator', id: 'net_coord_01' },
    });
    out.visits.push({
      id: `visit_${n}`, workOrderId: `wo_${n}`, technicianId, sequence: 1, status: 'planned', plannedStart,
      arrivedAt: null, completedAt: null, outcome: null, partsUsed: [], caseIds: [],
    });
  });
  return out;
}

function buildSeed(): DemoSeed {
  const seed: Record<string, unknown[]> = { roles: [...DEFAULT_ROLES] };
  for (const file of [network, case1, case2, case3] as Record<string, unknown[]>[]) {
    for (const [name, records] of Object.entries(file)) {
      const c = COLLECTION_OF[name];
      if (c) seed[c] = [...(seed[c] ?? []), ...records];
    }
  }
  const planned = plannedRecords(seed.devices as Device[]);
  seed.technicians = [...seed.technicians, ...EXTRA_TECHNICIANS];
  seed.devices = [...seed.devices, ...planned.devices];
  seed.workOrders = [...seed.workOrders, ...planned.workOrders];
  seed.visits = [...seed.visits, ...planned.visits];
  return seed as DemoSeed;
}

export const DEMO_SEED: DemoSeed = buildSeed();
