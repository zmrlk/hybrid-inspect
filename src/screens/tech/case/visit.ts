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
export async function readVisitCase(app: AppContext): Promise<VisitCase | null> {
  const { repo, activeCaseId: id, technicianId } = app;
  if (!technicianId) return null;
  const [shared = null] = await repo.list('cases', { technicianId, id });
  const draft = shared ? null : await app.drafts.load(id);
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

export const stages = ['Arrive', 'Capture', 'Check', 'Leaves', 'Decision', 'Close'];

const actions = {
  arrive: { index: 0, title: 'Confirm arrival', items: ['Match the serial number on the device.', 'Confirm the reported symptom with the site contact.'], label: 'Confirm arrival', route: '' },
  capture: { index: 1, title: 'Capture the device', items: ['Photograph the device or its nameplate.', 'Add a short note about the reported fault.'], label: 'Open Capture', route: '#/tech/capture' },
  retake: { index: 1, title: 'Retake the photo', items: ['Keep the device and nameplate in focus.', 'Replace the original photo before running the check again.'], label: 'Retake photo', route: '#/tech/capture' },
  check: { index: 2, title: 'Check the photo', items: ['Check the photo quality and device details.', 'Review the local service card and any privacy findings.'], label: 'Open Check', route: '#/tech/check' },
  mask: { index: 3, title: 'Prepare the export', items: ['Review personal details in the photo and note.', 'Mask the photo and check the resulting copy.'], label: 'Review masks', route: '#/tech/mask' },
  approve: { index: 3, title: 'Approve the export', items: ['Review the masked photo and service card.', 'Approve the details you want to share.'], label: 'Review export', route: '#/tech/approve' },
  decision: { index: 4, title: 'Review the service decision', items: ['Open the approved case.', 'Review the decision and its manufacturer sources.'], label: 'Open Decision', route: '#/tech/decision' },
  close: { index: 5, title: 'Record the visit outcome', items: ['Review what was done during this visit.', 'Record the outcome and any follow-up.'], label: 'Open Close', route: '#/tech/close' },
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
      || !app.session.can('case.capture')) throw new Error('Visit unavailable');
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
