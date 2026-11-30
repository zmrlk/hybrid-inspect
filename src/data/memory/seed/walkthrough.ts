import { parse, ServiceDecisionSpec, type AuditEvent, type SharedCase, type Visit, type WarrantyClaim } from '../../../domain';
import decisions from '../../../../contracts/examples/decisions-other-kinds.json';
import { PROTOTYPE_CASE_CODES, prototypeRevision } from './prototype';
import type { DemoSeed } from '../../repository';

const technicianId = 'tech_01';
const fixture = { origin: 'demo_fixture', ms: 0, bytesSent: 0 } as const;
const missing = ['nameplate_photo', 'commissioning_record'] as const;

function byId<T extends { id: string }>(records: readonly T[], id: string | null): T {
  const record = records.find(item => item.id === id);
  if (!record) throw new Error('Missing walkthrough template: ' + id);
  return record;
}

function replaceRecords<T extends { id: string }>(records: readonly T[], replacements: T[]): T[] {
  const replaced = new Set(replacements.map(record => record.id));
  return [...replacements, ...records.filter(record => !replaced.has(record.id))];
}

function fixtureCase(source: SharedCase, id: string, approvedAt: string, decidedAt: string): SharedCase {
  const decision = source.decision && {
    ...source.decision, ...fixture, decidedAt,
    docAnswer: { ...source.decision.docAnswer, ...fixture },
  };
  return {
    ...source, id, technicianId, decision, createdAt: approvedAt,
    payload: { ...source.payload, approvedAt, imageStored: false },
  };
}

function dayVisit(source: Visit, record: SharedCase, time: string, status: Visit['status']): Visit {
  return {
    ...source, technicianId, status, plannedStart: time, arrivedAt: status === 'on_site' ? time : null,
    completedAt: null, outcome: null, partsUsed: [], caseIds: [record.id],
  };
}

function draftClaim(template: WarrantyClaim, c: SharedCase, at: string): WarrantyClaim {
  if (!c.workOrderId) throw new Error('Missing walkthrough work order');
  const claim: WarrantyClaim = {
    ...structuredClone(template), id: c.claimId!, workOrderId: c.workOrderId, deviceId: c.deviceId,
    technicianId, caseIds: [c.id], status: 'draft', decision: null, check: null,
    infoRequests: [], history: [{ status: 'draft', at, by: { role: 'tech_owner', id: technicianId } }],
  };
  for (const entry of Object.values(claim.evidence)) {
    if (entry.caseId) entry.caseId = c.id;
  }
  return claim;
}

