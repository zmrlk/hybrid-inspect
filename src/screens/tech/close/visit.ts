import { strings as s } from './strings';
import { evidenceNotes, checkClaim } from '../../../ai/claim-check/check';
import { buildVisitReport, reportContact, technicalPart } from '../../../ai/visit-report/report';
import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
import { EVIDENCE_KINDS, type EvidenceKind, type RoleId, type Visit, type VisitOutcome, type WarrantyClaim } from '../../../domain';
import type { Repository } from '../../../data/repository';

export const outcomeLabels: Record<VisitOutcome, string> = {
  get fixed() { return s.outcomeFixed; }, get parts_needed() { return s.outcomeParts; }, get escalated() { return s.outcomeEscalated; },
  get not_covered_quoted() { return s.outcomeQuote; }, get customer_action() { return s.outcomeCustomer; }, get no_access() { return s.outcomeNoAccess; },
};

/** Resolve the approved case and only records belonging to its technician and work order. */
export async function loadVisit(repo: Repository, caseId: string, technicianId: string | null, networkId: string) {
  const shared = await repo.get('cases', caseId);
  if (!shared?.visitId || !shared.workOrderId || !technicianId || shared.technicianId !== technicianId) return null;
  const [visit, order, device, van, deliveries] = await Promise.all([
    repo.get('visits', shared.visitId), repo.get('workOrders', shared.workOrderId), repo.get('devices', shared.deviceId),
    repo.list('partStock', { ownerId: technicianId, location: 'van', networkId }),
    repo.list('partShipments', { toTechnicianId: technicianId, workOrderId: shared.workOrderId }),
  ]);
  if (!visit || !order || !device || visit.technicianId !== technicianId || order.assignedTechnicianId !== technicianId
    || visit.workOrderId !== order.id || order.deviceId !== device.id || order.networkId !== networkId || device.networkId !== networkId) return null;
  const claimId = shared.claimId ?? order.claimId;
  const [pack, claim] = await Promise.all([
    repo.get('devicePacks', device.packId), claimId ? repo.get('claims', claimId) : null,
  ]);
  if (!pack || (claimId && (!claim || claim.workOrderId !== order.id || claim.deviceId !== device.id
    || claim.technicianId !== technicianId || claim.networkId !== networkId))) return null;
  return { shared, visit, order, device, pack, claim, van: van.filter((s) => s.fits.includes(device.model)),
    deliveries: deliveries.filter((d) => d.networkId === networkId && (d.status === 'requested' || d.status === 'shipped')) };
}

/** Outcomes offered when closing a visit. The others are recorded from the decision screen. */
export const closeOutcomes = ['fixed', 'not_covered_quoted', 'parts_needed'] as const satisfies readonly VisitOutcome[];

export type VisitData = NonNullable<Awaited<ReturnType<typeof loadVisit>>>;
export type FailedPart = 'unrecorded' | 'discarded' | 'van' | 'site' | 'returned';

export function draftClaim(data: VisitData, disposition: FailedPart, partNumber: string, role: RoleId): WarrantyClaim {
  const { shared, visit, order, device, claim, pack } = data;
  const fromRecord: Partial<Record<EvidenceKind, boolean>> = {
    serial_matches_card: device.serialNumber === device.serialOnWarrantyCard,
    commissioning_record: device.commissioningRecord,
    service_in_time: pack.serviceIntervalMonths === null || device.serviceHistory.length > 0,
    reported_within_deadline: !!order.failureAt, failure_description: !!shared.payload.card.symptom?.trim(),
  };
  const evidence = Object.fromEntries(EVIDENCE_KINDS.map((kind) => [kind,
    claim?.evidence[kind] ?? { present: !!fromRecord[kind], caseId: kind === 'failure_description' ? shared.id : null, note: null },
  ])) as WarrantyClaim['evidence'];
  const kept = disposition === 'van' || disposition === 'site' || disposition === 'returned';
  const failedPartKept = kept && partNumber.trim() ? { partNumber: partNumber.trim(), keptAt: disposition } : null;
  evidence.failed_part_kept = { present: !!failedPartKept, caseId: shared.id, note: disposition === 'discarded' ? 'Failed part discarded.' : null };
  return {
    id: claim?.id ?? visit.id, networkId: order.networkId, workOrderId: order.id,
    deviceId: device.id, technicianId: visit.technicianId, caseIds: [...new Set([...(claim?.caseIds ?? []), shared.id])],
    status: claim?.status ?? 'draft', failureAt: claim?.failureAt ?? order.failureAt, reportedAt: claim?.reportedAt ?? order.reportedAt,
    evidence, failedPartKept, check: claim?.check ?? null, decision: claim?.decision ?? null, infoRequests: claim?.infoRequests ?? [],
    history: claim?.history ?? [{ status: 'draft', at: new Date().toISOString(), by: { role, id: visit.technicianId } }],
  };
}

export function missingEvidence(data: VisitData, claim: WarrantyClaim) {
  return evidenceNotes({ claim, device: data.device, pack: data.pack }).filter((n) => n.level === 'missing');
}

/** Save A4 completeness without requesting a cloud coverage decision during visit close. */
export async function assessedDraft(data: VisitData, claim: WarrantyClaim) {
  const { check } = await checkClaim({ claim, device: data.device, pack: data.pack, cards: [data.shared.payload.card] }, null, null);
  return { ...claim, check };
}

/** A8 joins the site contact on the device. This screen never approves the technical part for cloud use. */
export async function localReport(data: VisitData, visit: Pick<Visit, 'partsUsed' | 'outcome'>, drafts: DraftStore) {
  const { shared, device, order } = data;
  const draft = await drafts.load(shared.id);
  const localSite = draft?.visitId === data.visit.id && draft.workOrderId === order.id && draft.deviceId === device.id ? draft.site : null;
  const technical = technicalPart({ visit, device, card: shared.payload.card, decision: shared.decision,
    partNames: Object.fromEntries(data.van.map((s) => [s.partNumber, s.name])) });
  return buildVisitReport({ visitId: data.visit.id, date: data.visit.completedAt ?? data.visit.arrivedAt, technical,
    contact: reportContact(null, localSite ?? shared.payload.site ?? order.site) });
}
