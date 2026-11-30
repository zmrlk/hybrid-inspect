import { strings as s } from './strings';
/**
 * Device record for the network panel: one device of the viewer's network, its service history across
 * partners, the pack it belongs to and the warehouse parts that fit it. Built only from approved shared
 * records; the technician's local customer file is never read here.
 */
import { deviceChronology, type HistoryViewer } from '../../../ai/device-history/summarize';
import type { Repository } from '../../../data/repository';
import type { Device, DevicePack, PartStock, SharedCase, VisitOutcome } from '../../../domain';
import { caseCode } from '../../../lib/format/caseCode';

export type Tone = 'neutral' | 'success' | 'attention' | 'danger';

export interface HistoryRow {
  id: string;
  /** ISO day or timestamp of the event. */
  at: string;
  /** Partner company of the visit, or the kind of an entry without a visit. */
  who: string;
  status: string;
  tone: Tone;
  text: string;
  caseId: string | null;
  caseLabel: string | null;
}

export interface DeviceRecord {
  device: Device;
  pack: DevicePack | null;
  /** Newest first. */
  history: HistoryRow[];
  stock: PartStock[];
}

const OUTCOMES: Record<VisitOutcome, { status: string; tone: Tone }> = {
  fixed: { get status() { return s.fixed; }, tone: 'success' },
  parts_needed: { get status() { return s.partsNeeded; }, tone: 'attention' },
  escalated: { get status() { return s.escalated; }, tone: 'attention' },
  not_covered_quoted: { get status() { return s.quoted; }, tone: 'attention' },
  customer_action: { get status() { return s.customerAction; }, tone: 'attention' },
  no_access: { get status() { return s.noAccess; }, tone: 'attention' },
};

const shipmentLabels = {
  requested: 'shipmentRequested', shipped: 'shipmentShipped', delivered: 'shipmentDelivered', cancelled: 'shipmentCancelled',
} as const;

const entryLabels = { commissioning: 'entryCommissioned', service: 'entryService', repair: 'entryRepair' } as const;

/** `02 Feb 2026` from the calendar day of `iso`; browsers differ on `Sep`/`Sept`, so months are fixed here. */
export function day(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return s.calendarDay(d, Number(m), y);
}

/** Devices of one network whose serial number contains `query`, ignoring case and spaces. */
export async function findDevices(repo: Repository, networkId: string, query: string): Promise<Device[]> {
  const needle = query.replace(/\s+/g, '').toUpperCase();
  if (!needle) return [];
  const devices = await repo.list('devices', { networkId });
  return devices.filter((d) => d.networkId === networkId && d.serialNumber.replace(/\s+/g, '').toUpperCase().includes(needle))
    .sort((a, b) => a.serialNumber.localeCompare(b.serialNumber));
}

/** The device of an approved case; null when the case is missing or unreadable. */
export async function deviceOfCase(repo: Repository, caseId: string): Promise<string | null> {
  try {
    return (await repo.get('cases', caseId))?.deviceId ?? null;
  } catch {
    return null;
  }
}

/**
 * Null when the device does not exist or belongs to another network, so a serial number repeated in a
 * foreign network never adds its data. Visits and cases follow {@link deviceChronology} access rules.
 */
