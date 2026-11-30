import { englishReview } from './reviewStrings';
import { isBlank, normalizeText, sameIdentifier, sameManufacturer } from '../../../domain/text';
import type { Device, DevicePack, DocCitation, DocLibraryEntry, FieldAction, ServiceDecision, Technician } from '../../../domain';
import { docTarget, sourceRejection } from '../../../domain/docs/library';
import { describeRefusal, refusalReasons } from '../../../rules/qualifications/eligible';

export function decisionHeadings(text = englishReview): Record<ServiceDecision['kind'], string> {
  return {
    fix_on_site: text.repairHeading,
    stop: text.stopHeading,
    file_warranty_claim: text.claimHeading,
    escalate: text.networkHeading,
    collect_evidence: text.evidenceHeading,
  };
}

export const headings = decisionHeadings();

function sameCitation(a: DocCitation, b: DocCitation): boolean {
  return a.docId === b.docId && a.url === b.url && a.source === b.source
    && a.pdfPage === b.pdfPage && normalizeText(a.quote) === normalizeText(b.quote);
}

/** Recheck the current catalogue and credentials before revealing an approved procedure. */
export function reviewAction(
  decision: ServiceDecision, device: Device | null, pack: DevicePack | null, action: FieldAction | null,
  technician: Technician | null, document: DocLibraryEntry | null, day: string, text = englishReview,
): string | null {
  if (!action || !device || !pack || decision.fieldActionId !== action.id || device.packId !== pack.id
    || action.packId !== pack.id || !sameIdentifier(action.filterBy.family, device.family) || !sameIdentifier(pack.family, device.family)
    || !sameManufacturer(action.filterBy.manufacturer, pack.manufacturer) || !pack.models.includes(device.model)) {
    return text.noMatchingAction;
  }
  if (action.status !== 'approved' || !action.approvedBy) return text.approvalMissing;
  if (!technician || technician.networkId !== device.networkId) return text.authorizationMissing;
  const reasons = refusalReasons(technician, action, day);
  if (reasons.length) return reasons.map(describeRefusal).join(' ');
  if (!decision.qualified || decision.stopRuleIds.length) return text.repairUnauthorized;
  const source = action.source;
  if (!document || !pack.docIds.includes(document.id) || document.id !== source.docId || document.url !== source.url
    || source.source !== 'library' || isBlank(source.quote) || source.pdfPage === null || !Number.isInteger(source.pdfPage) || source.pdfPage < 1
    || (document.pages !== null && source.pdfPage > document.pages)
    || sourceRejection(document, docTarget(device, pack)) || decision.docAnswer.outsideLibrary
    || !decision.docAnswer.citations.some(c => sameCitation(c, source))) {
    return text.citationMissing;
  }
  if (!action.steps.length || action.steps.length !== decision.steps.length
    || action.steps.some((step, i) => step !== decision.steps[i])) return text.procedureChanged;
  return null;
}
