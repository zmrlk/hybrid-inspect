import { CASE_IMAGE_MAX_BYTES, type CaseImage, type FieldAction, type ServiceDecision, type SharedCase, type StopRule } from './records';

/** A cross-document rule broken by otherwise valid documents. */
export class DomainReferenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainReferenceError';
  }
}

/**
 * Checks a decision against the pack it came from: steps only from an approved action or from
 * cited documents, every referenced action and stop rule must exist.
 */
export function checkDecision(decision: ServiceDecision, actions: readonly FieldAction[], stopRules: readonly StopRule[]): void {
  if (decision.fieldActionId !== null) {
    const action = actions.find((a) => a.id === decision.fieldActionId);
    if (!action) throw new DomainReferenceError(`unknown fieldActionId ${decision.fieldActionId}`);
    if (action.status !== 'approved') throw new DomainReferenceError(`field action ${action.id} is ${action.status}, not approved`);
  }
  for (const ruleId of decision.stopRuleIds) {
    if (!stopRules.some((r) => r.id === ruleId)) throw new DomainReferenceError(`unknown stopRuleId ${ruleId}`);
  }
  if (decision.kind === 'fix_on_site' && decision.fieldActionId === null) throw new DomainReferenceError('fix_on_site needs a fieldActionId');
  if (decision.kind === 'stop' && decision.stopRuleIds.length === 0) throw new DomainReferenceError('stop needs a stop rule');
  if (decision.kind === 'stop' && decision.steps.length > 0) throw new DomainReferenceError('stop must not carry steps');
  if (decision.steps.length > 0 && decision.fieldActionId === null && decision.docAnswer.citations.length === 0) {
    throw new DomainReferenceError('steps need an approved action or a cited document');
  }
}

/** The stored image must be the one the technician approved, within the Firestore size budget. */
export function checkCaseImage(shared: SharedCase, image: CaseImage): void {
  if (!shared.payload.imageStored) throw new DomainReferenceError('payload says no image is stored');
  if (image.sha256 !== shared.payload.imageSha256) throw new DomainReferenceError('image sha256 differs from the approved payload');
  if (image.jpeg.byteLength > CASE_IMAGE_MAX_BYTES) throw new DomainReferenceError('image exceeds the size budget');
}
