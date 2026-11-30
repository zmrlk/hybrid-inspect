import { isDeepStrictEqual } from 'node:util';
import { stopView } from '../../../../src/ai/decision/stopView';
import { readFileSync } from 'node:fs';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { readStoredView } from '../../../../src/screens/tech/approve/decision';
import { createMemoryRepository } from '../../../../src/data/memory/memoryRepository';
import * as draft from '../../../../src/ai/action-draft/draft';
import type { FunctionCall, GenerativeModel } from 'firebase/ai';
import case1 from '../../../../contracts/examples/case-1-heat-pump-fix-on-site.json';
import case3 from '../../../../contracts/examples/case-3-industrial-pump-stop.json';
import {
  DecisionRejectedError, NO_CITATION, OFFLINE_NOTICE, checkThresholds, decideOnSite, dispatchStockCall,
  type DecisionDeps, type DecisionInput,
} from '../../../../src/ai/decision/decide';
import type {
  ApprovedPayloadRecord, Device, DevicePack, DocLibraryEntry, FieldAction, PartStock, SharedCase, StopRule, Technician,
} from '../../../../src/domain';
import { splitPages } from '../../../../src/lib/cloud/warranty';
import { loadStopRulePacks, NO_STOP_RULES, STOP_RULE_PACKS, type StopRulePack } from '../../../../src/rules/stop';

const NOW = '2026-11-28T10:00:00Z';
const pages = splitPages(readFileSync('public/demo/warranty-hx.txt', 'utf8'));

// ---- Fixtures: the heat pump case (fix on site) and the Halvorn pump case (warranty PDF with page text).

const hpAction = case1.FieldAction[0] as FieldAction;
/** The pack is on file with no stop rules, so a proposal is not held back for missing rules. */
const noRules = (pack: DevicePack): StopRulePack[] => [{ packId: pack.id, packVersion: pack.version, rules: [] }];
const hpBase = (): DecisionInput => ({
  payload: (case1.SharedCase[0] as SharedCase).payload,
  image: null,
  pack: case1.DevicePack[0] as DevicePack,
  actions: [hpAction],
  library: case1.DocLibraryEntry as DocLibraryEntry[],
  documents: [{ entry: case1.DocLibraryEntry[0] as DocLibraryEntry, pdf: null, pages: splitPages(readFileSync('public/demo/heat-pump/aw9-service-manual.txt', 'utf8')) }],
  technician: case1.Technician[0] as Technician,
  stock: [],
  now: NOW,
  stopRulePacks: noRules(case1.DevicePack[0] as DevicePack),
});

const hxDoc = case3.DocLibraryEntry[0] as DocLibraryEntry;
const hxSealAction: FieldAction = {
  ...hpAction, id: 'fa_hx_seal', packId: 'pack_halvorn_hx', title: 'Replace mechanical seal kit',
  steps: ['Isolate and drain the pump', 'Replace the seal kit'], safety: ['Lock out the motor supply'],
  requiredQualifications: ['electrical'], minAuthorization: 'service', parts: [{ partNumber: 'HX-SEAL-850', qty: 1 }],
  source: { docId: hxDoc.id, url: hxDoc.url, source: 'library', pdfPage: 1, quote: 'A leaking mechanical seal is a covered defect.' },
  filterBy: { manufacturer: 'Halvorn Industrial Pumps', family: 'industrial_pump' },
};
const stock: PartStock[] = [
  { id: 's1', networkId: 'net_aurel', location: 'warehouse', ownerId: 'wh_main', partNumber: 'HX-SEAL-850', name: 'Mechanical seal kit', qty: 5, priceEur: 108, fits: ['HX-850'], updatedAt: NOW },
  { id: 's2', networkId: 'net_aurel', location: 'van', ownerId: 'van_tech_03', partNumber: 'HX-SEAL-850', name: 'Mechanical seal kit', qty: 1, priceEur: 108, fits: ['HX-850'], updatedAt: NOW },
  { id: 's3', networkId: 'net_other', location: 'warehouse', ownerId: 'wh_x', partNumber: 'HX-SEAL-850', name: 'Mechanical seal kit', qty: 50, priceEur: 108, fits: ['HX-850'], updatedAt: NOW },
];
const hxPayload = (card: Partial<ApprovedPayloadRecord['card']> = {}): ApprovedPayloadRecord => {
  const p = (case3.SharedCase[0] as SharedCase).payload;
  return { ...p, card: { ...p.card, symptom: 'Seal weeping at the shaft', severity: 'MEDIUM', ...card } };
};
const hxBase = (card: Partial<ApprovedPayloadRecord['card']> = {}): DecisionInput => ({
  payload: hxPayload(card),
  image: new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }),
  pack: case3.DevicePack[0] as DevicePack,
  actions: [hxSealAction],
  library: [hxDoc],
  documents: [{ entry: hxDoc, pdf: new Blob(['%PDF-1.4'], { type: 'application/pdf' }), pages }],
  technician: case3.Technician[0] as Technician,
  stock,
  now: NOW,
  stopRulePacks: noRules(case3.DevicePack[0] as DevicePack),
});

const unsafeRule: StopRule = {
  id: 'stop_live_parts', packId: 'pack_halvorn_hx', title: 'Exposed live parts', message: 'Do not touch the pump. Isolate it and call the network.',
  decision: 'stop', when: { symptomKeywords: ['exposed wiring'], errorCodes: [], severityAtLeast: null },
  source: { pdfPage: 3, quote: 'Scorch marks on a vane indicate dry running.' },
};
const stopPacks: StopRulePack[] = [{ packId: 'pack_halvorn_hx', packVersion: '1', rules: [unsafeRule] }];

// ---- Fake models: the SDK response surface the module reads.

interface Turn { text?: unknown; calls?: FunctionCall[]; unreadable?: boolean; source?: 'in_cloud' | 'on_device' }
function fakeModel(turns: Turn[], requests: unknown[] = []): GenerativeModel {
  const model = {
    async generateContent(request: unknown) {
      requests.push(structuredClone(request));
      const t = turns.shift();
      if (!t) throw new Error('unexpected model call');
      const calls = t.calls ?? [];
      return {
        response: {
          inferenceSource: t.source ?? 'in_cloud',
          text: () => {
            if (t.unreadable) throw new Error('No readable candidate');
            return typeof t.text === 'string' ? t.text : JSON.stringify(t.text);
          },
          functionCalls: () => {
            if (t.unreadable) throw new Error('No readable candidate');
            return calls.length ? calls : undefined;
          },
          candidates: calls.length ? [{ content: { role: 'model', parts: calls.map((functionCall) => ({ type: 'functionCall', functionCall })) } }] : [],
        },
      };
    },
  };
  return model as unknown as GenerativeModel;
}
const bytesOf = (request: unknown) => new TextEncoder().encode(JSON.stringify(request)).length;
const offlineError = () => Object.assign(new TypeError('Failed to fetch'));
const deps = (cloud: Turn[] | 'offline' | 'unreachable', local: Turn[] = [], log: unknown[] = []): DecisionDeps => ({
  online: () => cloud !== 'offline',
  cloudModel: async () => (cloud === 'unreachable'
    ? { generateContent: async () => { throw offlineError(); } }
    : fakeModel(cloud === 'offline' ? [] : cloud, log)),
  localModel: () => fakeModel(local.map((t) => ({ source: 'on_device', ...t })), log),
});

const cloudAnswer = (over: Record<string, unknown> = {}) => ({
  kind: 'file_warranty_claim', fieldActionId: null, summary: 'Leaking seal is covered: file a claim.',
  citations: [{ docId: hxDoc.id, pdfPage: 1, quote: 'A leaking mechanical seal is a covered defect.' }],
  warranty: { status: 'COVERED', reason: 'Seal leak within 24 months.', docId: hxDoc.id, pdfPage: 1, quote: 'A leaking mechanical seal is a covered defect.' },
  missingEvidence: [],
  ...over,
});

