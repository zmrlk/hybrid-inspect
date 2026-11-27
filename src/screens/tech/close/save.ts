import type { AppSession } from '../../../app/context.svelte';
import type { Repository } from '../../../data/repository';
import { assertTransition, type VisitOutcome, type WarrantyClaim } from '../../../domain';
import { missingEvidence, type VisitData } from './visit';

interface CloseRequest {
  visitId: string;
  outcome: VisitOutcome;
  partsUsed: { stockId: string; qty: number }[];
  workOrderUpdate: { status: 'resolved' | 'second_visit_needed' };
  claimDraft?: WarrantyClaim;
}

/** Visit completion and stock consumption must succeed together, including after a lost response. */
export async function completeVisit(repo: Repository, data: VisitData, outcome: VisitOutcome,
  quantities: Record<string, number>, draft: WarrantyClaim | null) {
  const adapter = repo as Repository & { closeVisit?: (input: CloseRequest) => Promise<unknown> };
  if (!adapter.closeVisit) throw new Error('Visit saving is unavailable. Your van stock has not changed.');
  const partsUsed = data.van.filter((s) => quantities[s.id] > 0).map((s) => ({ stockId: s.id, qty: quantities[s.id] }));
  const followUp = ['parts_needed', 'escalated', 'no_access'].includes(outcome);
  await adapter.closeVisit({ visitId: data.visit.id, outcome, partsUsed,
    workOrderUpdate: { status: followUp ? 'second_visit_needed' : 'resolved' }, ...(draft ? { claimDraft: draft } : {}) });
}

/** Consent covers the displayed draft. A changed draft must be reviewed again. */
export async function sendClaim(repo: Repository, data: VisitData, session: AppSession, consent: boolean) {
  if (!data.claim || !session.can('claim.submit')) throw new Error('This claim cannot be sent.');
  const claim = await repo.get('claims', data.claim.id);
  if (!claim || claim.technicianId !== session.membership.technicianId || claim.workOrderId !== data.order.id)
    throw new Error('This claim is no longer available.');
  if (claim.status === 'submitted') return;
  assertTransition('claim', claim.status, 'submitted', session.membership.permissions);
  if (claim.status !== 'draft' || JSON.stringify(claim) !== JSON.stringify(data.claim))
    throw new Error('The claim changed. Reopen the visit to review it.');
  if (missingEvidence(data, claim).length && !consent) throw new Error('Confirm the missing evidence before sending.');
  const at = new Date().toISOString();
  await repo.put('claims', { ...claim, status: 'submitted', history: [...claim.history,
    { status: 'submitted', at, by: { role: session.role.id, id: claim.technicianId } }] });
}