export function applyWalkthrough(seed: DemoSeed, day: Date): void {
  const at = (hour: number, minute: number) =>
    new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute).toISOString();
  const heat = byId(seed.cases!, 'case_hp_0001');
  const espresso = byId(seed.cases!, 'case_es_0002');
  const pump = byId(seed.cases!, 'case_ip_0003');
  const heatOrder = byId(seed.workOrders!, heat.workOrderId);
  const espressoOrder = byId(seed.workOrders!, espresso.workOrderId);
  const pumpOrder = byId(seed.workOrders!, pump.workOrderId);
  const noonVisit = byId(seed.visits!, 'visit_0010');
  const noonOrder = byId(seed.workOrders!, noonVisit.workOrderId);
  const pumpDevice = byId(seed.devices!, pump.deviceId);
  const hp = fixtureCase(heat, PROTOTYPE_CASE_CODES.case_hp_0001, at(8, 34), at(8, 36));
  const es = fixtureCase(espresso, PROTOTYPE_CASE_CODES.case_es_0002, at(10, 4), at(10, 7));
  const ip = fixtureCase(pump, PROTOTYPE_CASE_CODES.case_ip_0003, at(10, 17), at(10, 19));
  const evidenceDecision = parse(ServiceDecisionSpec, decisions.ServiceDecision.find(d => d.kind === 'collect_evidence'));
  const retake = fixtureCase({
    ...pump, visitId: noonVisit.id, workOrderId: noonOrder.id, deviceId: noonOrder.deviceId,
    claimId: 'claim_hx_2290', decision: evidenceDecision,
  }, 'C-2290', at(12, 1), at(12, 2));

  const site = { ...heatOrder.site!, contactPhone: '555-0142' };
  hp.payload.site = { addressLine: site.addressLine, postalCode: site.postalCode, city: site.city,
    contactName: null, contactPhone: null, accessNotes: null };
  hp.payload.card = { ...hp.payload.card, equipment: 'Tavmelby AW-9', symptom: 'E-HP stop after 20 min; fins blocked',
    workDone: 'Cleaned outdoor coil, checked fan', nextStep: 'Clean outdoor coil and check fan' };
  hp.decision!.partsAvailability = [{ partNumber: 'AW9-HC-01', name: 'Drain heater cable', inVan: 1, inWarehouse: 8 }];
  es.decision!.partsAvailability[0] = { ...es.decision!.partsAvailability[0], name: 'Gasket', inWarehouse: 0 };
  ip.decision!.partsAvailability[0].inWarehouse = 2;
  es.payload.card.equipment = 'Brevaro Duo 2';
  ip.payload.card.equipment = 'Halvorn HX-850';
  const model = 'HX-1200 Mk II';
  const reason = 'Glare on nameplate';
  retake.payload = {
    ...retake.payload, site: null, device: { model, serialNumber: null },
    card: { equipment: 'Halvorn ' + model, serialNumber: null, symptom: reason, workDone: null,
      nextStep: 'Request readable nameplate and commissioning protocol.', severity: null },
  };
  const decision = retake.decision!;
  decision.summary = retake.payload.card.nextStep!;
  decision.missingEvidence = [...missing];
  decision.docAnswer.question = 'What evidence does the HX-1200 claim still need?';
  decision.docAnswer.answer = decision.summary;
  decision.warranty.reason = decision.summary;
  decision.warranty.missingEvidence = [...missing];

  seed.cases = [hp, es, ip, retake];
  seed.visits = replaceRecords(seed.visits!, [
    dayVisit(byId(seed.visits!, heat.visitId), hp, at(8, 30), 'on_site'),
    dayVisit(byId(seed.visits!, espresso.visitId), es, at(10, 0), 'planned'),
    dayVisit(byId(seed.visits!, pump.visitId), ip, at(10, 15), 'on_site'),
    dayVisit(noonVisit, retake, at(12, 0), 'planned'),
  ]);
  seed.workOrders = replaceRecords(seed.workOrders!, [
    { ...heatOrder, site, assignedTechnicianId: technicianId, status: 'in_progress' },
    { ...espressoOrder, priority: 'normal', assignedTechnicianId: technicianId, status: 'scheduled' },
    { ...pumpOrder, assignedTechnicianId: technicianId, status: 'in_progress' },
    { ...noonOrder, reportedSymptom: reason, assignedTechnicianId: technicianId, claimId: retake.claimId },
  ]);
  seed.devices = replaceRecords(seed.devices!, [
    { ...byId(seed.devices!, heat.deviceId), warrantyUntil: '2029-03-14' },
    { ...byId(seed.devices!, espresso.deviceId), warrantyUntil: '2028-09-02' },
    { ...pumpDevice, warrantyUntil: '2028-02-02' },
    { ...pumpDevice, id: noonOrder.deviceId, model, serialNumber: 'Unreadable', serialOnWarrantyCard: null,
      commissionedAt: null, commissioningRecord: false, purchaseDate: null, warrantyUntil: null, serviceHistory: [] },
  ]);

  const templateClaim = byId(seed.claims!, pump.claimId!);
  const stopClaim = draftClaim(templateClaim, ip, at(10, 20));
  const missingClaim = draftClaim(templateClaim, retake, at(12, 2));
  missingClaim.failureAt = at(3, 10);
  missingClaim.reportedAt = at(11, 30);
  for (const entry of Object.values(missingClaim.evidence)) entry.note = null;
  for (const kind of [...missing, 'serial_matches_card'] as const) missingClaim.evidence[kind] = { present: false, caseId: null, note: null };
  // The stop case is sent live on camera; this claim is already with the network, so its desk has a decision waiting.
  missingClaim.status = 'submitted';
  missingClaim.history.push({ status: 'submitted', at: at(12, 3), by: { role: 'tech_owner', id: technicianId } });
  seed.claims = [stopClaim, missingClaim];
  for (const c of seed.cases) c.payload.version = prototypeRevision(c, seed.claims.find(claim => claim.id === c.claimId));
  seed.partShipments = [];
  byId(seed.companies!, 'co_tech_01').name = 'Rivera Service';
  const technician = byId(seed.technicians!, technicianId);
  technician.authorizations.push({ manufacturer: 'Velqorvex', family: 'washing_machine', level: 'installer',
    validUntil: '2027-12-31', grantedBy: 'net_admin_01' });
  technician.displayName = 'Sam Rivera';
  const expiry = new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate() + 14));
  technician.certifications = technician.certifications.map(certification => certification.kind === 'f_gas'
    ? { ...certification, number: 'UDT-FG-4419', validUntil: expiry.toISOString().slice(0, 10) }
    : certification);
  seed.messages = [
    { id: 'msg_2284_tech', caseId: hp.id, at: at(8, 35), from: { role: 'tech_owner', id: technicianId },
      kind: 'text', draftOrigin: 'demo_fixture', text: 'Uploaded masked photo and controller log for AW-9. Outdoor fins blocked by leaves; ΔT at 11.2 K.' },
    { id: 'msg_2284_network', caseId: hp.id, at: at(8, 38), from: { role: 'net_admin', id: 'elena_rostova' },
      kind: 'text', draftOrigin: 'demo_fixture', text: 'Procedure FA-104 confirmed for AW9-25-1182. Rinse outdoor coil at low pressure and verify ΔT drops below 8.0 K.' },
  ];
  const event = (id: string, action: AuditEvent['action'], time: string, summary: string): AuditEvent => ({
    id, action, at: time, summary, target: { kind: 'case', id: hp.id }, networkId: heatOrder.networkId,
    actor: { uid: 'uid_owner', roleIds: ['tech_owner'], technicianId }, before: null, after: null,
  });
  seed.auditEvents = [
    event(hp.id + '__approved', 'payload.approved', hp.createdAt, 'Technician approved the masked export.'),
    event(hp.id + '__diagnosed', 'decision.made', at(8, 36), 'Procedure FA-104. AW-9 Manual p. 14 and Warranty p. 3 (Covered).'),
    event(hp.id + '__verified', 'device.read', at(8, 48), 'Controller read-back verified. E-HP cleared · ΔT 11.2 K → 5.1 K · Fan 780 rpm.'),
  ];
}