describe('decideOnSite online', () => {
  it('fix_on_site: steps and safety come from the approved action, citation is the verified one', async () => {
    const { decision, offline, notice } = await decideOnSite(hpBase(), deps([{ text: {
      kind: 'fix_on_site', fieldActionId: hpAction.id, summary: 'Clean the heat exchanger.', citations: [],
      warranty: { status: 'NEEDS_REVIEW', reason: 'No clause read.', docId: null, pdfPage: null, quote: null }, missingEvidence: [],
    } }]));
    expect(offline).toBe(false);
    expect(notice).toBeNull();
    expect(decision.kind).toBe('fix_on_site');
    expect(decision.steps).toEqual(hpAction.steps);
    expect(decision.safetyFirst).toEqual(hpAction.safety);
    expect(decision.docAnswer.citations).toEqual([hpAction.source]);
    expect(decision.origin).toBe('in_cloud');
    expect(decision.bytesSent).toBeGreaterThan(0);
  });

  it('file_warranty_claim: checks stock through function calling and counts only this network and van', async () => {
    const log: unknown[] = [];
    const { decision } = await decideOnSite(hxBase(), deps([
      { calls: [{ id: 'c1', name: 'checkPartStock', args: { partNumber: 'HX-SEAL-850' } }] },
      { text: cloudAnswer() },
    ], [], log));
    expect(decision.kind).toBe('file_warranty_claim');
    expect(decision.steps).toEqual([]);
    expect(decision.warranty).toMatchObject({ status: 'COVERED', pdfPage: 1 });
    expect(decision.partsAvailability).toEqual([{ partNumber: 'HX-SEAL-850', name: 'Mechanical seal kit', inVan: 1, inWarehouse: 5 }]);
    expect(decision.warranty.parts).toEqual([{ partNumber: 'HX-SEAL-850', name: 'Mechanical seal kit', inStock: 6, priceEur: 108 }]);
    expect(JSON.stringify(log[0])).toContain('"allowedFunctionNames":["checkPartStock"]');
    const second = JSON.stringify(log[1]);
    expect(second).not.toContain('toolConfig');
    expect(second).toContain('"functionResponse"');
    expect(second).toContain('"inWarehouse":5');
  });

  it('sends the approved payload, the masked image and the PDF, and never the raw note', async () => {
    const log: unknown[] = [];
    const input = hxBase();
    await decideOnSite(input, deps([{ text: cloudAnswer() }], [], log));
    const sent = JSON.stringify(log);
    expect(sent).toContain('application/pdf');
    expect(sent).toContain('image/jpeg');
    expect(sent).toContain('HX850-26-0186');
    await expect(decideOnSite({ ...input, payload: { ...input.payload, rawNote: 'call Ann' } as ApprovedPayloadRecord }, deps([])))
      .rejects.toThrow(/unexpected field rawNote/);
  });

  it('collect_evidence keeps the missing evidence the terms ask for', async () => {
    const { decision } = await decideOnSite(hxBase(), deps([{ text: cloudAnswer({
      kind: 'collect_evidence', summary: 'Retake the nameplate photo.',
      citations: [{ docId: hxDoc.id, pdfPage: 2, quote: 'A legible serial number is required for any claim.' }],
      warranty: { status: 'INSUFFICIENT_EVIDENCE', reason: 'Serial unreadable.', docId: hxDoc.id, pdfPage: 2, quote: 'A legible serial number is required for any claim.' },
      missingEvidence: ['nameplate_photo'],
    }) }]));
    expect(decision.kind).toBe('collect_evidence');
    expect(decision.missingEvidence).toEqual(['nameplate_photo']);
    expect(decision.warranty.status).toBe('INSUFFICIENT_EVIDENCE');
  });

  it('escalate carries no steps', async () => {
    const { decision } = await decideOnSite(hxBase(), deps([{ text: cloudAnswer({
      kind: 'escalate', summary: 'No clause decides this; ask network support.', citations: [],
      warranty: { status: 'NEEDS_REVIEW', reason: 'Conflicting clauses.', docId: null, pdfPage: null, quote: null },
    }) }]));
    expect(decision).toMatchObject({ kind: 'escalate', steps: [], fieldActionId: null });
  });

  it('stop: a manufacturer rule replaces a proposed repair and clears its steps', async () => {
    const { decision } = await decideOnSite(
      { ...hxBase({ symptom: 'Exposed wiring at the terminal box' }), stopRulePacks: stopPacks },
      deps([{ text: cloudAnswer({ kind: 'fix_on_site', fieldActionId: hxSealAction.id }) }]),
    );
    expect(decision).toMatchObject({ kind: 'stop', stopRuleIds: ['stop_live_parts'], steps: [], safetyFirst: [], fieldActionId: null });
    expect(decision.summary).toBe(unsafeRule.message);
    expect(decision.docAnswer.answer).toBe(unsafeRule.message);
    expect(decision.docAnswer.citations.map((c) => c.quote)).not.toContain(hxSealAction.source.quote);
  });

  it('stop cites the rule even when the model quotes only unrelated material', async () => {
    const input = hxBase({ symptom: 'Exposed wiring at the terminal box' });
    input.stopRulePacks = stopPacks;
    input.documents = [{ ...input.documents[0], pages: [...pages, hxSealAction.source.quote] }];
    const duplicate = { docId: hxDoc.id, pdfPage: pages.length + 1, quote: hxSealAction.source.quote.replace(' ', '  ') };
    const serialEvidence = { docId: hxDoc.id, pdfPage: 2, quote: 'A legible serial number is required for any claim.' };
    const other = { docId: hxDoc.id, pdfPage: unsafeRule.source.pdfPage, quote: unsafeRule.source.quote };
    const { decision } = await decideOnSite(input, deps([{ text: cloudAnswer({
      kind: 'fix_on_site', fieldActionId: hxSealAction.id, citations: [duplicate, serialEvidence],
    }) }]));
    expect(decision.kind).toBe('stop');
    expect(decision.docAnswer.citations).toEqual([expect.objectContaining(other)]);
  });

  it('a pack without stop rules on file escalates instead of approving the proposed repair', async () => {
    const { decision } = await decideOnSite(
      { ...hpBase(), stopRulePacks: [] },
      deps([{ text: {
        kind: 'fix_on_site', fieldActionId: hpAction.id, summary: 'Clean the heat exchanger.', citations: [],
        warranty: { status: 'NEEDS_REVIEW', reason: 'No clause read.', docId: null, pdfPage: null, quote: null }, missingEvidence: [],
      } }]),
    );
    expect(decision).toMatchObject({ kind: 'escalate', stopRuleIds: [], steps: [], safetyFirst: [], fieldActionId: null });
    expect(decision.summary).toBe(NO_STOP_RULES);
  });
});

describe('decideOnSite offline', () => {
  const local = (over: Record<string, unknown>) => [{ text: { kind: 'escalate', fieldActionId: null, summary: 'Ask the network.', ...over } }];

  it.each([
    ['fix_on_site', { kind: 'fix_on_site', fieldActionId: 'fa_hx_seal' }],
    ['file_warranty_claim', { kind: 'file_warranty_claim' }],
    ['escalate', { kind: 'escalate' }],
    ['collect_evidence', { kind: 'collect_evidence' }],
  ])('%s: picked on the device from the saved catalogue and marked offline', async (kind, over) => {
    const { decision, offline, notice } = await decideOnSite(hxBase(), deps('unreachable', [...local(over), ...local(over)]));
    expect(offline).toBe(true);
    expect(notice).toBe(OFFLINE_NOTICE);
    // Offline no clause is confirmed, so a proposed claim is never filed.
    expect(decision.kind).toBe(kind === 'file_warranty_claim' ? 'escalate' : kind);
    expect(decision.summary.startsWith(OFFLINE_NOTICE)).toBe(true);
    expect(decision).toMatchObject({ origin: 'on_device', bytesSent: 0 });
    expect(decision.warranty).toMatchObject({ status: 'NEEDS_REVIEW', quote: null });
    if (kind === 'fix_on_site') {
      expect(decision.steps).toEqual(hxSealAction.steps);
      expect(decision.docAnswer.citations).toEqual([hxSealAction.source]);
    }
  });

  it('stop: stop rules run offline too', async () => {
    const { decision } = await decideOnSite(
      { ...hxBase({ symptom: 'Exposed wiring at the terminal box' }), stopRulePacks: stopPacks },
      deps('offline', local({ kind: 'fix_on_site', fieldActionId: 'fa_hx_seal' })),
    );
    expect(decision).toMatchObject({ kind: 'stop', steps: [], origin: 'manual', offline: true });
    expect(decision.docAnswer.answer).toBe(decision.summary);
    expect(decision.docAnswer.citations).toEqual([expect.objectContaining(unsafeRule.source)]);
  });

  it('runs the guarded local path when the SDK answered on the device instead of the cloud', async () => {
    const { offline, decision } = await decideOnSite(hxBase(), deps([{ text: cloudAnswer(), source: 'on_device' }], local({ kind: 'escalate' })));
    expect(offline).toBe(true);
    expect(decision.docAnswer.citations).toEqual([]);
  });

  it('a cloud error that is not lost connectivity is not hidden behind the local model', async () => {
    const failing: DecisionDeps = { ...deps([]), cloudModel: async () => ({ generateContent: async () => { throw Object.assign(new Error('denied'), { customErrorData: { status: 403 } }); } }) };
    await expect(decideOnSite(hxBase(), failing)).rejects.toThrow('denied');
  });
});

