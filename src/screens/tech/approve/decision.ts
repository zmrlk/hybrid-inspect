import { caseGate } from '../../../ai/decision/caseGate';
import { cardStopInput } from '../../../rules/cardStop';
import { strings as s } from './strings';
import { hasForbiddenText } from '../../../domain/text';
import { reviewView, stopDocumentEntries, stopView } from '../../../ai/decision/stopView';
import { InferenceSource, type GenerateContentResult } from 'firebase/ai';
import { decideOnSite, restoreDecision, defaultDeps, type DecisionDeps, type DecisionInput, type PackDocument } from '../../../ai/decision/decide';
import { loadDraftDocument } from '../../../ai/action-draft/draft';
import { docTarget } from '../../../domain/docs/library';
import type { Repository } from '../../../data/repository';
import { ServiceDecisionSpec, parse } from '../../../domain';
import type { DocCitation, DocLibraryEntry, ServiceDecision, SharedCase, WorkOrder } from '../../../domain';
import { runCloud } from '../../../lib/cloud/resilience';
import { ensureSignedIn } from '../../../lib/firebase/auth';

/** Opens the summary of a decision made while a pack manual could not be loaded; the decision screen shows it. */
export const MANUAL_NOT_ATTACHED = 'Manual not attached';

// While the browser is offline, the last text read from the same library entry stands in. Otherwise a
// document that does not load is listed without pages, so no quote from it is accepted.
const lastRead = new Map<string, PackDocument>();

/** Reads pack documents while online, so a later offline decision can still verify their quotes. */
export const primePackDocuments = (entries: readonly DocLibraryEntry[]) => Promise.all(entries.map(packDocument));

async function packDocument(entry: DocLibraryEntry): Promise<PackDocument> {
  const key = JSON.stringify(entry);
  try {
    const document = await loadDraftDocument(entry);
    lastRead.set(key, document);
    return document;
  } catch {
    const offline = globalThis.navigator?.onLine === false;
    return (offline && lastRead.get(key)) || { entry, pdf: null, pages: null };
  }
}

/**
 * Names the manuals that did not reach the model, so the decision never reads as if it had them: a pack
 * document missing from the library is named by its id, one that did not load by its title.
 */
export function withUnattachedManuals(
  decision: ServiceDecision, { pack, documents }: Pick<DecisionInput, 'pack' | 'documents'>,
): ServiceDecision {
  if (decision.kind === 'stop' || decision.stopRuleIds.length) return decision;
  const listed = new Set(documents.map(d => d.entry.id));
  const missing = [
    ...pack.docIds.filter(id => !listed.has(id)),
    ...documents.filter(d => d.pdf === null).map(d => d.entry.title),
  ];
  if (!missing.length) return decision;
  return { ...decision, summary: `${MANUAL_NOT_ATTACHED}: ${missing.join(', ')}. ${decision.summary}` };
}

export function workOrderSafety(pack: DecisionInput['pack'], reportedSymptom: string) {
  return caseGate({ observations: [cardStopInput(pack, { symptom: reportedSymptom, severity: null })] }).verdict;
}

async function orderStops(repo: Repository, record: SharedCase, pack: DecisionInput['pack'], observed?: WorkOrder | null) {
  if (!record.workOrderId) return [];
  const order = observed === undefined ? await repo.get('workOrders', record.workOrderId) : observed;
  if (!order || order.id !== record.workOrderId) throw new Error(s.sharedChanged);
  const verdict = workOrderSafety(pack, order.reportedSymptom);
  if (hasForbiddenText(order.reportedSymptom)) throw new Error(s.invalidDecision);
  return verdict.stopRuleIds;
}

/** Everything the decision may use, read from the repository the case was approved in. */
export async function decisionInput(repo: Repository, record: SharedCase, image: Blob | null, loadDocuments = true): Promise<DecisionInput> {
  const [device, technician] = await Promise.all([repo.get('devices', record.deviceId), repo.get('technicians', record.technicianId)]);
  const pack = device && await repo.get('devicePacks', device.packId);
  if (!device || !technician || !pack) throw new Error(s.missingPack);
  const [actions, library, stock] = await Promise.all([
    // Firestore rules let a technician read approved actions only; an unfiltered query is refused as a whole.
    repo.list('fieldActions', { packId: pack.id, status: 'approved' }),
    repo.list('docLibrary', { networkId: technician.networkId }),
    repo.list('partStock', { networkId: technician.networkId }),
  ]);
  const entries = library.filter(entry => pack.docIds.includes(entry.id));
  const documents = loadDocuments ? await Promise.all(entries.map(packDocument)) : entries.map(entry => ({ entry, pdf: null, pages: null }));
  const { errorCodes } = cardStopInput(pack, record.payload.card);
  return { localStopIds: [...(record.decision?.stopRuleIds ?? []), ...await orderStops(repo, record, pack), ...caseGate({ observations: [cardStopInput(pack, record.payload.card)] }).verdict.stopRuleIds], payload: record.payload, errorCodes, image, pack, actions, library, documents, technician, stock, now: new Date().toISOString() };
}

export interface StoredView {
  decision: ServiceDecision;
  citations?: Promise<DocCitation[]>;
}

