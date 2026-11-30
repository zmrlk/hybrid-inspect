import { strings as s } from './strings';
import { t } from '../../../lib/i18n/index.svelte';
import type { ActiveCaseDraft } from '../../../domain';
import { matchPack } from '../../../domain/packs/match';
import type { Repository } from '../../../data/repository';
import { caseCode } from '../../../lib/format/caseCode';
import type { StepState } from '../../../ui';

const STEPS = ['case.step.arrive', 'case.step.capture', 'case.step.check', 'case.step.leaves', 'case.step.decision', 'case.step.close'] as const;

export interface CaseHeader {
  caseId: string; time: string; model: string; serial: string;
  steps: { label: string; state: StepState }[];
}

/** Props for the case pass card; the card read wins over the device record once the technician has one. */
export async function caseHeader(repo: Repository, draft: ActiveCaseDraft, current: 'Capture' | 'Check'): Promise<CaseHeader> {
  const visit = draft.visitId ? await repo.get('visits', draft.visitId).catch(() => null) : null;
  const workOrderId = draft.workOrderId ?? visit?.workOrderId ?? null;
  const deviceId = draft.deviceId ?? (workOrderId ? (await repo.get('workOrders', workOrderId).catch(() => null))?.deviceId : null);
  const device = deviceId && !deviceId.startsWith('local_device_') ? await repo.get('devices', deviceId).catch(() => null) : null;
  const at = new Date(visit?.plannedStart ?? draft.startedAt);
  const model = draft.card.equipment ?? device?.model ?? null;
  const serial = draft.card.serialNumber ?? device?.serialNumber ?? null;
  const packs = model ? await repo.list('devicePacks').catch(() => []) : [];
  const match = matchPack(packs, { model, serialNumber: serial });
  const maker = match.status === 'matched' ? match.pack.manufacturer : null;
  const index = STEPS.indexOf(current === 'Capture' ? 'case.step.capture' : 'case.step.check');
  return {
    caseId: caseCode(draft),
    time: at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
    get model() { return !model ? s.missingModel : maker && !model.startsWith(maker) ? maker + ' ' + model : model; },
    get serial() { return serial ?? s.missingSerial; },
    get steps(): CaseHeader['steps'] {
      return STEPS.map((key, i) => ({ label: t(key), state: i < index ? 'done' : i === index ? 'current' : 'todo' }));
    },
  };
}
