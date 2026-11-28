import type { ActiveCaseDraft } from '../../../domain';
import type { Repository } from '../../../data/repository';
import { caseCode } from '../../../lib/format/caseCode';
import type { StepState } from '../../../ui';

const STEPS = ['Arrive', 'Capture', 'Check', 'Leaves', 'Decision', 'Close'] as const;

export interface CaseHeader {
  caseId: string; time: string; model: string; serial: string;
  steps: { label: string; state: StepState }[];
}

/** Props for the case pass card; the card read wins over the device record once the technician has one. */
export async function caseHeader(repo: Repository, draft: ActiveCaseDraft, current: 'Capture' | 'Check'): Promise<CaseHeader> {
  const visit = draft.visitId ? await repo.get('visits', draft.visitId).catch(() => null) : null;
  const workOrderId = draft.workOrderId ?? visit?.workOrderId ?? null;
  const deviceId = draft.deviceId ?? (workOrderId ? (await repo.get('workOrders', workOrderId).catch(() => null))?.deviceId : null);
  const device = deviceId ? await repo.get('devices', deviceId).catch(() => null) : null;
  const at = new Date(visit?.plannedStart ?? draft.startedAt);
  const index = STEPS.indexOf(current);
  return {
    caseId: caseCode(draft),
    time: at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
    model: draft.card.equipment ?? device?.model ?? 'Model missing',
    serial: draft.card.serialNumber ?? device?.serialNumber ?? 'S/N missing',
    steps: STEPS.map((label, i) => ({ label, state: i < index ? 'done' : i === index ? 'current' : 'todo' })),
  };
}
