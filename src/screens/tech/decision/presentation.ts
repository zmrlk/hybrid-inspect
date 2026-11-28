import { VISIT_OUTCOMES, type VisitOutcome } from '../../../domain';
import type { StepState } from '../../../ui';

const fixtureCodes: Record<string, string> = {
  fa_aw9_clean_hx: 'FA-104', fa_bd2_group_gasket: 'FA-208', stop_dry_run: 'SR-04',
};

/** Manufacturer codes identify catalog actions and stop rules; unknown IDs are shown verbatim. */
export function displayCode(id: string): string {
  return Object.hasOwn(fixtureCodes, id) ? fixtureCodes[id] : id;
}

export const progress: { label: string; state: StepState; href?: string }[] = [
  { label: 'Arrive', state: 'done', href: '#/tech/today' }, { label: 'Capture', state: 'done', href: '#/tech/capture' },
  { label: 'Check', state: 'done', href: '#/tech/check' }, { label: 'Leaves', state: 'done', href: '#/tech/approve' },
  { label: 'Decision', state: 'current' }, { label: 'Close', state: 'todo' },
];

export const outcomeLabels: Record<VisitOutcome, string> = {
  fixed: 'Fixed', parts_needed: 'Parts needed', escalated: 'Escalate',
  not_covered_quoted: 'Not covered · quoted', customer_action: 'Customer action', no_access: 'No access',
};

export const repairOutcomes: VisitOutcome[] = ['fixed', 'parts_needed', 'escalated'];

export const allOutcomeOptions = VISIT_OUTCOMES.map(value => ({ value, label: outcomeLabels[value] }));
