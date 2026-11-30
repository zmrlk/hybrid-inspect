import { t } from '../../../lib/i18n/index.svelte';
import { s } from './strings';
import { VISIT_OUTCOMES, type EvidenceKind, type ServiceDecision, type VisitOutcome } from '../../../domain';
import type { StepState } from '../../../ui';

export function progress(): { label: string; state: StepState; href?: string }[] {
  return [
    { label: t('case.step.arrive'), state: 'done', href: '#/tech/today' },
    { label: t('case.step.capture'), state: 'done', href: '#/tech/capture' },
    { label: t('case.step.check'), state: 'done', href: '#/tech/check' },
    { label: t('case.step.leaves'), state: 'done', href: '#/tech/approve' },
    { label: t('case.step.decision'), state: 'current' },
    { label: t('case.step.close'), state: 'todo' },
  ];
}

export const outcomeLabels: Record<VisitOutcome, string> = {
  get fixed() { return s.fixed; },
  get parts_needed() { return s.partsNeeded; },
  get escalated() { return s.escalateOutcome; },
  get not_covered_quoted() { return s.quoted; },
  get customer_action() { return s.customerAction; },
  get no_access() { return s.noAccess; },
};

export const repairOutcomes: VisitOutcome[] = ['fixed', 'parts_needed', 'escalated'];

export const allOutcomeOptions = () => VISIT_OUTCOMES.map(value => ({ value, label: outcomeLabels[value] }));

const evidenceKeys = {
  nameplate_photo: 'evidenceNameplatePhoto',
  serial_matches_card: 'evidenceSerialMatchesCard',
  commissioning_record: 'evidenceCommissioningRecord',
  service_in_time: 'evidenceServiceInTime',
  reported_within_deadline: 'evidenceReportedWithinDeadline',
  failed_part_kept: 'evidenceFailedPartKept',
  failure_description: 'evidenceFailureDescription',
  purchase_proof: 'evidencePurchaseProof',
} as const satisfies Record<EvidenceKind, keyof typeof s>;

export function evidenceLabel(kind: EvidenceKind) {
  return s[evidenceKeys[kind]];
}

/** Localized warranty status of a decision. */
export function warrantyLabel(status: ServiceDecision['warranty']['status']): string {
  return { COVERED: s.warrantyCovered, NOT_COVERED: s.warrantyNotCovered, NEEDS_REVIEW: s.warrantyNeedsReview, INSUFFICIENT_EVIDENCE: s.warrantyInsufficient }[status];
}