describe('decideOnSite gate', () => {
  it('a quote that is in no page of the PDF never reaches the technician: one retry, then no citation', async () => {
    const answer = cloudAnswer({ citations: [{ docId: hxDoc.id, pdfPage: 1, quote: 'Seals are covered for life.' }] });
    const log: unknown[] = [];
    const { decision } = await decideOnSite(hxBase(), deps([{ text: answer }, { text: answer }], [], log));
    expect(log).toHaveLength(2);
    expect(decision.docAnswer.citations).toEqual([]);
    expect(decision.warranty).toMatchObject({ status: 'NEEDS_REVIEW', quote: null });
    expect(decision.warranty.reason.startsWith(`${NO_CITATION}: the model quoted text that is not in the pack documentation`)).toBe(true);
    expect(decision.kind).toBe('escalate');
  });

  it('a quote on another page gets the page where it really is', async () => {
    const { decision } = await decideOnSite(hxBase(), deps([{ text: cloudAnswer({
      citations: [{ docId: hxDoc.id, pdfPage: 3, quote: 'A legible serial number is required for any claim.' }],
    }) }]));
    expect(decision.docAnswer.citations[0].pdfPage).toBe(2);
  });

  it('without page text only an already verified quote is shown', async () => {
    const answer = {
      kind: 'fix_on_site', fieldActionId: hpAction.id, summary: 'Clean it.',
      citations: [{ docId: 'doc_aw9_manual', pdfPage: 3, quote: 'Unchecked sentence.' }, { docId: 'doc_aw9_manual', pdfPage: 99, quote: hpAction.source.quote }],
      warranty: { status: 'COVERED', reason: 'Maintenance.', docId: 'doc_aw9_manual', pdfPage: 3, quote: 'Unchecked sentence.' }, missingEvidence: [],
    };
    const { decision } = await decideOnSite(hpBase(), deps([{ text: answer }, { text: answer }]));
    expect(decision.docAnswer.citations).toEqual([]);
    expect(decision.warranty).toMatchObject({ status: 'NEEDS_REVIEW', quote: null });
  });

  it('a citation of a document outside the pack is dropped, and the retry answers', async () => {
    const { decision } = await decideOnSite(hxBase(), deps([
      { text: cloudAnswer({ citations: [{ docId: 'doc_aw9_manual', pdfPage: 14, quote: hpAction.source.quote }] }) },
      { text: cloudAnswer() },
    ]));
    expect(decision.docAnswer.citations.map((c) => c.docId)).toEqual([hxDoc.id]);
    expect(decision.warranty).toMatchObject({ status: 'COVERED', pdfPage: 1 });
  });

  it('a device that is not in the pack blocks the decision before any model call', async () => {
    const input = hxBase();
    await expect(decideOnSite({ ...input, payload: { ...input.payload, device: { model: 'AW-9', serialNumber: 'AW9-25-1182' } } }, deps([])))
      .rejects.toThrow(/not in pack pack_halvorn_hx/);
  });

  it.each([null, undefined, 17, hpAction.id, 'unknown', 'withdrawn'])('reviews an invalid repair (%s) after one cloud retry and offline', async (id) => {
    const input = { ...hxBase(), actions: [hpAction, { ...hxSealAction, id: 'withdrawn', status: 'withdrawn' as const }] };
    const turn = { text: cloudAnswer({ kind: 'fix_on_site', fieldActionId: id }) };
    const log: unknown[] = [];
    for (const model of [deps([turn, turn], [], log), deps('offline', [turn, turn])]) {
      const { decision } = await decideOnSite(input, model);
      expect(decision).toMatchObject({ kind: 'escalate', steps: [], fieldActionId: null, warranty: { status: 'NEEDS_REVIEW' } });
    }
    expect(log).toHaveLength(2);
  });

  it('accepts a valid replacement action on the retry', async () => {
    const turns = [null, hxSealAction.id].map(fieldActionId => ({ text: cloudAnswer({ kind: 'fix_on_site', fieldActionId }) }));
    const { decision } = await decideOnSite(hxBase(), deps(turns));
    expect(decision).toMatchObject({ kind: 'fix_on_site', fieldActionId: hxSealAction.id });
  });

  it('unites current hits and retained IDs in this pack version, using only pack instructions', () => {
    const base = hxBase();
    const previousRule: StopRule = { ...unsafeRule, id: 'previous', decision: 'escalate',
      when: { symptomKeywords: [], errorCodes: ['TRANSIENT'], severityAtLeast: null } };
    const packs = [{ ...stopPacks[0], rules: [previousRule, unsafeRule] }];
    const saved = { origin: 'on_device' as const, decidedAt: base.now, bytesSent: 0, ms: 0, stopRuleIds: ['foreign', 'previous'] };
    const input = { packId: base.pack.id, packVersion: base.pack.version, symptom: 'ordinary noise', severity: null, errorCodes: [] };
    expect(stopView(saved, input, base.documents, packs)).toMatchObject({
      kind: 'escalate', stopRuleIds: ['previous'], summary: OFFLINE_NOTICE + '. ' + previousRule.message,
    });
    expect(stopView(saved, { ...input, symptom: 'exposed wiring' }, base.documents, packs)).toMatchObject({
      kind: 'stop', stopRuleIds: ['previous', unsafeRule.id], summary: OFFLINE_NOTICE + '. ' + unsafeRule.message,
    });
    expect(stopView({ ...saved, stopRuleIds: ['foreign'] }, input, base.documents, packs)).toBeNull();
  });

  it('lets the approved dry-running rule direct a claim without a model clause', async () => {
    const input = { ...hxBase({ symptom: 'burning smell', severity: 'HIGH' }), stopRulePacks: undefined };
    const { decision } = await decideOnSite(input, deps('offline', [{ text: cloudAnswer({ kind: 'escalate' }) }]));
    expect(decision).toMatchObject({ kind: 'file_warranty_claim', stopRuleIds: ['stop_dry_run'], warranty: { status: 'NEEDS_REVIEW', quote: null } });
  });

  it('reviews an unreadable SDK candidate after one cloud retry or a local response', async () => {
    const turn = { unreadable: true };
    const calls: unknown[] = [];
    for (const model of [deps([turn, turn], [], calls), deps('offline', [turn, turn])]) {
      const { decision } = await decideOnSite(hxBase(), model);
      expect(decision).toMatchObject({ kind: 'escalate', fieldActionId: null, warranty: { status: 'NEEDS_REVIEW' } });
    }
    expect(calls).toHaveLength(2);
  });

  it.each(['not json', cloudAnswer({ kind: 'replace_pump' }), cloudAnswer({ fieldActionId: 42 }),
    cloudAnswer({ missingEvidence: ['invalid'] }), cloudAnswer({ warranty: { status: [] } }),
    cloudAnswer({ kind: 'fix_on_site', fieldActionId: hxSealAction.id, citations: 42 }),
    cloudAnswer({ kind: 'fix_on_site', fieldActionId: hxSealAction.id, citations: [{ docId: hxDoc.id, pdfPage: 'two', quote: 'text' }] })])('reviews a repeated malformed answer', async text => {
    const log: unknown[] = [];
    const { decision } = await decideOnSite(hxBase(), deps([{ text }, { text }], [], log));
    expect(log).toHaveLength(2);
    expect(decision).toMatchObject({ kind: 'escalate', fieldActionId: null, warranty: { status: 'NEEDS_REVIEW' } });
  });

  it('fix_on_site for a technician without the qualification becomes escalate without steps', async () => {
    const input = { ...hxBase(), technician: { ...(case3.Technician[0] as Technician), certifications: [] } };
    const turn = { text: cloudAnswer({ kind: 'fix_on_site', fieldActionId: hxSealAction.id }) };
    const log: unknown[] = [];
    const { decision } = await decideOnSite(input, deps([turn, turn], [], log));
    expect(log).toHaveLength(2);
    expect(decision).toMatchObject({ kind: 'escalate', fieldActionId: null, steps: [], safetyFirst: [] });
    expect(decision.summary).toContain('qualification electrical');
  });
});

describe('decideOnSite action source', () => {
  const repair = () => cloudAnswer({
    kind: 'fix_on_site', fieldActionId: hxSealAction.id, citations: [],
    warranty: { status: 'NEEDS_REVIEW', reason: 'Not assessed.', docId: null, pdfPage: null, quote: null },
  });

  it('a moved passage invalidates the approved action', async () => {
    const input = { ...hxBase(), documents: [{ ...hxBase().documents[0], pages: ['Cover page of the terms.', ...pages] }] };
    const { decision } = await decideOnSite(input, deps([{ text: repair() }, { text: repair() }]));
    expect(decision.steps).toEqual([]);
  });

  it('an action source whose quote is no longer in the document is not shown', async () => {
    const input = { ...hxBase(), documents: [{ ...hxBase().documents[0], pages: pages.map((p) => p.replace(hxSealAction.source.quote, '')) }] };
    const { decision } = await decideOnSite(input, deps([{ text: repair() }, { text: repair() }]));
    expect(decision.docAnswer.citations.map((c) => c.quote)).not.toContain(hxSealAction.source.quote);
    expect(decision.steps).toEqual([]);
  });
});

