import { InferenceSource } from 'firebase/ai';
import { describe, expect, it, vi } from 'vitest';
import heatPump from '../../../contracts/examples/case-1-heat-pump-fix-on-site.json';
import espresso from '../../../contracts/examples/case-2-espresso-fix-on-site.json';
import espressoManual from '../../../public/demo/espresso/duo2-service-manual.txt?raw';
import { decideOnSite, type DecisionDeps, type DecisionInput } from '../../../src/ai/decision/decide';
import {
  ApprovedPayloadRecordSpec, DevicePackSpec, DocLibraryEntrySpec, FieldActionSpec, TechnicianSpec, parse,
} from '../../../src/domain';
import { splitPages } from '../../../src/lib/cloud/warranty';

function caseInput(example: typeof heatPump | typeof espresso): DecisionInput {
  const entry = parse(DocLibraryEntrySpec, example.DocLibraryEntry[0]);
  const payload = parse(ApprovedPayloadRecordSpec, example.SharedCase[0].payload);
  return {
    payload, image: null, pack: parse(DevicePackSpec, example.DevicePack[0]),
    actions: example.FieldAction.map((action) => parse(FieldActionSpec, action)),
    library: [entry], documents: [{ entry, pdf: null, pages: null }],
    technician: parse(TechnicianSpec, example.Technician[0]), stock: 'PartStock' in example ? example.PartStock as import('../../../src/domain').PartStock[] : [], now: payload.approvedAt,
  };
}

const pump = caseInput(heatPump);
const machine = caseInput(espresso);
const manual = { ...machine.documents[0], pages: splitPages(espressoManual) };
const input = { ...machine, documents: [manual] };
const [action] = input.actions;
const { docId, pdfPage, quote } = action.source;
const citation = { docId, pdfPage, quote };

function proposal(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    kind: 'fix_on_site', fieldActionId: action.id, summary: action.title,
    citations: [citation], missingEvidence: [],
    warranty: { status: 'NEEDS_REVIEW', reason: 'Review pending.', docId: null, pdfPage: null, quote: null },
    ...overrides,
  });
}

function sdkReply(text: string) {
  return {
    online: () => true,
    cloudModel: vi.fn(async () => ({
      generateContent: async () => ({
        response: {
          inferenceSource: InferenceSource.IN_CLOUD, text: () => text, functionCalls: () => undefined,
          inlineDataParts: () => undefined, thoughtSummary: () => undefined,
        },
      }),
    })),
    localModel: () => { throw new Error('Unexpected offline fallback'); },
  } satisfies DecisionDeps;
}

describe('on-site decision delivered to the technician', () => {
  it('refuses the wrong device pack before requesting a model response', async () => {
    const sdk = sdkReply(proposal());
    await expect(decideOnSite({ ...input, pack: pump.pack }, sdk)).rejects.toMatchObject({
      name: 'DecisionRejectedError', reason: expect.stringContaining('not in pack'),
    });
    expect(sdk.cloudModel).not.toHaveBeenCalled();
  });

  it('escalates when the proposed repair belongs to another pack', async () => {
    const foreign = pump.actions[0];
    const { decision } = await decideOnSite({ ...input, actions: [...input.actions, foreign] }, sdkReply(proposal({ fieldActionId: foreign.id })));
    expect(decision).toMatchObject({ kind: 'escalate', steps: [], warranty: { status: 'NEEDS_REVIEW' } });
  });

  it('withholds the recommendation for malformed JSON', async () => {
    const { decision } = await decideOnSite(input, sdkReply('{"kind":"fix_on_site",'));
    expect(decision).toMatchObject({ kind: 'escalate', fieldActionId: null, warranty: { status: 'NEEDS_REVIEW' } });
  });

  it('drops an invented quote on a valid page and leaves the warranty with no citation after one retry', async () => {
    const deps = sdkReply(proposal({ citations: [citation, { ...citation, quote: 'This part lasts forever.' }] }));
    const { decision } = await decideOnSite(input, deps);
    expect(decision.docAnswer.citations).toEqual([]);
    expect(decision.warranty).toMatchObject({ status: 'NEEDS_REVIEW', quote: null });
    expect(decision.warranty.reason.startsWith('No citation:')).toBe(true);
  });

  it('never shows a verbatim quote from a listed manual for another model of the same manufacturer', async () => {
    const other = {
      ...manual.entry, id: 'doc_duo1_manual', models: ['Duo 1'], title: 'Duo 1 service manual',
      url: 'https://manuals.example/duo1.pdf', pages: 1,
    };
    const otherQuote = 'This manual covers the Duo 1 only.';
    const mixed = {
      ...input, pack: { ...input.pack, docIds: [...input.pack.docIds, other.id] },
      library: [...input.library, other],
      documents: [...input.documents, { entry: other, pages: [otherQuote], pdf: null }],
    };
    const response = proposal({ citations: [{ docId: other.id, pdfPage: 1, quote: otherQuote }] });
    const { decision } = await decideOnSite(mixed, sdkReply(response));
    expect(decision.docAnswer.citations.map((c) => c.docId)).not.toContain(other.id);
    expect(decision.warranty.reason.startsWith('No citation:')).toBe(true);
  });

  it('delivers the approved action, its steps, library citation and SDK source', async () => {
    const result = await decideOnSite(input, sdkReply(proposal()));
    expect(result.offline).toBe(false);
    expect(result.decision).toMatchObject({
      kind: 'fix_on_site', fieldActionId: action.id, origin: InferenceSource.IN_CLOUD,
      docAnswer: { origin: InferenceSource.IN_CLOUD }, stopRuleIds: [],
    });
    expect(result.decision.steps).toEqual(action.steps);
    expect(result.decision.safetyFirst).toEqual(action.safety);
    expect(result.decision.docAnswer.citations).toEqual([action.source]);
  });

  it('returns the manufacturer STOP instruction and clears the proposed repair', async () => {
    const payload = { ...pump.payload, card: { ...pump.payload.card, symptom: 'Safety switch is bridged.' } };
    const repair = pump.actions[0];
    const response = proposal({ fieldActionId: repair.id, summary: repair.title, citations: [repair.source] });
    const { decision } = await decideOnSite({ ...pump, payload }, sdkReply(response));
    expect(decision).toMatchObject({
      kind: 'stop', fieldActionId: null, stopRuleIds: ['stop_aw9_safety_bypass'],
      summary: expect.stringContaining('Switch off the unit'), steps: [], safetyFirst: [],
      warranty: { repairSteps: [] },
    });
    expect(decision.docAnswer.answer).toBe(decision.summary);
  });
});
