import { strings as s } from './strings';
import type { AppContext } from '../../../app/context.svelte';
import type { ActiveCaseDraft, Device, SharedCase, Visit, WorkOrder } from '../../../domain';
import { assertTransition } from '../../../domain';

export interface VisitCase {
  id: string;
  visit: Visit;
  order: WorkOrder;
  device: Device;
  draft: ActiveCaseDraft | null;
  shared: SharedCase | null;
}

function linked(record: Pick<ActiveCaseDraft, 'visitId' | 'workOrderId' | 'deviceId'>, visit: Visit, order: WorkOrder) {
  return (!record.visitId || record.visitId === visit.id)
    && (!record.workOrderId || record.workOrderId === order.id)
    && (!record.deviceId || record.deviceId === order.deviceId);
}

/** Today uses the visit id until there is a case. Every link must resolve within the technician's assignment. */
export async function readVisitCase(app: AppContext, loadedDraft?: ActiveCaseDraft | null): Promise<VisitCase | null> {
  const { repo, activeCaseId: id, technicianId } = app;
  if (!technicianId) return null;
  const [shared = null] = await repo.list('cases', { technicianId, id });
  if (shared && !shared.visitId) return null;
  const draft = loadedDraft === undefined ? (shared ? null : await app.drafts.load(id)) : loadedDraft;
  const visitId = shared?.visitId ?? draft?.visitId ?? id;
  const [visit] = await repo.list('visits', { technicianId, id: visitId });
  if (!visit) return null;
  const order = await repo.get('workOrders', visit.workOrderId);
  if (!order || !order.visitIds.includes(visit.id) || order.assignedTechnicianId !== technicianId
      || (shared && !linked(shared, visit, order)) || (draft && !linked(draft, visit, order))) return null;
  const device = await repo.get('devices', order.deviceId);
  if (!device || device.networkId !== order.networkId || device.networkId !== app.session.membership.networkId) return null;
  return { id, visit, order, device, shared, draft };
}

export const stages = ['case.step.arrive', 'case.step.capture', 'case.step.check', 'case.step.leaves', 'case.step.decision', 'case.step.close'] as const;

type CopyKey = Extract<keyof typeof s, string>;

function action(index: number, title: CopyKey, first: CopyKey, second: CopyKey, label: CopyKey, route: string) {
  return {
    index, route,
    get title() { return s[title]; },
    get items() { return [s[first], s[second]]; },
    get label() { return s[label]; },
  };
}

const actions = {
  arrive: action(0, 'confirmArrival', 'arrivalSerial', 'arrivalSymptom', 'confirmArrival', ''),
  capture: action(1, 'captureTitle', 'capturePhoto', 'captureNote', 'openCapture', '#/tech/capture'),
  retake: action(1, 'retakeTitle', 'retakeFocus', 'retakeReplace', 'retakePhoto', '#/tech/capture'),
  check: action(2, 'checkTitle', 'checkDetails', 'checkPrivacy', 'openCheck', '#/tech/check'),
  mask: action(3, 'maskTitle', 'maskReview', 'maskPhoto', 'reviewMasks', '#/tech/mask'),
  approve: action(3, 'approveTitle', 'approveReview', 'approveDetails', 'reviewExport', '#/tech/approve'),
  decision: action(4, 'decisionTitle', 'decisionCase', 'decisionSources', 'openDecision', '#/tech/decision'),
  close: action(5, 'closeTitle', 'closeWork', 'closeOutcome', 'openClose', '#/tech/close'),
};

export function nextAction({ visit, order, shared, draft }: VisitCase) {
  if (visit.status === 'completed' || visit.status === 'cancelled' || order.status === 'cancelled') return null;
  if (visit.status === 'planned' && !draft?.visitId) return actions.arrive;
  if (shared) return shared.decision && shared.decision.kind !== 'stop' ? actions.close : actions.decision;
  if (!draft?.rawPhoto) return actions.capture;
  if (!draft.review) return actions.check;
  if (draft.review.photoCheck !== 'OK') return actions.retake;
  return draft.maskedExport ? actions.approve : actions.mask;
}

/** Creates only the local draft. The work order, visit and device keep their repository identities. */
async function bindDraft(app: AppContext, current: VisitCase) {
  const { id, visit, order, device } = current;
  await navigator.locks.request('capture:' + id, async () => {
    const existing = await app.drafts.load(id);
    if (existing && !linked(existing, visit, order)) throw new Error('Draft assignment changed');
    if (existing?.visitId && existing.workOrderId && existing.deviceId) return;
    const now = new Date().toISOString();
    await app.drafts.save({
      rawPhoto: null, note: '', masks: [], review: null, maskedExport: null, site: null,
      card: { equipment: null, serialNumber: null, symptom: null, workDone: null, nextStep: null, severity: null },
      startedAt: now, ...existing, id, visitId: visit.id, workOrderId: order.id, deviceId: device.id, updatedAt: now,
    });
  });
}

/** Rechecks the step before acting, so an old checklist cannot advance a reassigned or finished visit. */
export async function continueVisit(app: AppContext, displayed: VisitCase) {
  const repo = app.repo;
  const current = await readVisitCase(app);
  if (!current || app.activeCaseId !== displayed.id || app.repo !== repo || current.visit.id !== displayed.visit.id
      || current.order.id !== displayed.order.id || current.device.id !== displayed.device.id
      || !app.session.can('case.capture')) throw new Error(s.visitUnavailable);
  const action = nextAction(current);
  if (!action || action !== nextAction(displayed)) return '';
  if (action === actions.arrive) {
    // Close requires the work order in progress as well as the visit on site; other order states stay as they are.
    const { permissions } = app.session.membership;
    const startOrder = current.order.status === 'open' || current.order.status === 'scheduled';
    assertTransition('visit', current.visit.status, 'on_site', permissions);
    if (startOrder) assertTransition('workOrder', current.order.status, 'in_progress', permissions);
    if (startOrder) await repo.put('workOrders', { ...current.order, status: 'in_progress' });
    await repo.put('visits', { ...current.visit, status: 'on_site', arrivedAt: new Date().toISOString() });
  }
  if (!current.shared) await bindDraft(app, current);
  return action.route;
}