describe('decideOnSite warranty clause', () => {
  const serialClause = { docId: hxDoc.id, pdfPage: 2, quote: 'A legible serial number is required for any claim.' };
  const position = (status: string, clause: Record<string, unknown> = { docId: null, pdfPage: null, quote: null }) => cloudAnswer({
    kind: 'collect_evidence', summary: 'Retake the nameplate photo.', citations: [], missingEvidence: ['nameplate_photo'],
    warranty: { status, reason: 'Coverage cannot be determined because the serial number is not visible.', ...clause },
  });
  const expectNoCitation = (decision: { warranty: { status: string; reason: string; quote: string | null } }, status: string) => {
    expect(decision.warranty).toMatchObject({ status: 'NEEDS_REVIEW', quote: null });
    expect(decision.warranty.reason.startsWith(`${NO_CITATION}: the model gave ${status}`)).toBe(true);
  };

  it('a warranty position with a clause found on the page passes on the first call', async () => {
    const log: unknown[] = [];
    const { decision } = await decideOnSite(hxBase(), deps([{ text: position('INSUFFICIENT_EVIDENCE', serialClause) }], [], log));
    expect(log).toHaveLength(1);
    expect(decision.warranty).toMatchObject({ status: 'INSUFFICIENT_EVIDENCE', pdfPage: 2, quote: serialClause.quote });
    expect(decision.summary).toBe(`Collect: nameplate photo. Warranty: INSUFFICIENT_EVIDENCE (p. 2): ${serialClause.quote}`);
  });

  it('a position without a clause is asked once more, and the retried clause gets the page where it is', async () => {
    const log: unknown[] = [];
    const { decision } = await decideOnSite(hxBase(), deps([
      { text: position('INSUFFICIENT_EVIDENCE') },
      { text: position('INSUFFICIENT_EVIDENCE', { ...serialClause, pdfPage: 3 }) },
    ], [], log));
    expect(log).toHaveLength(2);
    expect(JSON.stringify(log[1])).toContain('Answer again: copy every quote verbatim');
    expect(decision.warranty).toMatchObject({ status: 'INSUFFICIENT_EVIDENCE', pdfPage: 2, quote: serialClause.quote });
    expect(decision.bytesSent).toBeGreaterThan(bytesOf(log[0]));
  });

  it('an accepted correction replaces the rejected position', async () => {
    const second = { ...position('NEEDS_REVIEW'), warranty: { status: 'NEEDS_REVIEW', reason: 'Second answer: needs a person.', docId: null, pdfPage: null, quote: null } };
    const { decision } = await decideOnSite(hxBase(), deps([{ text: position('INSUFFICIENT_EVIDENCE') }, { text: second }]));
    expect(decision.kind).toBe('collect_evidence');
    expect(decision.warranty.reason).not.toContain('serial number is not visible');
    expect(decision.warranty.reason).not.toContain('Second answer');
  });

  it('warranty terms kept as a section of a manual count when the quote is in its page text', async () => {
    const manual = { ...hxDoc, kind: 'manual' } as DocLibraryEntry;
    const input = { ...hxBase(), library: [manual], documents: [{ ...hxBase().documents[0], entry: manual }] };
    const { decision } = await decideOnSite(input, deps([{ text: position('INSUFFICIENT_EVIDENCE', serialClause) }]));
    expect(decision.warranty).toMatchObject({ status: 'INSUFFICIENT_EVIDENCE', pdfPage: 2 });
  });

  it('without page text even a quote the network verified is not a warranty clause', async () => {
    const verifiedQuote = { docId: 'doc_aw9_manual', pdfPage: hpAction.source.pdfPage, quote: hpAction.source.quote };
    const { decision } = await decideOnSite(hpBase(), deps([{ text: position('COVERED', verifiedQuote) }, { text: position('COVERED', verifiedQuote) }]));
    expectNoCitation(decision, 'COVERED');
  });

  it.each([
    ['"warranted"', 'Further inspection is warranted when the seal weeps after the first hour.'],
    ['"remove the cover"', 'Remove the cover and inspect the seal faces for scoring marks.'],
    ['"précoverage"', 'The précoverage test runs before the seal faces are inspected.'],
  ])('a page whose only warranty-like word is %s does not hold a clause', async (_, line) => {
    const input = { ...hxBase(), documents: [{ ...hxBase().documents[0], pages: [...pages, line] }] };
    const clause = { docId: hxDoc.id, pdfPage: pages.length + 1, quote: line };
    const { decision } = await decideOnSite(input, deps([{ text: position('INSUFFICIENT_EVIDENCE', clause) }, { text: position('INSUFFICIENT_EVIDENCE', clause) }]));
    expectNoCitation(decision, 'INSUFFICIENT_EVIDENCE');
  });

  it('the minimum length counts characters, not UTF-16 units: ten astral letters are not a clause', async () => {
    const astral = '\u{10400}'.repeat(10);
    const input = { ...hxBase(), documents: [{ ...hxBase().documents[0], pages: [...pages, `Warranty ${astral}`] }] };
    const clause = { docId: hxDoc.id, pdfPage: pages.length + 1, quote: astral };
    expect(astral.length).toBe(20);
    const { decision } = await decideOnSite(input, deps([{ text: position('COVERED', clause) }, { text: position('COVERED', clause) }]));
    expectNoCitation(decision, 'COVERED');
  });

  it('NEEDS_REVIEW with nothing invented needs no retry, and the summary is written by code', async () => {
    const log: unknown[] = [];
    const { decision } = await decideOnSite(hxBase(), deps([{ text: { ...position('NEEDS_REVIEW'), summary: 'Covered: file a claim now.' } }], [], log));
    expect(log).toHaveLength(1);
    expect(decision.warranty).toMatchObject({ status: 'NEEDS_REVIEW', quote: null });
    expect(decision.warranty.reason.startsWith(NO_CITATION)).toBe(false);
    expect(decision.summary).toBe('Collect: nameplate photo.');
  });

  it.each([true, false])('uses the last attempt locally after connectivity loss (valid=%s)', async valid => {
    let calls = 0;
    const flaky: DecisionDeps = { ...deps([], [{ text: valid ? { kind: 'collect_evidence', fieldActionId: null, summary: 'Review' } : {} }]), cloudModel: async () => ({ generateContent: async () => {
      if (calls++ > 0) throw offlineError();
      return fakeModel([{ text: position('INSUFFICIENT_EVIDENCE') }]).generateContent({ contents: [] });
    } }) };
    const { decision, offline } = await decideOnSite(hxBase(), flaky);
    expect(offline).toBe(true);
    expect(decision.kind).toBe(valid ? 'collect_evidence' : 'escalate');
    expect(decision.warranty.status).toBe('NEEDS_REVIEW');
  });

  function storedContext(input: DecisionInput, example: typeof case1 | typeof case3 = case3) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(input.now));
    const repo = createMemoryRepository('decision-acceptance', {
      workOrders: example.WorkOrder.map(order => ({ ...order, reportedSymptom: 'Routine service' })) as import('../../../../src/domain').WorkOrder[],
      devices: example.Device as Device[], devicePacks: [input.pack], technicians: [input.technician as Technician],
      fieldActions: [...input.actions], docLibrary: [...input.library], partStock: [...input.stock],
    });
    const loader = vi.spyOn(draft, 'loadDraftDocument').mockImplementation(async entry => {
      const doc = input.documents.find(d => d.entry.id === entry.id);
      if (!doc?.pages || !doc.pdf) throw new Error('Missing fixture document');
      return { entry, pages: doc.pages, pdf: doc.pdf };
    });
    onTestFinished(() => { loader.mockRestore(); repo.close(); vi.useRealTimers(); });
    return { repo, record: { ...example.SharedCase[0] as SharedCase, decision: null, payload: input.payload } };
  }

  const pumpSpellings = [
    'ｓｃｏｒｃｈｅｄ', 'ѕcorched', 'scοrched', '𝐬𝐜𝐨𝐫𝐜𝐡𝐞𝐝', '3scorched', 'sc\u20e3orched',
    'noise\u20e3sc\u20e3orched', 's\ufe0fcorched', 'sco💧rched', 'sc\ufe0f\u20e3orched', 'sc\u0301orched', 'BURNİNG smell', 'burnıng smell', 'dry-running', 'dry💧running',
  ];
  const bypassSpellings = ['bypaß', 'BYPAẞ', 'ｂｙｐａｓｓ', '3bypass', 'bуpass'];

  function mixedSpellings(): string[] {
    const alternatives = ['sSｓѕ𝐬', 'cCｃс𝐜', 'oOｏοо𝐨', 'rRｒ𝐫', 'cCｃс𝐜', 'hHｈ𝐡', 'eEｅе𝐞', 'dDｄ𝐝'];
    let seed = 568;
    function pick<T>(items: readonly T[]): T {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return items[Math.floor(seed / 2 ** 32 * items.length)];
    }
    const symptoms = new Set<string>();
    while (symptoms.size < 2048) {
      const word = alternatives.map(letters => pick([...letters]) + pick(['', '\u0301', '\u20e3'])).join('');
      symptoms.add(pick(['', '3', '⚠️']) + word);
    }
    return [...symptoms];
  }

  it.each([
    { name: 'Halvorn SR-04', example: case3, base: hxBase, spellings: pumpSpellings, id: 'stop_dry_run', kind: 'file_warranty_claim' },
    { name: 'AW-9 safety bypass', example: case1, base: hpBase, spellings: bypassSpellings, id: 'stop_aw9_safety_bypass', kind: 'stop' },
    { name: '2,048 mixed spellings', example: case3, base: hxBase, spellings: mixedSpellings(), id: 'stop_dry_run', kind: 'file_warranty_claim' },
  ])('$name wins online, offline and over a stored repair', async ({ example, base, spellings, id, kind }) => {
    const input = base();
    const action = input.actions[0];
    const fix = cloudAnswer({ kind: 'fix_on_site', fieldActionId: action.id, citations: [],
      warranty: { status: 'NEEDS_REVIEW', reason: 'Review', docId: null, pdfPage: null, quote: null } });
    const { decision: saved } = await decideOnSite(input, deps([{ text: fix }]));
    expect(saved.steps).toEqual(action.steps);
    expect(saved.kind).toBe('fix_on_site');
    const { repo, record } = storedContext(input, example);
    const noModel = () => { throw new Error('STOP must precede inference'); };
    for (const symptom of spellings) {
      const payload = { ...input.payload, card: { ...input.payload.card, severity: 'HIGH' as const, symptom } };
      const current = { ...input, payload, stopRulePacks: STOP_RULE_PACKS };
      const expected = { kind, stopRuleIds: [id], fieldActionId: null, steps: [], warranty: { repairSteps: [] } };
      for (const online of [true, false]) {
        const { decision } = await decideOnSite(current, { online: () => online, cloudModel: noModel, localModel: noModel });
        expect(decision, symptom).toMatchObject(expected);
      }
      const view = await readStoredView(repo, { ...record, payload }, saved);
      expect(view.decision, symptom).toMatchObject(expected);
      await view.citations;
    }
  }, 30000);

  it.each(['unscorched', 'unѕcorched', 'q́scorched', 'laundry running', 'dry 3 running', 'burning insulation'])(
    'preserves the approved repair for %s', async symptom => {
      const input = { ...hxBase({ symptom, severity: 'HIGH' }), stopRulePacks: STOP_RULE_PACKS };
      const answer = { kind: 'fix_on_site', fieldActionId: hxSealAction.id, summary: 'Review' };
      const { decision } = await decideOnSite(input, deps([{ text: cloudAnswer(answer) }]));
      const offline = await decideOnSite(input, deps('offline', [{ text: answer }]));
      const { repo, record } = storedContext(input);
      const stored = await readStoredView(repo, record, decision);
      for (const result of [decision, offline.decision, stored.decision]) {
        expect(result).toMatchObject({ kind: 'fix_on_site', stopRuleIds: [], steps: hxSealAction.steps });
      }
    });

  it('preserves the printed spelling when a warranty clause expands under case folding', async () => {
    const input = hxBase();
    const printed = 'Warranty covers Straße seals.';
    input.documents = [{ ...input.documents[0], pages: [printed] }];
    const warranty = { ...cloudAnswer().warranty, quote: printed.toUpperCase() };
    const response = { text: cloudAnswer({ citations: [], warranty }) };
    const { decision } = await decideOnSite(input, deps([response, response]));
    expect(decision.warranty).toMatchObject({ status: 'COVERED', quote: printed, pdfPage: 1 });
  });

  it.each(['\u2060', '\\u2060'])('rejects a forbidden character in an overwritten summary (%j)', async character => {
    const text = '{"summary":"' + character + '",' + JSON.stringify(cloudAnswer()).slice(1);
    const requests: unknown[] = [];
    const { decision } = await decideOnSite(hxBase(), deps([{ text }, { text }], [], requests));
    expect(requests).toHaveLength(2);
    expect(decision).toMatchObject({ kind: 'escalate', steps: [], warranty: { status: 'NEEDS_REVIEW' } });
  });

  it('accepts a literal backslash and Unicode escape text in a model summary', async () => {
    const proposal = cloudAnswer({ summary: 'Printed as \\u2060 on the label.' });
    const { decision } = await decideOnSite(hxBase(), deps([{ text: proposal }]));
    expect(decision.warranty.status).toBe('COVERED');
  });

  const forms = ['NFC', 'NFD'] as const;
  function categorySamples(pattern: RegExp, count: number): string[] {
    const sample: string[] = [];
    let seed = 561;
    let seen = 0;
    for (let code = 0; code <= 0x10ffff; code++) {
      const char = String.fromCodePoint(code);
      if (!pattern.test(char)) continue;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const index = seen < count ? seen : seed % (seen + 1);
      if (index < count) sample[index] = char;
      seen++;
    }
    return sample;
  }
  const formats = categorySamples(/\p{Cf}/u, 3);
  const spaces = ['\t', '\r', '\n', ...categorySamples(/\p{Z}/u, 3)];
  const forbidden = [...formats, ...categorySamples(/(?![\t\r\n])\p{Cc}/u, 3), '\u200c', '\u2060', '\ufeff'];
  const dashes = categorySamples(/\p{Pd}/u, 4);
  const quotes = categorySamples(/[\p{Pi}\p{Pf}'"‚„]/u, 4).map(c => [c, c, c, c]);
  const corruptions = [...forbidden, ...spaces, ...categorySamples(/\p{M}/u, 3), 'а', 'ο'];
  const formsMatrix = forms.flatMap(pageForm => forms.map(modelForm => ({ pageForm, modelForm })));

  it('D14 rejects a decomposed warranty keyword embedded in another word', async () => {
    const input = hxBase();
    const quote = 'The approved service procedure applies here.';
    input.documents = [{ ...input.documents[0], pages: ['précoverage'.normalize('NFD') + ': ' + quote] }];
    const warranty = { status: 'COVERED', reason: 'Review', docId: hxDoc.id, pdfPage: 1, quote };
    const answer = { text: cloudAnswer({ warranty, citations: [] }) };
    const { decision } = await decideOnSite(input, deps([answer, answer]));
    expect(decision.kind).toBe('escalate');
    expect(decision.warranty.status).toBe('NEEDS_REVIEW');
  });

  it.each(formsMatrix)('D14 text and stored evidence page=$pageForm model=$modelForm', async ({ pageForm, modelForm }) => {
    const input = hxBase();
    const doc = { ...input.documents[0], pages: [''] };
    input.documents = [doc];
    const { repo, record } = storedContext(input);
    for (const [i, space] of spaces.entries()) {
      for (const [j, dash] of dashes.entries()) {
        for (const [open, close, left, right] of quotes) {
          const text = `Café${dash}joint${space}${open}inspection${close}${space}${left}terminée${right}.`.normalize(pageForm);
          const proposed = `café${dash}joint ${open}inspection${close} ${left}terminée${right}.`.normalize(modelForm);
          const ref = { docId: hxDoc.id, pdfPage: 1, quote: (i + j) % 2 ? proposed.toUpperCase() : proposed };
          const answer = { text: cloudAnswer({ citations: [ref], warranty: { status: 'COVERED', reason: 'Review', ...ref } }) };
          for (const word of ['Coverage', 'précoverage', 'q\u0301coverage', 'coverage\u0338']) {
            doc.pages[0] = word.normalize(pageForm) + ': ' + text;
            const log: unknown[] = [];
            const { decision } = await decideOnSite(input, deps([answer, answer], [], log));
            const covered = word === 'Coverage';
            expect(log).toHaveLength(covered ? 1 : 2);
            expect(decision.kind).toBe(covered ? 'file_warranty_claim' : 'escalate');
            expect(decision.warranty.quote).toBe(covered ? text : null);
            const stored = { ...decision, kind: 'file_warranty_claim' as const,
              docAnswer: { ...decision.docAnswer, citations: [{ ...hxSealAction.source, ...ref }] },
              warranty: { ...decision.warranty, status: 'COVERED' as const, pdfPage: 1, quote: ref.quote } };
            const reopened = await readStoredView(repo, record, stored);
            expect(reopened.decision.kind).toBe(decision.kind);
            expect(reopened.decision.warranty.quote).toBe(covered ? text : null);
            expect(reopened.decision.docAnswer.citations.map(c => c.quote)).toEqual(covered ? [text] : []);
          }
        }
      }
    }
  });

  it('D14 control: count matched source graphemes before case folding', async () => {
    for (const length of [10, 19, 20]) {
      const input = hxBase();
      const quote = 'İ'.repeat(length);
      input.documents = [{ ...input.documents[0], pages: ['Warranty: ' + quote] }];
      const warranty = { ...cloudAnswer().warranty, quote };
      const answer = { text: cloudAnswer({ citations: [], warranty }) };
      expect((await decideOnSite(input, deps([answer, answer]))).decision.kind).toBe(length === 20 ? 'file_warranty_claim' : 'escalate');
    }
  });

  it.each(['page', 'clause', 'keyword', 'symptom', 'error code'] as const)('D14 refusal: %s with a control inside a word', async field => {
    for (const char of forbidden) {
      const input = hxBase();
      const quote = 'The mechanical seal qualifies for replacement.';
      const tainted = quote.replace('mechanical', 'mech' + char + 'anical');
      input.documents = [{ ...input.documents[0], pages: [(field === 'keyword' ? 'anti' + char + 'warranty' : 'Warranty') + ': ' + (field === 'page' ? tainted + '. ' + quote : quote)] }];
      if (field === 'symptom') input.payload = hxPayload({ symptom: 'sco' + char + 'rched impeller', severity: 'HIGH' });
      if (field === 'error code') input.errorCodes = ['E' + char + '7'];
      const answer = { text: cloudAnswer({ citations: [], warranty: { ...cloudAnswer().warranty, quote: field === 'clause' ? quote.replace(' ', char) : quote } }) };
      const cardInput = field === 'symptom' || field === 'error code';
      if (cardInput) input.stopRulePacks = STOP_RULE_PACKS;
      const turn = cardInput ? { text: cloudAnswer({ kind: 'fix_on_site', fieldActionId: hxSealAction.id,
        citations: [], warranty: { status: 'NEEDS_REVIEW', reason: 'Review', docId: null, pdfPage: null, quote: null } }) } : answer;
      const log: unknown[] = [];
      const { decision } = await decideOnSite(input, deps([turn, turn], [], log));
      expect(decision).toMatchObject({ kind: 'escalate', warranty: { status: 'NEEDS_REVIEW' }, steps: [], docAnswer: { citations: [] } });
      expect(log).toHaveLength(cardInput ? 0 : 2);
    }
  });

  function* taintEachText(value: unknown, char: string): Generator<unknown> {
    if (typeof value === 'string') yield value + char;
    if (Array.isArray(value)) {
      for (const [index, entry] of value.entries()) {
        for (const modified of taintEachText(entry, char)) yield value.map((item, i) => i === index ? modified : item);
      }
    } else if (value && typeof value === 'object') {
      for (const [key, entry] of Object.entries(value)) {
        for (const modified of taintEachText(entry, char)) yield { ...value, [key]: modified };
      }
    }
  }

  it('D14 refusal: each model and saved text field, including discarded display fields', async () => {
    const input = hxBase();
    const raw = cloudAnswer({ kind: 'fix_on_site', fieldActionId: hxSealAction.id, missingEvidence: ['purchase_proof'] });
    const { decision } = await decideOnSite(input, deps([{ text: cloudAnswer({ kind: 'fix_on_site', fieldActionId: hxSealAction.id }) }]));
    const { repo, record } = storedContext(input);
    for (const char of forbidden) {
      for (const text of taintEachText(raw, char)) {
        const log: unknown[] = [];
        const result = await decideOnSite(input, deps([{ text }, { text }], [], log));
        expect(result.decision.warranty.status).toBe('NEEDS_REVIEW');
        expect(log).toHaveLength(2);
      }
      for (const saved of taintEachText(decision, char)) {
        const result = await readStoredView(repo, record, saved as typeof decision);
        expect(result.decision).toMatchObject({ kind: 'escalate', warranty: { status: 'NEEDS_REVIEW' }, steps: [], docAnswer: { citations: [] } });
      }
    }
  });

  it.each(['x'.repeat(64), 'x'.repeat(65), 'rule.with.dot'])('D23 shared rule syntax: %s', async id => {
    const input = hxBase();
    const pack = { packId: input.pack.id, packVersion: input.pack.version, rules: [{ ...unsafeRule, id }] };
    const load = () => loadStopRulePacks({ packs: [pack] });
    const valid = id.length === 64;
    if (valid) expect(load()[0].rules[0].id).toBe(id);
    else expect(load).toThrow();
    const { repo, record } = storedContext(input);
    const { decision } = await decideOnSite(input, deps([{ text: cloudAnswer({ kind: 'fix_on_site', fieldActionId: hxSealAction.id }) }]));
    const { decision: reopened } = await readStoredView(repo, record, { ...decision, stopRuleIds: [id] });
    expect(reopened.kind).toBe(valid ? 'fix_on_site' : 'escalate');
    if (!valid) expect(reopened).toMatchObject({ steps: [], warranty: { status: 'NEEDS_REVIEW' }, docAnswer: { citations: [] } });
  });

  it('D14 control: empty summary and reason consume the retry', async () => {
    for (const blank of ['\u200b', ...spaces]) {
      for (const proposal of [cloudAnswer({ summary: blank }), cloudAnswer({ warranty: { ...cloudAnswer().warranty, reason: blank } })]) {
        const answer = { text: proposal };
        const log: unknown[] = [];
        const { decision } = await decideOnSite(hxBase(), deps([answer, answer], [], log));
        expect(log).toHaveLength(2);
        expect(decision.warranty.status).toBe('NEEDS_REVIEW');
      }
    }
  });

  it('D14 matches natural STOP phrases and preserves the rule citation', () => {
    const input = hxBase();
    for (const space of spaces) {
      for (const dash of dashes) {
        const source = 'Café' + space + 'inspection.';
        const rule = { ...unsafeRule, when: { symptomKeywords: ['fuite café' + dash + 'joint'], severityAtLeast: null, errorCodes: [] },
          source: { pdfPage: 1, quote: 'CAFÉ inspection.'.normalize('NFD') } };
        const result = stopView({ origin: 'in_cloud', offline: false, ms: 0, bytesSent: 0, decidedAt: input.now },
          { packId: input.pack.id, packVersion: input.pack.version, severity: null, errorCodes: [], symptom: ('FUITE' + space + 'CAFÉ' + dash + 'JOINT').normalize('NFD') },
          [{ ...input.documents[0], pages: [source] }], [{ packId: input.pack.id, packVersion: input.pack.version, rules: [rule] }]);
        expect(result?.docAnswer.citations[0]?.quote).toBe(source);
      }
    }
  });

  it('D14 rejects malformed catalogue identifiers in model proposals', async () => {
    const input = hxBase();
    for (const bad of corruptions) {
      const corrupt = (value: string) => value.slice(0, 2) + bad + value.slice(2);
      const action = hxSealAction;
      for (const changed of [{ ...action, id: corrupt(action.id) },
        { ...action, filterBy: { ...action.filterBy, manufacturer: corrupt(action.filterBy.manufacturer) } },
        { ...action, filterBy: { ...action.filterBy, family: corrupt(action.filterBy.family) as DevicePack['family'] } },
        { ...action, parts: [{ ...action.parts[0], partNumber: corrupt(action.parts[0].partNumber) }] }, action]) {
        const turn = { text: cloudAnswer({ kind: changed === action ? corrupt('fix_on_site') : 'fix_on_site', fieldActionId: changed.id }) };
        const log: unknown[] = [];
        const { decision } = await decideOnSite({ ...input, actions: [changed] }, deps([turn, turn], [], log));
        expect(log).toHaveLength(2);
        expect(decision).toMatchObject({ kind: 'escalate', steps: [], warranty: { status: 'NEEDS_REVIEW' } });
      }
      const partNumber = corrupt(stock[0].partNumber);
      expect(dispatchStockCall({ name: 'checkPartStock', args: { partNumber } }, { ...input, stock: [{ ...stock[0], partNumber }] })).toHaveProperty('error');
      const call = { calls: [{ name: 'checkPartStock', args: { partNumber } }], text: cloudAnswer() };
      const log: unknown[] = [];
      const outcome = await decideOnSite(input, deps([call, call], [], log));
      expect(log).toHaveLength(2);
      expect(outcome.decision).toMatchObject({ kind: 'escalate', partsAvailability: [], warranty: { status: 'NEEDS_REVIEW' } });
    }
  });

  it.each(['foreign', 'malformed', 'mixed'] as const)('D14/D23 stored rule IDs: %s', async variant => {
    const input = hxBase();
    const { repo, record } = storedContext(input);
    const turn = { text: cloudAnswer({ kind: 'fix_on_site', fieldActionId: hxSealAction.id }) };
    const { decision } = await decideOnSite(input, deps([turn]));
    for (const char of [...corruptions, '\u200c', '\u200d', '\u2060']) {
      const malformed = 'stop_' + char + 'dry_run';
      const stopRuleIds = variant === 'foreign' ? ['foreign_rule'] : variant === 'malformed' ? [malformed] : ['foreign_rule', 'stop_dry_run', malformed];
      const saved = { ...decision, stopRuleIds };
      const view = await readStoredView(repo, record, saved);
      if (variant === 'foreign') {
        expect(view.decision).toMatchObject({ kind: decision.kind, steps: decision.steps, docAnswer: { citations: decision.docAnswer.citations } });
      } else {
        expect(view.decision).toMatchObject({ kind: 'escalate', steps: [], fieldActionId: null, docAnswer: { citations: [] }, warranty: { status: 'NEEDS_REVIEW' } });
        const live = { ...record, payload: hxPayload({ symptom: 'scorched impeller', severity: 'HIGH' }) };
        expect((await readStoredView(repo, live, saved)).decision.stopRuleIds).toContain('stop_dry_run');
      }
    }
  });

  const availabilityCases = ['live', 'stored'].flatMap(path =>
    [0, 1, 2, 3].map(mask => ({ path, firstLoaded: Boolean(mask & 1), secondLoaded: Boolean(mask & 2) })));

  it.each(availabilityCases)('D24 STOP evidence $path first=$firstLoaded second=$secondLoaded', async ({ path, firstLoaded, secondLoaded }) => {
    const base = hxBase({ symptom: 'scorched impeller', severity: 'HIGH' });
    const rule = STOP_RULE_PACKS.find(p => p.packId === base.pack.id)!.rules.find(r => r.id === 'stop_dry_run')!;
    const first = { ...base.documents[0], entry: { ...hxDoc, pages: 3 }, pages: ['', '', rule.source.quote] };
    const second = { ...first, entry: { ...first.entry, id: 'second_manual', url: '/second.pdf' } as DocLibraryEntry };
    const input: DecisionInput = { ...base, pack: { ...base.pack, docIds: [first.entry.id, second.entry.id] },
      stopRulePacks: STOP_RULE_PACKS, library: [first.entry, second.entry], documents: [] };
    const { repo, record } = storedContext(input);
    const previous = (case3.SharedCase[0] as SharedCase).decision!;
    for (const content of ['duplicate', 'different', 'short', 'unknown length']) {
      second.entry.pages = content === 'short' ? 2 : content === 'unknown length' ? null : 3;
      second.pages = content === 'short' ? ['', ''] : ['', '', content === 'different' ? 'Other passage' : rule.source.quote];
      await repo.put('docLibrary', second.entry);
      for (const omitUnavailable of [true, false]) {
        input.documents = [first, second].flatMap((doc, index) => {
          if (index === 0 ? firstLoaded : secondLoaded) return [doc as DecisionInput['documents'][number]];
          return omitUnavailable ? [] : [{ entry: doc.entry, pages: null, pdf: null }];
        });
        const expected = firstLoaded && (content === 'short' || (secondLoaded && content === 'different'))
          ? [{ ...rule.source, docId: first.entry.id, url: first.entry.url, source: 'library' }] : [];
        if (path === 'live') {
          const { decision } = await decideOnSite(input, deps([]));
          expect(decision.summary).toBe(rule.message);
          expect(decision.docAnswer.citations, content).toEqual(expected);
        } else {
          const view = await readStoredView(repo, record, previous);
          expect(view.decision.summary).toBe(rule.message);
          expect(view.decision.docAnswer.citations).toEqual([]);
          expect(await view.citations, content).toEqual(expected);
        }
      }
    }
  });

  const foreignAction = { ...hxSealAction, id: 'foreign_brand_repair', filterBy: { ...hxSealAction.filterBy, manufacturer: 'Other' } };
  function dualBrandInput() {
    const input = hxBase();
    const auth = input.technician.authorizations[0];
    return { ...input, actions: [hxSealAction, foreignAction], technician: { ...input.technician,
      authorizations: [auth, { ...auth, manufacturer: foreignAction.filterBy.manufacturer }] } };
  }

  it.each(['cloud', 'device', 'stored'])('rejects another authorized brand on the %s path', async path => {
    const input = dualBrandInput();
    const turn = { text: cloudAnswer({ kind: 'fix_on_site', fieldActionId: foreignAction.id }) };
    const log: unknown[] = [];
    if (path === 'stored') {
      const { repo, record } = storedContext(input);
      const { decision } = await decideOnSite(input, deps([{ text: cloudAnswer({ kind: 'fix_on_site', fieldActionId: hxSealAction.id }) }]));
      const view = await readStoredView(repo, record, { ...decision, fieldActionId: foreignAction.id });
      expect(view.decision).toMatchObject({ kind: 'escalate', fieldActionId: null, steps: [] });
    } else {
      const model = path === 'cloud' ? deps([turn, turn], [], log) : deps('offline', [turn, turn], log);
      const { decision } = await decideOnSite(input, model);
      expect(log).toHaveLength(2);
      expect(decision).toMatchObject({ kind: 'escalate', fieldActionId: null, steps: [] });
    }
  });

  it('derives claim eligibility from the stored inference origin', async () => {
    const input = hxBase();
    const { repo, record } = storedContext(input);
    const { decision } = await decideOnSite(input, deps([{ text: cloudAnswer() }]));
    for (const origin of ['on_device', 'in_cloud'] as const) {
      for (const offline of [false, true, undefined]) {
        const stored = { ...decision, origin, offline };
        if (offline === undefined) delete stored.offline;
        const view = await readStoredView(repo, record, stored);
        expect(view.decision.offline).toBe(origin === 'on_device');
        expect(view.decision.kind).toBe(origin === 'in_cloud' ? 'file_warranty_claim' : 'escalate');
        expect(view.decision.warranty.status).toBe(origin === 'in_cloud' ? 'COVERED' : 'NEEDS_REVIEW');
      }
    }
  });

  // Every first answer and every retry take each value of each dimension; the invariants hold for every pair.
  const scenarios = [false, true].flatMap((offline) => [false, true].flatMap((unsafe) =>
    [false, true].map((actionSelected) => ({ offline, unsafe, actionSelected }))));
  const batches = scenarios.flatMap(scenario => Array.from({ length: 16 }, (_, batch) => ({ ...scenario, batch })));
  it.each(batches)('invariants hold offline=$offline unsafe=$unsafe actionSelected=$actionSelected batch=$batch', async ({ offline, unsafe, actionSelected, batch }) => {
    const offTopic = 'Pump curve table for HX-850 at 50 Hz nominal speed and flow.';
    const repeatedFragment = 'leaking mechanical seal';
    const printedClause = 'Warranty — the manufacturer’s  terms apply.';
    const prefixed = `Service bulletin: ${hxSealAction.source.quote}`;
    const docPages = [...pages, repeatedFragment, printedClause, prefixed, offTopic];
    const invented = { docId: hxDoc.id, pdfPage: 1, quote: 'Every seal is covered for the life of the pump.' };
    const clauses: Record<string, Record<string, unknown>> = {
      good: { ...serialClause, quote: serialClause.quote.toUpperCase() }, actionPage: hxSealAction.source,
      typography: { docId: hxDoc.id, pdfPage: 1, quote: "warranty — the manufacturer’s terms apply." }, invented, empty: { ...serialClause, quote: '' }, missing: { docId: null, pdfPage: null, quote: null },
      short: { ...serialClause, quote: 'serial number' }, offTopic: { docId: hxDoc.id, pdfPage: docPages.length, quote: offTopic },
    };
    const citationSets = ['none', 'good', 'invented', 'null', 'repeatedClause', 'single', 'badSingle'] as const;
    const statuses = ['COVERED', 'NOT_COVERED', 'INSUFFICIENT_EVIDENCE', 'NEEDS_REVIEW'];
    const kinds = ['fix_on_site', 'file_warranty_claim', 'collect_evidence', 'escalate', 'stop', 'badJSON', 'badKind', 'badField'];
    const variants = statuses.flatMap((status) => kinds.flatMap((kind) => Object.keys(clauses).flatMap((clause) =>
      citationSets.flatMap((cites) => [false, true].map((stockFirst) => ({ status, kind, clause, cites, stockFirst }))))));
    const stockTurn: Turn = { calls: [{ id: 'stock', name: 'checkPartStock', args: { partNumber: 'HX-SEAL-850' } }] };
    // A stock round is an ordinary model call; only the turns with the JSON answer count as answers.
    const turnsOf = (v: (typeof variants)[number]): Turn[] => [...(v.stockFirst ? [stockTurn] : []), { text: answer(v) }];
    const answer = (v: (typeof variants)[number]) => v.kind === 'badJSON' ? '{' : ({
      kind: v.kind === 'badField' ? 'escalate' : v.kind, fieldActionId: v.kind === 'badField' ? 23 : actionSelected ? hxSealAction.id : null,
      summary: 'MODEL_ONLY_INSTRUCTION', missingEvidence: ['nameplate_photo'],
      warranty: { status: v.status, reason: 'Model reason.', ...clauses[v.clause] },
      citations: { single: { ...serialClause, quote: serialClause.quote.toUpperCase() }, badSingle: invented, none: [], good: [{ ...hxSealAction.source, quote: 'Impellers are covered' }, { ...hxSealAction.source, pdfPage: pages.length + 1, quote: repeatedFragment }, { ...hxSealAction.source, pdfPage: docPages.length - 1, quote: prefixed }], invented: [invented], null: [null], repeatedClause: [clauses[v.clause]] }[v.cites],
    });
    const onPage = (page: number, quote: string) => docPages[page - 1]?.includes(quote);
    const input = { ...dualBrandInput(), documents: [{ ...hxBase().documents[0], pages: docPages }] };

    const scenario = unsafe ? { ...input, payload: hxPayload({ symptom: 'scorched impeller', severity: 'HIGH' }), stopRulePacks: STOP_RULE_PACKS } : input;
    const { repo, record } = storedContext(scenario);
    const rule = STOP_RULE_PACKS.find(pack => pack.packId === input.pack.id)!.rules.find(rule => rule.id === 'stop_dry_run')!;
    const problems: string[] = [];
    for (let i = batch; i < variants.length; i += 16) {
      const first = variants[i];
      const second = variants[(i * 97 + 13) % variants.length];
      const label = `${JSON.stringify(first)} then ${JSON.stringify(second)}`;
      const turns = [...turnsOf(first), ...turnsOf(second)];
      const answers = turns.filter((t) => t.text !== undefined).length;
      try {
        const forbidden = () => { throw new Error('STOP consulted the model'); };
        const localCalls: unknown[] = [];
        const { decision: d } = await decideOnSite(scenario, unsafe ? { online: () => !offline, cloudModel: forbidden, localModel: forbidden } : offline ? deps('offline', [{ text: answer(first) }, { text: answer(second) }], localCalls) : deps(turns));
        const answered = offline ? localCalls.length : answers - turns.filter((t) => t.text !== undefined).length;
        const stored = JSON.parse(JSON.stringify(d));
        Object.assign(stored, { kind: 'fix_on_site', stopRuleIds: ['foreign_rule'], summary: 'stale summary', safetyFirst: ['stale safety'],
          steps: ['stale step'], partsAvailability: [{ partNumber: 'stale part' }] });
        stored.docAnswer.citations = [invented];
        stored.warranty.quote = 'stale clause';
        if (i % 3 !== 0) {
          Object.assign(stored, { partsAvailability: [], kind: i % 3 === 1 ? 'fix_on_site' : 'file_warranty_claim',
            fieldActionId: i % 3 === 1 ? foreignAction.id : null, origin: 'on_device', offline: false });
          stored.docAnswer.citations = [hxSealAction.source];
          stored.warranty = { ...d.warranty, status: 'COVERED', pdfPage: 1, quote: hxSealAction.source.quote };
        }
        const view = await readStoredView(repo, record, stored);
        const projected = view.decision;
        if (unsafe) {
          const citations = await view.citations;
          if (projected.kind !== rule.decision || !projected.summary.endsWith(rule.message)
            || projected.fieldActionId !== null || projected.steps.length || projected.docAnswer.citations.length
            || projected.warranty.quote !== null || !isDeepStrictEqual(citations, d.docAnswer.citations)) problems.push(`${label}: stored STOP evidence`);
        } else if (projected.kind !== 'escalate' || projected.warranty.status !== 'NEEDS_REVIEW'
          || projected.steps.length || projected.fieldActionId !== null) problems.push(`${label}: unsafe stored decision`);
        if (!unsafe && (answered < 1 || answered > 2)) problems.push(`${label}: ${answered} final answers, at most one retry allowed`);
        if (!unsafe && first.kind.startsWith('bad') && answered !== 2) problems.push(`${label}: malformed answer skipped retry`);
        const chosen = answered === 1 ? first : second;
        if (!unsafe && !offline && first.cites === 'badSingle' && answered !== 2) problems.push(`${label}: singleton skipped retry`);
        if (!offline && !unsafe && first.cites === 'single' && answered !== 2) problems.push(`${label}: singleton accepted`);
        if (d.summary.includes('MODEL_ONLY_INSTRUCTION') || d.docAnswer.answer !== d.summary) problems.push(`${label}: model summary`);
        if (!unsafe && chosen.kind === 'file_warranty_claim' && d.warranty.status === 'COVERED' && d.warranty.quote && d.kind !== 'file_warranty_claim') problems.push(`${label}: supported claim lost`);
        if (!unsafe && d.kind === 'file_warranty_claim' && !(d.warranty.status === 'COVERED' && d.warranty.quote)) problems.push(`${label}: unsupported claim`);
        if (!unsafe && chosen.kind === 'stop' && d.kind !== 'escalate') problems.push(`${label}: unconfirmed stop`);
        if (unsafe && d.kind !== rule.decision) problems.push(`${label}: rule did not stop decision`);
        if (!unsafe && !actionSelected && first.kind === 'fix_on_site' && !offline && answered !== 2) problems.push(`${label}: missing repair retry`);
        if (!unsafe && !actionSelected && chosen.kind === 'fix_on_site' && (d.kind !== 'escalate' || d.warranty.status !== 'NEEDS_REVIEW')) problems.push(`${label}: invalid repair escaped review`);
        if (!unsafe && chosen.kind.startsWith('bad') && (d.kind !== 'escalate' || d.warranty.status !== 'NEEDS_REVIEW')) problems.push(`${label}: malformed answer escaped review`);
        if (unsafe) {
          if (d.summary !== (offline ? OFFLINE_NOTICE + '. ' : '') + rule.message) problems.push(`${label}: changed STOP instruction`);
          const ruleOnly = d.docAnswer.citations.length === 1 && d.docAnswer.citations.every((c) =>
            c.quote === rule.source.quote && c.pdfPage === rule.source.pdfPage && c.docId === hxDoc.id && c.url === hxDoc.url);
          if (!ruleOnly || d.warranty.quote !== null || d.warranty.pdfPage !== null) problems.push(`${label}: STOP exposed non-rule evidence or lost its source`);
          if (d.warranty.reason !== rule.message || d.partsAvailability.length || d.missingEvidence.length) problems.push(`${label}: STOP retained model output`);
        }
        if (d.warranty.status !== 'NEEDS_REVIEW' && !(d.warranty.quote && d.warranty.pdfPage && onPage(d.warranty.pdfPage, d.warranty.quote))) {
          problems.push(`${label}: position ${d.warranty.status} without a confirmed clause`);
        }
        for (const c of d.docAnswer.citations) if (c.pdfPage === null || !onPage(c.pdfPage, c.quote)) problems.push(`${label}: citation not on its page: ${c.quote}`);
      } catch (e) {
        problems.push(`${label}: threw ${(e as Error).message}`);
      }
    }
    expect(problems.slice(0, 5)).toEqual([]);
  });
});