/** Determine the current instruction before loading the optional evidence for its citation cards. */
export async function readStoredView(repo: Repository, record: SharedCase, decision: ServiceDecision, order?: WorkOrder | null): Promise<StoredView> {
  const symptom = record.payload.card.symptom;
  const origin = decision?.origin;
  const context = {
    origin: origin === 'in_cloud' || origin === 'demo_fixture' || origin === 'on_device' ? origin : 'manual' as const,
    ms: Number.isFinite(decision?.ms) && decision.ms >= 0 ? decision.ms : 0,
    bytesSent: Number.isFinite(decision?.bytesSent) && decision.bytesSent >= 0 ? decision.bytesSent : 0,
    decidedAt: typeof decision?.decidedAt === 'string' && !hasForbiddenText(decision.decidedAt) && Number.isFinite(Date.parse(decision.decidedAt))
      ? decision.decidedAt : record.payload.approvedAt,
    offline: origin === 'on_device' || (origin === 'manual' && decision.offline === true),
    stopRuleIds: decision?.stopRuleIds === undefined ? [] : Array.isArray(decision.stopRuleIds) ? [...decision.stopRuleIds] : [''],
  };
  const device = await repo.get('devices', record.deviceId);
  const pack = device && await repo.get('devicePacks', device.packId);
  if (!pack || !device) return { decision: reviewView(context, symptom, s.missingDocs) };
  const input = cardStopInput(pack, record.payload.card);
  const contaminated = hasForbiddenText(decision);
  if (contaminated) context.stopRuleIds = [];
  context.stopRuleIds.push(...await orderStops(repo, record, pack, order));
  const localContext = { ...context, origin: 'manual' as const, ms: 0, bytesSent: 0, decidedAt: new Date().toISOString() };
  const stopped = stopView(localContext, input, []);
  if (!stopped) {
    if (contaminated) return { decision: reviewView(context, symptom, s.invalidDecision) };
    if (decision?.kind === 'stop') {
      return { decision: reviewView(context, symptom, s.invalidStop) };
    }
    try {
      const stored = parse(ServiceDecisionSpec, { ...decision, stopRuleIds: [] }, '$decision');
      const data = await decisionInput(repo, record, null);
      if (stored.offline && stored.origin === 'manual') return { decision: reviewView(context, symptom, s.requestReview) };
      const rebuilt = restoreDecision(stored, data);
      if (rebuilt) return { decision: context.offline || stored.origin === 'demo_fixture' ? rebuilt : withUnattachedManuals(rebuilt, data) };
    } catch {
      // Missing source records and malformed legacy decisions both require review.
    }
    return { decision: reviewView(context, symptom, s.requestReview) };
  }
  const citations = repo.list('docLibrary', { networkId: device.networkId }).then(async library => {
    const entries = stopDocumentEntries(pack.docIds, library, docTarget(device, pack));
    const documents = await Promise.all(entries.map(packDocument));
    return stopView(localContext, input, documents)?.docAnswer.citations ?? [];
  }).catch(() => []);
  return { decision: stopped, citations };
}

/**
 * Stand-in model for `?demo=fixture`: picks the first approved catalogue action of the pack and its own
 * source as the citation. The answer still passes every catalogue, citation and stop-rule check.
 */
function fixtureDeps(input: DecisionInput): DecisionDeps {
  const action = input.actions.find(a => a.packId === input.pack.id && a.status === 'approved');
  const proposal = {
    kind: action ? 'fix_on_site' : 'escalate', fieldActionId: action?.id ?? null,
    summary: action ? action.title : 'No approved catalogue action fits this device.',
    citations: action ? [{ docId: action.source.docId, pdfPage: action.source.pdfPage, quote: action.source.quote }] : [],
    warranty: { status: 'NEEDS_REVIEW', reason: 'Demo fixture: warranty not assessed.', docId: null, pdfPage: null, quote: null },
    missingEvidence: [],
  };
  const response = { inferenceSource: InferenceSource.IN_CLOUD, functionCalls: () => undefined, text: () => JSON.stringify(proposal) };
  return {
    online: () => true,
    localModel: () => { throw new Error('The demo fixture never runs the on-device model.'); },
    cloudModel: async () => ({ generateContent: async () => ({ response }) as unknown as GenerateContentResult }),
  };
}

const asFixture = (decision: ServiceDecision): ServiceDecision => {
  if (decision.origin === 'manual') return decision;
  const fixture = { origin: 'demo_fixture', ms: 0, bytesSent: 0 } as const;
  return { ...decision, ...fixture, docAnswer: { ...decision.docAnswer, ...fixture } };
};

async function sharedVersion(repo: Repository, record: SharedCase): Promise<SharedCase> {
  const current = await repo.get('cases', record.id);
  if (!current || current.payload.version !== record.payload.version) throw new Error(s.sharedChanged);
  return current;
}

/**
 * Sends the approved export, and nothing else from the draft, to the decision gateway and stores the
 * checked decision on the case. Without a connection the decision comes from the on-device catalogue
 * choice and says so in its summary.
 * @throws CloudError when the gateway fails; the case then stays without a decision.
 */
export async function requestDecision(repo: Repository, record: SharedCase, image: Blob | null, fixture: boolean): Promise<ServiceDecision> {
  const shared = await sharedVersion(repo, record);
  // Re-approving the same version must not ask the gateway again.
  if (shared.decision) {
    const view = await readStoredView(repo, shared, shared.decision);
    if (!view.citations) return view.decision;
    return { ...view.decision, docAnswer: { ...view.decision.docAnswer, citations: await view.citations } };
  }
  // The fixture validates the bundled manual through the same path as a live decision.
  const input = await decisionInput(repo, shared, image, true);
  const decision = fixture
    ? asFixture((await decideOnSite(input, fixtureDeps(input))).decision)
    : withUnattachedManuals((await runCloud(() => decideOnSite(input, {
      ...defaultDeps, cloudModel: async () => {
        await ensureSignedIn();
        return defaultDeps.cloudModel();
      },
    }))).decision, input);
  await repo.put('cases', { ...await sharedVersion(repo, record), decision });
  return decision;
}
