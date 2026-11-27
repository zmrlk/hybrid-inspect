import type { AppSession } from '../../../app/context.svelte';
import type { Repository } from '../../../data/repository';
import { assertTransition, type Visit, type VisitOutcome, type WarrantyClaim } from '../../../domain';
import { loadVisit, missingEvidence, type VisitData } from './visit';

interface CloseRequest {
  visitId: string;
  outcome: VisitOutcome;
  partsUsed: Visit['partsUsed'];
  workOrderUpdate: { status: 'resolved' | 'second_visit_needed' };
  claimDraft?: WarrantyClaim;
}

/** Visit completion and stock consumption must succeed together, including after a lost response. */
export async function completeVisit(repo: Repository, data: VisitData, outcome: VisitOutcome,
  partsUsed: Visit['partsUsed'], draft: WarrantyClaim | null) {
  const adapter = repo as Repository & { closeVisit?: (input: CloseRequest) => Promise<unknown> };
  if (!adapter.closeVisit) throw new Error('Visit saving is unavailable. Your van stock has not changed.');
  const followUp = ['parts_needed', 'escalated', 'no_access'].includes(outcome);
  await adapter.closeVisit({ visitId: data.visit.id, outcome, partsUsed,
    workOrderUpdate: { status: followUp ? 'second_visit_needed' : 'resolved' }, ...(draft ? { claimDraft: draft } : {}) });
}

/** Consent covers the displayed draft. A changed draft must be reviewed again. */
function reviewedDraft(claim: WarrantyClaim | null, data: VisitData, session: AppSession) {
  if (!data.claim || !session.can('claim.submit')) throw new Error('This claim cannot be sent.');
  if (!claim || claim.technicianId !== session.membership.technicianId || claim.workOrderId !== data.order.id)
    throw new Error('This claim is no longer available.');
  if (claim.status !== 'draft' || JSON.stringify(claim) !== JSON.stringify(data.claim))
    throw new Error('The claim changed. Reopen the visit to review it.');
  return claim;
}

export async function saveDraftEvidence(repo: Repository, data: VisitData, session: AppSession, updated: WarrantyClaim) {
  const original = reviewedDraft(await repo.get('claims', updated.id), data, session);
  await repo.put('claims', { ...original, failedPartKept: updated.failedPartKept,
    evidence: { ...original.evidence, failed_part_kept: updated.evidence.failed_part_kept }, check: updated.check });
}

export async function sendClaim(repo: Repository, data: VisitData, session: AppSession, consent: boolean) {
  const latest = await loadVisit(repo, data.shared.id, session.membership.technicianId, session.membership.networkId);
  if (!session.can('claim.submit') || !latest?.claim || !data.claim || latest.visit.status !== 'completed')
    throw new Error('This claim cannot be sent.');
  if (latest.claim.id === data.claim.id && latest.claim.status === 'submitted') return;
  const claim = reviewedDraft(latest.claim, data, session);
  const gaps = missingEvidence(latest, claim);
  if (JSON.stringify(gaps) !== JSON.stringify(missingEvidence(data, data.claim)))
    throw new Error('The evidence changed. Reopen the visit to review it.');
  assertTransition('claim', claim.status, 'submitted', session.membership.permissions);
  if (gaps.length && !consent) throw new Error('Confirm the missing evidence before sending.');
  const at = new Date().toISOString();
  await repo.put('claims', { ...claim, status: 'submitted', history: [...claim.history,
    { status: 'submitted', at, by: { role: session.role.id, id: claim.technicianId } }] });
}