describe('thresholds from the pack data', () => {
  const threshold = hpAction.thresholds![0];
  const fixHx = () => deps([{ text: {
    kind: 'fix_on_site', fieldActionId: hpAction.id, summary: 'Clean the heat exchanger.', citations: [],
    warranty: { status: 'NEEDS_REVIEW', reason: 'No clause read.', docId: null, pdfPage: null, quote: null }, missingEvidence: [],
  } }]);
  const thresholdCitation = { ...hpAction.source, pdfPage: threshold.source.pdfPage, quote: threshold.source.quote };

  it('compares a reading with the limit of the action, without the model', () => {
    expect(checkThresholds(hpAction, [{ key: threshold.reading, value: 11.2, unit: 'K' }]))
      .toEqual([{ threshold, reading: { key: threshold.reading, value: 11.2, unit: 'K' }, holds: false }]);
    expect(checkThresholds(hpAction, [{ key: threshold.reading, value: 6.5, unit: 'K' }])[0].holds).toBe(true);
  });

  it('at the limit the manual is not met yet: below 8.0 K means 8.0 K still needs the repair', () => {
    expect(threshold).toMatchObject({ op: 'lt', value: 8, unit: 'K' });
    expect(checkThresholds(hpAction, [{ key: threshold.reading, value: 8.0, unit: 'K' }])[0].holds).toBe(false);
    expect(checkThresholds(hpAction, [{ key: threshold.reading, value: 7.9, unit: 'K' }])[0].holds).toBe(true);
  });

  it('a missing reading, another unit or an action without thresholds compares nothing', () => {
    expect(checkThresholds(hpAction, [])).toEqual([]);
    expect(checkThresholds(hpAction, [{ key: threshold.reading, value: 11.2, unit: '°C' }])).toEqual([]);
    expect(checkThresholds({ ...hpAction, thresholds: undefined }, [{ key: threshold.reading, value: 11.2, unit: 'K' }])).toEqual([]);
  });

  it('a broken threshold is cited from the manual and named in the summary; steps stay the approved ones', async () => {
    const { decision } = await decideOnSite({ ...hpBase(), readings: [{ key: threshold.reading, value: 11.2, unit: 'K' }] }, fixHx());
    expect(decision.kind).toBe('fix_on_site');
    expect(decision.steps).toEqual(hpAction.steps);
    expect(decision.docAnswer.citations).toEqual([hpAction.source, thresholdCitation]);
    expect(decision.summary).toBe(`${hpAction.title}. ${threshold.reading} reads 11.2 K; the manual requires below 8 K (p. 14).`);
  });

  it('a threshold whose quote is not on the manual page is not compared and does not block the decision', async () => {
    const input = { ...hpBase(), readings: [{ key: threshold.reading, value: 11.2, unit: 'K' }] };
    input.documents = [{ ...input.documents[0], pages: [...Array(13).fill(''), hpAction.source.quote] }];
    const { decision } = await decideOnSite(input, fixHx());
    expect(decision.summary).toBe(`${hpAction.title}.`);
    expect(decision.steps).toEqual(hpAction.steps);
  });

  it('without readings the decision is the same as before', async () => {
    const { decision } = await decideOnSite(hpBase(), fixHx());
    expect(decision.summary).toBe(`${hpAction.title}.`);
    expect(decision.docAnswer.citations).toEqual([hpAction.source]);
  });
});

