import { strings as s } from './strings';
import { locale } from '../../../lib/i18n/index.svelte';
import { evidenceNotes } from '../../../ai/claim-check/check';
import { buildAuditEvent, withAudit, type AuditContext } from '../../../data/audit/events';
import type { Repository, Unsubscribe } from '../../../data/repository';
import {
  assertTransition, type ClaimStatus, type Device, type DevicePack, type EvidenceKind,
  type PartStock, type Permission, type RoleId, type SharedCase, type WarrantyClaim,
} from '../../../domain';

type Pack = Pick<DevicePack, 'claimDeadlineHours' | 'serviceIntervalMonths' | 'serialPattern'>;
type Tone = 'success' | 'attention' | 'danger';

export interface EvidenceRow {
  key: string;
  ok: boolean;
  label: string;
  tag: string;
  tone: Tone;
  /** Evidence kinds a request for this row asks the technician for. */
  request: EvidenceKind[];
}

const day = () => new Intl.DateTimeFormat(locale() === 'pl' ? 'pl-PL' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

function duration(from: string, to: string): string {
  const minutes = Math.round((Date.parse(to) - Date.parse(from)) / 60_000);
  return s.elapsed(Math.floor(minutes / 60), minutes % 60);
}

const locations = { site: 'siteLocation', van: 'vanLocation', returned: 'returnedLocation' } as const;


/**
 * The five evidence lines of the claim view. Completeness comes from the A4 rules in code
 * ({@link evidenceNotes}), so a flag the technician set does not count when the records contradict it.
 */
export function evidenceRows(claim: WarrantyClaim, device: Device, pack: Pack, partName?: string): EvidenceRow[] {
  const missing = new Set(evidenceNotes({ claim, device, pack }).filter(n => n.level === 'missing').map(n => n.evidence));
  const lacks = (...kinds: EvidenceKind[]) => kinds.filter(kind => missing.has(kind));
  const row = (key: string, kinds: EvidenceKind[], ok: [string, string], missingLabel: string): EvidenceRow => {
    const request = lacks(...kinds);
    return request.length
      ? { key, ok: false, label: missingLabel, tag: s.missingTag, tone: 'attention', request }
      : { key, ok: true, label: ok[0], tag: ok[1], tone: 'success', request };
  };
  const reported = claim.failureAt && claim.reportedAt ? duration(claim.failureAt, claim.reportedAt) : s.completeTag;
  const service = pack.serviceIntervalMonths === 12 ? s.annualService : s.timelyService;
  const part = claim.failedPartKept;
  const rows = [
    row('deadline', ['reported_within_deadline'], [s.reportWindow(pack.claimDeadlineHours), reported], s.reportWindow(pack.claimDeadlineHours)),
    row('service', ['service_in_time'], [service, s.completeTag], service),
    row('serial', ['nameplate_photo', 'serial_matches_card'], [s.serialEvidence(device.serialNumber), s.matchTag], s.nameplatePhoto),
    row('commissioning', ['commissioning_record'],
      [device.commissionedAt ? s.commissionedDate(day().format(new Date(device.commissionedAt))) : s.commissioningRecord, s.completeTag], s.commissioningRecord),
    row('part', ['failed_part_kept'],
      [s.keptEvidence(partName ?? part?.partNumber ?? s.failedPart, part ? s[locations[part.keptAt]] : '').trim(), s.keptTag], s.partEvidence),
  ];
  const extra = lacks('failure_description', 'purchase_proof').map(kind => row(kind, [kind], ['', ''],
    kind === 'failure_description' ? s.failureDescription : s.purchaseProof));
  return [...rows, ...extra];
}

export type Outcome = 'accepted' | 'rejected' | 'unjustified';

export interface Verdict {
  tone: 'success' | 'stop' | 'attention';
  label: string;
  title: string;
  quote: string | null;
  pdfPage: number | null;
  /** What the officer's main action records; `needs_info` asks the technician for evidence. */
  suggested: Outcome | 'needs_info';
}

const coverage = { COVERED: 'accepted', NOT_COVERED: 'unjustified', NEEDS_REVIEW: 'needs_info', INSUFFICIENT_EVIDENCE: 'needs_info' } as const;

/**
 * The suggestion shown beside the evidence: the claim check when one ran, otherwise the warranty
 * verdict of the approved case. Missing evidence always turns it into a request for that evidence.
 */
export function verdict(claim: WarrantyClaim, shared: SharedCase | null, rows: EvidenceRow[]): Verdict {
  const warranty = shared?.decision?.warranty;
  const clause = claim.check?.clause ?? (warranty?.pdfPage && warranty.quote ? { pdfPage: warranty.pdfPage, quote: warranty.quote } : null);
  const quote = clause?.quote ?? null;
  const pdfPage = clause?.pdfPage ?? null;
  const page = pdfPage ? s.verdictPage(pdfPage) : '';
  const missing = rows.filter(r => !r.ok);
  if (missing.length) {
    const nameplate = missing.some(r => r.key === 'serial');
    return { tone: 'attention', label: s.needsInfo, title: nameplate ? s.requestNameplate : s.requestMissing, quote, pdfPage, suggested: 'needs_info' };
  }
  const suggested = claim.check?.suggestedStatus ?? (warranty ? coverage[warranty.status] : 'needs_info');
  if (suggested === 'unjustified') {
    const reason = claim.check?.userActionOrExclusion ?? warranty?.reason ?? s.exclusion;
    return { tone: 'stop', label: s.excludedLabel(page), title: reason, quote, pdfPage, suggested };
  }
  if (suggested === 'rejected') return { tone: 'stop', label: s.notCoveredLabel(page), title: warranty?.reason ?? s.outsideTerms, quote, pdfPage, suggested };
  if (suggested === 'accepted') return { tone: 'success', label: s.coveredLabel(page), title: s.coveredTitle, quote, pdfPage, suggested };
  return { tone: 'attention', label: s.reviewLabel, title: s.requestMore, quote, pdfPage, suggested };
}

/**
 * Watches the warehouse line of the part the technician kept. Without `parts.read` nothing is queried,
 * because the rules deny that role every part stock read and the card shows no stock.
 */
export function watchKeptPartStock(
  repo: Repository, claim: Pick<WarrantyClaim, 'networkId' | 'failedPartKept'> | null, canReadParts: boolean,
  onStock: (stock: PartStock | null) => void,
): Unsubscribe {
  const partNumber = claim?.failedPartKept?.partNumber;
  const networkId = claim?.networkId;
  if (!canReadParts || !partNumber || !networkId) return () => {};
  return repo.subscribe('partStock', { partNumber, location: 'warehouse', networkId }, docs => onStock(docs[0] ?? null));
}

export const statusLabels: Record<ClaimStatus, string> = {
  get draft() { return s.notSent; },
  get submitted() { return s.submitted; },
  get needs_info() { return s.returned; },
  get accepted() { return s.accepted; },
  get rejected() { return s.rejected; },
  get unjustified() { return s.unjustified; },
};

/** `technicianId` is the officer's own membership value: the audit rule compares it with the writer's membership. */
export interface Officer { uid: string; role: RoleId; roleIds: RoleId[]; permissions: readonly Permission[]; networkId: string; technicianId: string | null }

export type Action =
  | { kind: 'decide'; status: Outcome; reason: string; pdfPage: number | null; quote: string | null }
  | { kind: 'request'; missing: EvidenceKind[]; message: string };

export class StaleClaimError extends Error {}

const label = (kind: EvidenceKind) => ({
  nameplate_photo: s.requestNameplatePhoto,
  serial_matches_card: s.requestSerialMatchesCard,
  commissioning_record: s.requestCommissioningRecord,
  service_in_time: s.requestServiceInTime,
  reported_within_deadline: s.requestReportedWithinDeadline,
  failed_part_kept: s.requestFailedPartKept,
  failure_description: s.requestFailureDescription,
  purchase_proof: s.requestPurchaseProof,
})[kind];

export function requestMessage(missing: EvidenceKind[]): string {
  return missing.length ? s.evidenceList(missing.map(label).join(', ')) : s.requestMessage;
}

/**
 * Applies the officer's decision or evidence request to the stored claim, with its audit event.
 * Reads the claim again first, so a second tab or a repeated click cannot decide a claim twice.
 * @throws InvalidTransitionError when the role lacks the permission or the claim is no longer submitted.
 */
export async function applyAction(repo: Repository, claimId: string, officer: Officer, action: Action, at = new Date().toISOString()) {
  const current = await repo.get('claims', claimId);
  if (!current) throw new StaleClaimError(`claim ${claimId} not found`);
  const to: ClaimStatus = action.kind === 'decide' ? action.status : 'needs_info';
  assertTransition('claim', current.status, to, officer.permissions);
  const ctx: AuditContext = { networkId: officer.networkId, at, actor: { uid: officer.uid, roleIds: officer.roleIds, technicianId: officer.technicianId } };
  const history = [...current.history, { status: to, at, by: { role: officer.role, id: officer.uid } }];
  if (action.kind === 'decide') {
    const { reason, pdfPage, quote } = action;
    const decided: WarrantyClaim = { ...current, status: to, history,
      decision: { status: action.status, reason, pdfPage, quote, decidedBy: officer.uid, decidedAt: at } };
    // The Firestore rule lets a claim change to a decision only when `<claimId>__decided` exists,
    // so the event is written first under that id and the claim after it.
    const event = { ...await buildAuditEvent(ctx, 'claim.decided', { kind: 'claim', id: current.id }, current.status, to), id: `${current.id}__decided` };
    await repo.put('auditEvents', event);
    await repo.put('claims', decided);
    return event;
  }
  const next: WarrantyClaim = { ...current, status: to, history,
    infoRequests: [...current.infoRequests, { missing: action.missing, message: action.message, at, by: officer.uid }] };
  const event = await buildAuditEvent(ctx, 'claim.info_requested', { kind: 'claim', id: current.id }, current.status, to);
  return withAudit(repo, event, () => repo.put('claims', next));
}

