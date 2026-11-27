import type { Device, DevicePack, DocLibraryEntry, FieldAction, ServiceDecision, Technician } from '../../../domain';
import { docTarget, sourceRejection } from '../../../domain/docs/library';
import { describeRefusal, refusalReasons } from '../../../rules/qualifications/eligible';

export const headings: Record<ServiceDecision['kind'], string> = {
  fix_on_site: 'Repair on site',
  stop: 'Stop work on site',
  file_warranty_claim: 'File a warranty claim',
  escalate: 'Escalate to the service network',
  collect_evidence: 'Collect missing evidence',
};

/** Recheck the current catalogue and credentials before revealing an approved procedure. */
export function reviewAction(
  decision: ServiceDecision, device: Device | null, pack: DevicePack | null, action: FieldAction | null,
  technician: Technician | null, document: DocLibraryEntry | null, day: string,
): string | null {
  if (!action || !device || !pack || decision.fieldActionId !== action.id || device.packId !== pack.id
    || action.packId !== pack.id || action.filterBy.family !== device.family || pack.family !== device.family
    || action.filterBy.manufacturer !== pack.manufacturer || !pack.models.includes(device.model)) {
    return 'No matching catalogue action for this device.';
  }
  if (action.status !== 'approved' || !action.approvedBy) return 'Engineer approval is missing or withdrawn.';
  if (!technician || technician.networkId !== device.networkId) return 'Technician authorization is unavailable.';
  const reasons = refusalReasons(technician, action, day);
  if (reasons.length) return reasons.map(describeRefusal).join(' ');
  if (!decision.qualified || decision.stopRuleIds.length) return 'The decision does not authorize this repair.';
  const source = action.source;
  if (!document || !pack.docIds.includes(document.id) || document.id !== source.docId || document.url !== source.url
    || source.source !== 'library' || !source.quote.trim() || !source.pdfPage
    || (document.pages !== null && source.pdfPage > document.pages)
    || sourceRejection(document, docTarget(device, pack)) || decision.docAnswer.outsideLibrary
    || !decision.docAnswer.citations.some(c => c.source === 'library' && c.docId === source.docId
      && c.url === source.url && c.pdfPage === source.pdfPage && c.quote === source.quote)) {
    return 'A verified manufacturer citation for this action is missing.';
  }
  if (!action.steps.length || action.steps.length !== decision.steps.length
    || action.steps.some((step, i) => step !== decision.steps[i])) return 'The approved procedure has changed.';
  return null;
}
