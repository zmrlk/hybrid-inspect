/**
 * Planned and follow-up visits on top of the three contract cases, giving 12 visits in total.
 * Devices are cloned from the contract device of the same family with their own serial numbers.
 */
import type { Device, Visit, WorkOrder } from '../../../domain';

interface Planned {
  template: string;
  serial: string;
  technicianId: string;
  symptom: string;
  plannedStart: string;
  /** A completed first visit that ended with `parts_needed`; the planned visit becomes the second one. */
  firstVisit?: { technicianId: string; at: string };
  /** A device sold but never commissioned: empty service history. */
  noHistory?: boolean;
}

const PLANNED: Planned[] = [
  { template: 'dev_hp_0001', serial: 'AW9-25-2210', technicianId: 'tech_01', symptom: 'Annual service due', plannedStart: '2026-11-30T08:00:00Z' },
  { template: 'dev_hp_0001', serial: 'AW9-24-0931', technicianId: 'tech_04', symptom: 'Unit short-cycles in the morning', plannedStart: '2026-11-30T10:30:00Z' },
  { template: 'dev_hp_0001', serial: 'AW9-26-0003', technicianId: 'tech_04', symptom: 'Commissioning of a new unit', plannedStart: '2026-12-01T09:00:00Z', noHistory: true },
  { template: 'dev_es_0002', serial: 'BD2-25-0102', technicianId: 'tech_02', symptom: 'Steam wand weak', plannedStart: '2026-11-30T07:30:00Z' },
  { template: 'dev_es_0002', serial: 'BD2-23-0877', technicianId: 'tech_05', symptom: 'Grinder jams on dark roast', plannedStart: '2026-11-30T12:00:00Z' },
  { template: 'dev_es_0002', serial: 'BD2-24-0390', technicianId: 'tech_02', symptom: 'Boiler pressure gauge reads zero', plannedStart: '2026-12-01T08:00:00Z' },
  { template: 'dev_ip_0003', serial: 'HX450-25-0044', technicianId: 'tech_03', symptom: 'Vibration above normal at full load', plannedStart: '2026-11-30T09:00:00Z' },
  {
    template: 'dev_ip_0003', serial: 'HX1200-24-0012', technicianId: 'tech_05', symptom: 'Seal weeping at the shaft',
    plannedStart: '2026-12-01T13:00:00Z', firstVisit: { technicianId: 'tech_03', at: '2026-11-26T09:00:00Z' },
  },
];

const modelOf = (template: Device, serial: string) =>
  template.family === 'industrial_pump' ? `HX-${serial.slice(2, serial.indexOf('-'))}` : template.model;

export function plannedRecords(templates: readonly Device[]): { devices: Device[]; workOrders: WorkOrder[]; visits: Visit[] } {
  const out = { devices: [] as Device[], workOrders: [] as WorkOrder[], visits: [] as Visit[] };
  PLANNED.forEach((p, i) => {
    const n = String(i + 10).padStart(4, '0');
    const template = templates.find((d) => d.id === p.template);
    if (!template) throw new Error(`seed: missing device template ${p.template}`);
    const woId = `wo_${n}`;
    const visits: Visit[] = [];
    if (p.firstVisit) {
      const done = new Date(Date.parse(p.firstVisit.at) + 50 * 60_000).toISOString().replace('.000', '');
      visits.push({
        id: `visit_${n}_1`, workOrderId: woId, technicianId: p.firstVisit.technicianId, sequence: 1, status: 'completed',
        plannedStart: p.firstVisit.at, arrivedAt: p.firstVisit.at, completedAt: done, outcome: 'parts_needed',
        partsUsed: [], caseIds: [],
      });
    }
    visits.push({
      id: `visit_${n}`, workOrderId: woId, technicianId: p.technicianId, sequence: visits.length + 1, status: 'planned',
      plannedStart: p.plannedStart, arrivedAt: null, completedAt: null, outcome: null, partsUsed: [], caseIds: [],
    });
    const history: Device['serviceHistory'] = p.noHistory ? [] : [
      ...template.serviceHistory,
      ...(p.firstVisit ? [{ date: p.firstVisit.at.slice(0, 10), kind: 'service' as const, visitId: `visit_${n}_1` }] : []),
    ];
    out.devices.push({
      ...template, id: `dev_${n}`, model: modelOf(template, p.serial), serialNumber: p.serial, serialOnWarrantyCard: p.serial,
      serviceHistory: history,
      ...(p.noHistory ? { purchaseDate: '2026-11-20', commissionedAt: null, commissioningRecord: false } : {}),
    });
    out.workOrders.push({
      id: woId, networkId: template.networkId, deviceId: `dev_${n}`,
      status: p.firstVisit ? 'second_visit_needed' : 'scheduled', priority: 'normal',
      reportedSymptom: p.symptom, failureAt: null, reportedAt: p.firstVisit ? '2026-11-25T15:00:00Z' : '2026-11-27T16:00:00Z',
      site: { addressLine: `${i + 20} Example Lane`, postalCode: '00-001', city: 'Sampleton', contactName: 'Site contact', contactPhone: '+00 000 000 000', accessNotes: null },
      assignedTechnicianId: p.technicianId, visitIds: visits.map((v) => v.id), claimId: null,
      createdBy: { role: 'net_coordinator', id: 'net_coord_01' },
    });
    out.visits.push(...visits);
  });
  return out;
}

/**
 * Share of work orders fixed on their first visit, among work orders whose first visit is completed.
 * Returns `null` when no first visit is completed yet, so an empty history never divides by zero.
 */
export function firstTimeFixRate(visits: readonly Visit[]): number | null {
  const firsts = visits.filter((v) => v.sequence === 1 && v.status === 'completed');
  if (firsts.length === 0) return null;
  return firsts.filter((v) => v.outcome === 'fixed').length / firsts.length;
}
