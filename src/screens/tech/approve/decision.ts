import { reviewView, stopView } from '../../../ai/decision/stopView';
import { InferenceSource, type GenerateContentResult } from 'firebase/ai';
import { decideOnSite, defaultDeps, type DecisionDeps, type DecisionInput, type PackDocument } from '../../../ai/decision/decide';
import { loadDraftDocument } from '../../../ai/action-draft/draft';
import { docTarget, docsForModel } from '../../../domain/docs/library';
import type { Repository } from '../../../data/repository';
import type { DocCitation, DocLibraryEntry, ServiceDecision, SharedCase } from '../../../domain';
import { runCloud } from '../../../lib/cloud/resilience';
import { ensureSignedIn } from '../../../lib/firebase/auth';

/** Opens the summary of a decision made while a pack manual could not be loaded; the decision screen shows it. */
export const MANUAL_NOT_ATTACHED = 'Manual not attached';

/** A document whose PDF or page text does not load is still listed, so only network-verified quotes are kept. */
async function packDocument(entry: DocLibraryEntry): Promise<PackDocument> {
  try {
    return await loadDraftDocument(entry);
  } catch {
    return { entry, pdf: null, pages: null };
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

/** Everything the decision may use, read from the repository the case was approved in. */
export async function decisionInput(repo: Repository, record: SharedCase, image: Blob | null, loadDocuments = true): Promise<DecisionInput> {
  const [device, technician] = await Promise.all([repo.get('devices', record.deviceId), repo.get('technicians', record.technicianId)]);
  const pack = device && await repo.get('devicePacks', device.packId);
  if (!device || !technician || !pack) throw new Error('The device pack or technician for this case is unavailable.');
  const [actions, library, stock] = await Promise.all([
    // Firestore rules let a technician read approved actions only; an unfiltered query is refused as a whole.
    repo.list('fieldActions', { packId: pack.id, status: 'approved' }),
    repo.list('docLibrary', { networkId: technician.networkId }),
    repo.list('partStock', { networkId: technician.networkId }),
  ]);
  const entries = library.filter(entry => pack.docIds.includes(entry.id));
  const documents = loadDocuments ? await Promise.all(entries.map(packDocument)) : entries.map(entry => ({ entry, pdf: null, pages: null }));
  return { payload: record.payload, image, pack, actions, library, documents, technician, stock, now: new Date().toISOString() };
}

export interface StoredView {
  decision: ServiceDecision;
  citations?: Promise<DocCitation[]>;
}

/** Determine the current instruction before loading the optional evidence for its citation cards. */
export async function readStoredView(repo: Repository, record: SharedCase, decision: ServiceDecision): Promise<StoredView> {
  const symptom = record.payload.card.symptom;
  const device = await repo.get('devices', record.deviceId);
  const pack = device && await repo.get('devicePacks', device.packId);
  if (!pack || !device) return { decision: reviewView(decision, symptom, 'Device documentation unavailable. Ask the network to review this case.') };
  const input = { packId: pack.id, packVersion: pack.version, severity: record.payload.card.severity, symptom, errorCodes: [] };
  const stopped = stopView(decision, input, []);
  if (!stopped) {
    if (decision.kind === 'stop') {
      return { decision: reviewView(decision, symptom, 'No current stop rule confirms the stored decision. Ask the network to review this case.') };
    }
    return { decision: decision.stopRuleIds.length ? { ...decision, stopRuleIds: [] } : decision };
  }
  const citations = repo.list('docLibrary', { networkId: device.networkId }).then(async library => {
    const entries = docsForModel(library, docTarget(device, pack)).filter(entry => pack.docIds.includes(entry.id));
    const documents = await Promise.all(entries.map(packDocument));
    return stopView(decision, input, documents)?.docAnswer.citations ?? [];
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
  const fixture = { origin: 'demo_fixture', ms: 0, bytesSent: 0 } as const;
  return { ...decision, ...fixture, docAnswer: { ...decision.docAnswer, ...fixture } };
};

async function sharedVersion(repo: Repository, record: SharedCase): Promise<SharedCase> {
  const current = await repo.get('cases', record.id);
  if (!current || current.payload.version !== record.payload.version) throw new Error('A different version of this case was shared.');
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
  // The fixture never reads documents: it cites only sources the network already verified, and stays offline.
  const input = await decisionInput(repo, record, image, !fixture);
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