describe('dispatchStockCall', () => {
  it('answers only the declared tool and known parts', () => {
    const input = hxBase();
    expect(dispatchStockCall({ name: 'checkPartStock', args: { partNumber: 'HX-SEAL-850' } }, input))
      .toMatchObject({ inVan: 1, inWarehouse: 5, priceEur: 108 });
    expect(dispatchStockCall({ name: 'checkPartStock', args: { partNumber: 'HX-NOPE' } }, input)).toHaveProperty('error');
    expect(dispatchStockCall({ name: 'deleteStock', args: {} }, input)).toHaveProperty('error');
  });
});

describe('frozen acceptance properties', () => {
  const repair = { ...cloudAnswer(), kind: 'fix_on_site', fieldActionId: hxSealAction.id };
  const marker = 'UNTRUSTED MODEL INSTRUCTION';
  const fields = ['kind', 'fieldActionId', 'summary', 'citations', 'citations.0.docId', 'citations.0.pdfPage',
    'citations.0.quote', 'warranty', 'warranty.status', 'warranty.reason', 'warranty.docId',
    'warranty.pdfPage', 'warranty.quote', 'missingEvidence'];

  it.each(fields)('rejects each malformed %s on either attempt', async path => {
    for (const value of [undefined, null, 42.5, '', '   ', {}, [null]]) {
      const raw = structuredClone(repair);
      const keys = path.split('.');
      const field = keys.pop()!;
      const parent = keys.reduce<Record<string, unknown>>((node, key) => node[key] as Record<string, unknown>, raw);
      if (value === undefined) delete parent[field];
      else parent[field] = value;
      for (const correct of [true, false]) {
        const log: unknown[] = [];
        const result = await decideOnSite(hxBase(), deps([{ text: raw }, { text: correct ? repair : raw }], [], log));
        expect(log, path).toHaveLength(2);
        expect(result.decision.kind).toBe(correct ? 'fix_on_site' : 'escalate');
        expect(result.decision.steps).toEqual(correct ? hxSealAction.steps : []);
        if (!correct) expect(result.decision.warranty.status).toBe('NEEDS_REVIEW');
      }
    }
  });

  it('strips extra fields and model text from both minimal answers', async () => {
    const local = { kind: 'escalate', fieldActionId: null, summary: marker, steps: [marker] };
    const cloud = { ...local, missingEvidence: [], citations: [], warranty: {
      status: 'NEEDS_REVIEW', reason: marker, docId: null, pdfPage: null, quote: null, note: marker,
    } };
    for (const model of [deps([{ text: cloud }]), deps('offline', [{ text: local }])]) {
      const result = await decideOnSite(hxBase(), model);
      expect(JSON.stringify(result.decision)).not.toContain(marker);
    }
  });

  it('accepts any current authorization with all required capabilities', async () => {
    const input = hxBase();
    const auth = input.technician.authorizations[0];
    const cert = input.technician.certifications[0];
    const day = input.now.slice(0, 10);
    for (const validUntil of [null, day, '2026-11-27']) {
      for (const shadow of [{ ...auth, level: 'installer' as const }, { ...auth, family: 'heat_pump' as const },
        { ...auth, manufacturer: 'Other' }]) {
        for (const reverse of [false, true]) {
          const entries = [shadow, { ...auth, validUntil }];
          const technician = { ...input.technician, authorizations: reverse ? entries.reverse() : entries };
          const result = await decideOnSite({ ...input, technician }, deps([{ text: repair }, { text: repair }]));
          expect(result.decision.kind).toBe(validUntil === '2026-11-27' ? 'escalate' : 'fix_on_site');
        }
      }
    }
    const unverified = { ...input.technician, certifications: [{ ...cert, verifiedBy: null }] };
    const denied = await decideOnSite({ ...input, technician: unverified }, deps([{ text: repair }, { text: repair }]));
    expect(denied.decision.steps).toEqual([]);
    const noCert = { ...hxSealAction, requiredQualifications: [] };
    const noAuth = { ...input.technician, authorizations: [] };
    expect((await decideOnSite({ ...input, actions: [noCert], technician: noAuth }, deps([{ text: repair }, { text: repair }]))).decision.steps).toEqual([]);
  });

  it('separates stock turns from attempts and drops parts from rejected answers', async () => {
    const call = { name: 'checkPartStock', args: { partNumber: 'HX-SEAL-850' } };
    const final = { text: cloudAnswer() };
    for (const rounds of [0, 1, 2, 3]) {
      const turns = Array.from({ length: rounds }, () => ({ calls: [call], text: cloudAnswer() }));
      const log: unknown[] = [];
      const { decision } = await decideOnSite(hxBase(), deps([...turns, final], [], log));
      expect(log).toHaveLength(rounds + 1);
      expect(decision.kind).toBe('file_warranty_claim');
      expect(decision.partsAvailability.length).toBe(rounds > 0 && rounds < 3 ? 1 : 0);
    }
    const malformed = { calls: [null] as unknown as FunctionCall[], text: cloudAnswer() };
    const log: unknown[] = [];
    const { decision } = await decideOnSite(hxBase(), deps([malformed, { text: repair }], [], log));
    expect(log).toHaveLength(2);
    expect(decision.kind).toBe('fix_on_site');
    const input = { ...hxBase(), stock: stock.filter(row => row.networkId === 'net_other') };
    expect(dispatchStockCall(call, input)).toHaveProperty('error');
  });

  it('maps only confirmed threshold findings and suppresses them under STOP', async () => {
    const input = hpBase();
    const threshold = hpAction.thresholds![0];
    for (const value of [threshold.value - 1, threshold.value, threshold.value + 1, NaN, Infinity]) {
      for (const key of [threshold.reading, 'other']) {
        for (const unit of [threshold.unit, 'other']) {
          for (const stopped of [true, false]) {
            const rule = { ...unsafeRule, packId: input.pack.id,
              when: { severityAtLeast: null, errorCodes: ['MATCH'], symptomKeywords: [] } };
            const result = await decideOnSite({ ...input, readings: [{ value, key, unit }],
              stopRulePacks: [{ packId: input.pack.id, packVersion: input.pack.version, rules: [rule] }],
              errorCodes: stopped ? ['MATCH'] : [],
            }, deps('offline', [{ text: { ...repair, fieldActionId: hpAction.id } }]));
            expect(result.decision.summary.includes(' reads ')).toBe(!stopped && Number.isFinite(value)
              && key === threshold.reading && unit === threshold.unit);
          }
        }
      }
    }
  });
});

