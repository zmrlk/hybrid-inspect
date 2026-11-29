import type { DocCitation, DocLibraryEntry, ServiceDecision } from '../../domain';
import { docsForModel, type DocTarget } from '../../domain/docs/library';
import { evaluateStopRules, STOP_RULE_PACKS, type StopInput, type StopRulePack } from '../../rules/stop';
import type { PackDocument } from './decide';

export const OFFLINE_NOTICE = 'Offline — confirm when connected';
type DecisionContext = Pick<ServiceDecision, 'origin' | 'offline' | 'ms' | 'bytesSent' | 'decidedAt'> & Partial<Pick<ServiceDecision, 'stopRuleIds'>>;

/** A missing catalogue entry leaves the set of possible rule sources unknown. */
export function stopDocumentEntries(ids: readonly string[], library: readonly DocLibraryEntry[], target: DocTarget): DocLibraryEntry[] {
  const entries = library.filter(entry => ids.includes(entry.id));
  if (ids.some(id => !entries.some(entry => entry.id === id))) return [];
  return docsForModel(entries, target);
}

/** Keep catalogue metadata even when a verified document failed to load. */
export function stopDocuments(ids: readonly string[], library: readonly DocLibraryEntry[], target: DocTarget, loaded: readonly PackDocument[]): PackDocument[] {
  return stopDocumentEntries(ids, library, target).map(entry => {
    const doc = loaded.find(d => d.entry.id === entry.id && d.entry.url === entry.url && d.entry.version === entry.version);
    return { entry, pdf: doc?.pdf ?? null, pages: doc?.pages ?? null };
  });
}

/** Rebuild STOP evidence from rule sources and verified pack pages, including for stored decisions. */
function stopRuleCitations(rules: readonly { source: { pdfPage: number; quote: string } }[], docs: readonly PackDocument[]): DocCitation[] {
  // A rule names a page and a quote, but no document. Link only an unambiguous match on that page.
  const ruleCitations: DocCitation[] = [];
  for (const { source } of rules) {
    const pageIndex = source.pdfPage - 1;
    const unresolved = docs.some(({ entry, pdf, pages }) =>
      (!pdf || typeof pages?.[pageIndex] !== 'string') && (entry.pages === null || entry.pages >= source.pdfPage));
    if (unresolved) continue;
    const matches = docs.filter(doc => doc.pdf && doc.pages?.[pageIndex]?.includes(source.quote));
    if (matches.length !== 1) continue;
    const { id, url } = matches[0].entry;
    if (!ruleCitations.some((c) => c.docId === id && c.pdfPage === source.pdfPage && c.quote === source.quote)) {
      ruleCitations.push({ ...source, docId: id, url, source: 'library' });
    }
  }
  return ruleCitations;
}

/** Stored rule IDs can preserve a stop whose error codes were transient. Only rules in this pack version can supply instructions or evidence. */
export function stopView(
  context: DecisionContext, input: StopInput, documents: readonly PackDocument[], packs: readonly StopRulePack[] = STOP_RULE_PACKS,
): ServiceDecision | null {
  const verdict = evaluateStopRules(input, null, packs, context.stopRuleIds);
  if (!verdict.nextStep || !verdict.kind) return null;
  return reviewView(context, input.symptom, verdict.nextStep, verdict.kind, verdict.stopRuleIds, stopRuleCitations(verdict.hits, documents));
}

export function reviewView(
  { origin, ms, bytesSent, decidedAt, offline = origin === 'on_device' }: DecisionContext,
  symptom: string | null, instruction: string, kind: ServiceDecision['kind'] = 'escalate',
  stopRuleIds: string[] = [], citations: DocCitation[] = [],
): ServiceDecision {
  const summary = (offline ? OFFLINE_NOTICE + '. ' : '') + instruction;
  return {
    origin, ms, bytesSent, decidedAt, offline, kind, fieldActionId: null, stopRuleIds, summary,
    steps: [], safetyFirst: [], requiredQualifications: [], qualified: true, partsAvailability: [], missingEvidence: [],
    docAnswer: {
      origin, ms, bytesSent, question: symptom ?? 'Next step at the device', answer: summary, citations,
      outsideLibrary: false, searchEntryPoint: null, webSearchQueries: [], urlsRead: [],
    },
    warranty: { status: 'NEEDS_REVIEW', reason: instruction, pdfPage: null, quote: null, parts: [], repairSteps: [], missingEvidence: [] },
  };
}
