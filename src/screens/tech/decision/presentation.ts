import { VISIT_OUTCOMES, type VisitOutcome } from '../../../domain';
import type { StepState } from '../../../ui';

const fixtureCodes: Record<string, string> = {
  case_hp_0001: 'C-2284', case_es_0002: 'C-2288', case_ip_0003: 'C-2291',
  fa_aw9_clean_hx: 'FA-104', fa_bd2_group_gasket: 'FA-208', stop_dry_run: 'SR-04',
};

/** Only the published demo records have short display codes. Routing keeps the repository ID. */
export function displayCode(id: string): string {
  return Object.hasOwn(fixtureCodes, id) ? fixtureCodes[id] : id;
}

export const progress: { label: string; state: StepState }[] = [
  { label: 'Arrive', state: 'done' }, { label: 'Capture', state: 'done' },
  { label: 'Check', state: 'done' }, { label: 'Leaves', state: 'done' },
  { label: 'Decision', state: 'current' }, { label: 'Close', state: 'todo' },
];

export const outcomeLabels: Record<VisitOutcome, string> = {
  fixed: 'Fixed', parts_needed: 'Parts needed', escalated: 'Escalate',
  not_covered_quoted: 'Not covered · quoted', customer_action: 'Customer action', no_access: 'No access',
};

export const repairOutcomes: VisitOutcome[] = ['fixed', 'parts_needed', 'escalated'];

export const allOutcomeOptions = VISIT_OUTCOMES.map(value => ({ value, label: outcomeLabels[value] }));