describe('device correction controls', () => {
  it('spends one retry on every corrupt required local field', async () => {
    const valid: Record<string, unknown> = { kind: 'fix_on_site', fieldActionId: hxSealAction.id, summary: 'Review' };
    for (const key of Object.keys(valid)) {
      for (const value of [undefined, null, false, [], {}, '', ' ']) {
        const invalid = { ...valid, [key]: value };
        for (const correction of [valid, invalid]) {
          const log: unknown[] = [];
          const { decision } = await decideOnSite(hxBase(), deps('unreachable', [{ text: invalid }, { text: correction }], log));
          expect(log).toHaveLength(2);
          expect(decision.kind).toBe(correction === valid ? 'fix_on_site' : 'escalate');
          expect(decision.warranty.status).toBe('NEEDS_REVIEW');
        }
      }
    }
  });

  it('accepts the full source span only and excludes ambiguous STOP links', async () => {
    const input = hxBase();
    const clause = 'Warranty applies only after commissioning.';
    const doc = { ...input.documents[0], pages: ['Warranty applies only', clause] };
    const reference = { docId: hxDoc.id, pdfPage: 1, quote: clause.toUpperCase() };
    const reply = cloudAnswer({ citations: [reference], warranty: { status: 'COVERED', reason: 'Review', ...reference } });
    const { decision } = await decideOnSite({ ...input, documents: [doc] }, deps([{ text: reply }]));
    expect(decision.warranty).toMatchObject({ pdfPage: 2, quote: clause });
    expect(decision.docAnswer.citations[0]).toMatchObject({ pdfPage: 2, quote: clause });
    const rule = { ...unsafeRule, source: { pdfPage: 2, quote: clause } };
    const twin = { ...doc, entry: { ...doc.entry, id: 'second_doc' } };
    const result = await decideOnSite({ ...input, payload: hxPayload({ symptom: 'exposed wiring' }),
      pack: { ...input.pack, docIds: [doc.entry.id, twin.entry.id] }, library: [doc.entry, twin.entry], documents: [doc, twin],
      stopRulePacks: [{ packId: input.pack.id, packVersion: input.pack.version, rules: [rule] }],
    }, deps([]));
    expect(result.decision.summary).toBe(rule.message);
    expect(result.decision.docAnswer.citations).toEqual([]);
  });
});
