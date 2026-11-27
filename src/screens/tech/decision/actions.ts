import type { AppSession } from '../../../app/context.svelte';
import type { Repository } from '../../../data/repository';
import type { ServiceDecision, SharedCase, VisitOutcome } from '../../../domain';

export async function requestDecisionReview(repo: Repository, session: AppSession, record: SharedCase, decision: ServiceDecision) {
  if (!session.can('message.send') || session.membership.technicianId !== record.technicianId) throw new Error('Access denied');
  const reason = decision.kind === 'stop' ? decision.summary : 'A stop rule applies to this case.';
  const stop = decision.kind === 'stop' || decision.stopRuleIds.length > 0;
  await repo.put('messages', {
    id: crypto.randomUUID(), caseId: record.id, from: { role: session.role.id, id: record.technicianId },
    text: stop ? 'Work stopped on site. ' + reason + ' Please confirm the next step.'
      : 'Please review the service decision and confirm the next step for this case.',
    kind: 'info_request', at: new Date().toISOString(), draftOrigin: null,
  });
}

/** Refresh the visit before writing; it may have been reassigned or closed on another device. */
export async function recordVisitOutcome(repo: Repository, session: AppSession, record: SharedCase, outcome: VisitOutcome) {
  if (!session.can('case.capture') || session.membership.technicianId !== record.technicianId) return false;
  const visit = await repo.get('visits', record.visitId);
  if (!visit || visit.technicianId !== record.technicianId || visit.workOrderId !== record.workOrderId
    || visit.status !== 'on_site' || !session.can('case.capture') || session.membership.technicianId !== record.technicianId) return false;
  await repo.put('visits', { ...visit, outcome });
  return true;
}
