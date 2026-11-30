import type { AppContext } from '../../../app/context.svelte';
import { reviewView } from '../../../ai/decision/stopView';
import type { ActiveCaseDraft } from '../../../domain';
import type { CustomerDirectory } from '../customers/directory';
import { saveDevice } from '../customers/devices';
import { createJob, updateJob } from '../job/jobs';
import { loadDirectory, updateDirectory } from '../customers/directory';
import { cardStopInput } from '../../../rules/cardStop';
import { UnknownPackVersionError } from '../../../rules/stop';
import { caseGate } from '../../../ai/decision/caseGate';
import { canonicalModel, matchPack } from '../../../domain/packs/match';
import { assertCardPrivacy } from '../../../lib/privacy/payload';
import { strings as s } from './strings';

/** Associates a directory device selected in Capture with its local job, including older unlinked drafts. */
function associateJob(directory: CustomerDirectory, draft: ActiveCaseDraft) {
  const job = directory.jobs?.find(row => row.caseId === draft.id);
  if (job && !job.deviceId && !draft.deviceId) {
    const id = 'local_device_' + crypto.randomUUID();
    const withDevice = saveDevice(directory, job.customerId, {
      id, model: job.device, serialNumber: draft.card.serialNumber ?? '', warrantyUntil: null,
    });
    return updateJob(withDevice, job.id, row => ({ ...row, deviceId: id }));
  }
  const device = directory.devices.find(row => row.id === draft.deviceId);
  const owners = directory.customers.filter(row => device && row.deviceIds.includes(device.id) && (!job || job.customerId === row.id));
  if (!device || owners.length !== 1 || (job?.deviceId && job.deviceId !== device.id)) return directory;
  if (job) return job.deviceId ? directory : updateJob(directory, job.id, row => ({ ...row, deviceId: device.id }));
  return createJob(directory, {
    customerId: owners[0].id, deviceId: device.id, device: device.model, kind: 'work_order', fault: '', scheduledAt: '',
  }, { job: crypto.randomUUID(), case: draft.id }, new Date(draft.startedAt));
}

function ownJobDetails(directory: CustomerDirectory, draft: ActiveCaseDraft) {
  const job = directory.jobs?.find(row => row.caseId === draft.id && (!draft.deviceId || row.deviceId === draft.deviceId));
  const device = directory.devices.find(row => row.id === job?.deviceId);
  const customer = job && device && directory.customers.find(row => row.id === job.customerId && row.deviceIds.includes(device.id));
  if (!job || !customer || !device) return null;
  const contacts = [customer.name, ...customer.name.split(/[^\p{L}\p{M}-]+/u), customer.address, customer.email, customer.phone]
    .filter((value): value is string => Boolean(value?.trim()));
  return { job, device, contacts };
}

/** Local notes and job details contribute only matched catalogue rules to the export. */
export async function ownCaseContext(app: AppContext, draft: ActiveCaseDraft) {
  if (draft.visitId || draft.workOrderId || !app.session.can('customer.local')) return null;
  let directory = await loadDirectory(app);
  if (!directory.jobs?.some(job => job.caseId === draft.id && job.deviceId)) {
    if (!draft.deviceId?.startsWith('local_device_') && !directory.jobs?.some(job => job.caseId === draft.id)) return null;
    directory = await updateDirectory(app, fresh => associateJob(fresh, draft));
  }
  const details = ownJobDetails(directory, draft);
  if (!details) return null;
  const { job, device, contacts } = details;
  assertCardPrivacy({ ...draft.card, equipment: device.model }, contacts);
  // A job opened from the customer card has no fault yet; the approved card supplies it for the visit record.
  const fault = draft.card.symptom?.trim();
  if (fault && !job.fault.trim()) await updateDirectory(app, fresh => updateJob(fresh, job.id, row => row.fault.trim() ? row : { ...row, fault }));
  const packs = await app.repo.list('devicePacks');
  const match = matchPack(packs, { model: device.model, serialNumber: draft.card.serialNumber });
  const context = { origin: 'manual' as const, decidedAt: draft.updatedAt, ms: 0, bytesSent: 0 };
  let decision = null;
  const pack = match.status === 'matched' ? match.pack : match.candidates.length === 1 ? match.candidates[0] : null;
  if (pack) {
    const reports = [draft.card, draft.review?.card, ...[job.fault, job.note, draft.note].map(symptom => ({ symptom, severity: null }))];
    try {
      const { verdict } = caseGate({ observations: reports.flatMap(report => report ? [cardStopInput(pack, report)] : []) });
      if (verdict.kind && verdict.nextStep) {
        decision = reviewView(context, null, verdict.nextStep, verdict.kind, verdict.stopRuleIds);
      } else if (!canonicalModel(pack, draft.card.equipment ?? '')) {
        decision = reviewView(context, null, s.requestReview);
      }
    } catch (error) {
      if (!(error instanceof UnknownPackVersionError)) throw error;
      decision = reviewView(context, null, s.requestReview);
    }
  }
  return { device, contacts, decision };
}