export async function loadDeviceRecord(repo: Repository, viewer: HistoryViewer, deviceId: string): Promise<DeviceRecord | null> {
  const device = await repo.get('devices', deviceId);
  if (!device || device.networkId !== viewer.networkId) return null;

  const [workOrders, cases, pack, warehouse] = await Promise.all([
    repo.list('workOrders', { deviceId }),
    repo.list('cases', { deviceId }),
    repo.get('devicePacks', device.packId),
    // Firestore rules open part stock only to parts.read; roles without it get an empty stock card.
    viewer.permissions.includes('parts.read')
      ? repo.list('partStock', { networkId: device.networkId, location: 'warehouse' }) : Promise.resolve([]),
  ]);
  const orders = workOrders.filter((w) => w.networkId === device.networkId);
  const visits = (await Promise.all(orders.map((w) => repo.list('visits', { workOrderId: w.id })))).flat();
  const events = deviceChronology({ device, workOrders: orders, visits, cases }, viewer);

  const visitById = new Map(visits.map((v) => [v.id, v]));
  const ordersById = new Map(orders.map((w) => [w.id, w]));
  const caseByVisit = new Map<string, SharedCase>();
  for (const e of events) {
    const c = e.caseId ? cases.find((x) => x.id === e.caseId) : undefined;
    if (c && e.visitId) caseByVisit.set(e.visitId, c);
  }
  const done = events.flatMap((e) => (e.kind === 'visit' && e.visitId ? [{ visit: visitById.get(e.visitId)!, at: e.at }] : []));
  // deviceChronology keeps completed visits only; an approved case of a visit still under way is shown too.
  const wholeNetwork = viewer.permissions.includes('case.read_network');
  const open = cases.flatMap((c) => {
    if (!c.visitId || !c.workOrderId) return [];
    const visit = visitById.get(c.visitId);
    if (!c.decision || c.deviceId !== device.id || !visit || visit.status === 'completed' || visit.status === 'cancelled'
      || visit.workOrderId !== c.workOrderId || !ordersById.has(c.workOrderId)
      || !(wholeNetwork || (viewer.permissions.includes('case.read_own') && visit.technicianId === viewer.technicianId))) return [];
    caseByVisit.set(visit.id, c);
    return [{ visit, at: c.decision.decidedAt }];
  });
  const shown = [...done, ...open];
  const partners = await companiesOf(repo, shown.map((s) => s.visit.technicianId));
  const shipments = (await Promise.all([...caseByVisit.values()].map((c) => repo.list('partShipments', { caseId: c.id })))).flat();

  const visitRows = shown.map(({ visit, at }): HistoryRow => {
    const c = caseByVisit.get(visit.id);
    const result = c?.decision?.kind === 'stop' ? { status: 'STOP', tone: 'danger' as const }
      : visit.outcome ? OUTCOMES[visit.outcome] : { get status() { return s.openStatus; }, tone: 'attention' as const };
    const symptom = c?.payload.card.symptom ?? ordersById.get(visit.workOrderId)!.reportedSymptom;
    const relatedShipments = shipments.filter((shipment) => shipment.caseId === c?.id && shipment.status !== 'cancelled');
    return {
      id: visit.id, at, tone: result.tone,
      get who() { return partners.get(visit.technicianId) ?? s.partnerFallback; },
      get status() { return result.status; },
      get text() {
        const parts = [
          ...visit.partsUsed.map((p) => s.partUsed(p.partNumber)),
          ...relatedShipments.map((shipment) => `${shipment.partNumber} ${s[shipmentLabels[shipment.status]]}`),
        ];
        return [symptom, c?.payload.card.workDone, parts.join(', ')].filter(Boolean).join('. ') + '.';
      },
      caseId: c?.id ?? null, caseLabel: c ? caseCode(c) : null,
    };
  });
  const entryRows = events.filter((e) => e.visitId === null && e.kind !== 'visit' && e.kind !== 'decision').map((e): HistoryRow => ({
    id: e.ref, at: e.at,
    get who() { return s[entryLabels[e.kind as keyof typeof entryLabels]]; },
    get status() { return s.entryOk; },
    tone: 'neutral', text: '', caseId: null, caseLabel: null,
  }));
  const history = [...visitRows, ...entryRows].sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));

  const stock = warehouse.filter((s) => s.networkId === device.networkId && s.location === 'warehouse' && s.fits.includes(device.model))
    .sort((a, b) => a.partNumber.localeCompare(b.partNumber));
  return { device, pack, history, stock };
}

/** Partner company name per technician; a technician without a readable company falls back to its own name. */
async function companiesOf(repo: Repository, technicianIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  await Promise.all([...new Set(technicianIds)].map(async (id) => {
    const tech = await repo.get('technicians', id).catch(() => null);
    const company = tech && await repo.get('companies', tech.companyId).catch(() => null);
    if (company) out.set(id, company.name);
    else if (tech) out.set(id, tech.displayName);
  }));
  return out;
}
