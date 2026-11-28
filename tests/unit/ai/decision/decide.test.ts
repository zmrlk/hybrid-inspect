import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { FunctionCall, GenerativeModel } from 'firebase/ai';
import case1 from '../../../../contracts/examples/case-1-heat-pump-fix-on-site.json';
import case3 from '../../../../contracts/examples/case-3-industrial-pump-stop.json';
import {
  DecisionRejectedError, NO_CITATION, OFFLINE_NOTICE, checkThresholds, decideOnSite, dispatchStockCall,
  type DecisionDeps, type DecisionInput,
} from '../../../../src/ai/decision/decide';
import type {
  ApprovedPayloadRecord, DevicePack, DocLibraryEntry, FieldAction, PartStock, SharedCase, StopRule, Technician,
} from '../../../../src/domain';
import { splitPages } from '../../../../src/lib/cloud/warranty';
import { NO_STOP_RULES, type StopRulePack } from '../../../../src/rules/stop';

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
  documents: [{ entry: case1.DocLibraryEntry[0] as DocLibraryEntry, pdf: null, pages: null }],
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

interface Turn { text?: unknown; calls?: FunctionCall[]; source?: 'in_cloud' | 'on_device' }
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
          text: () => (typeof t.text === 'string' ? t.text : JSON.stringify(t.text)),
          functionCalls: () => (calls.length ? calls : undefined),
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
  localModel: () => fakeModel(local.map((t) => ({ source: 'on_device', ...t }))),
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
    const { decision, offline, notice } = await decideOnSite(hxBase(), deps('unreachable', local(over)));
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
    expect(decision).toMatchObject({ kind: 'stop', steps: [], origin: 'on_device' });
    expect(decision.docAnswer.answer).toBe(decision.summary);
    expect(decision.docAnswer.citations).toEqual([]);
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
  it('a quote that is in no page of the PDF blocks the decision', async () => {
    await expect(decideOnSite(hxBase(), deps([{ text: cloudAnswer({
      citations: [{ docId: hxDoc.id, pdfPage: 1, quote: 'Seals are covered for life.' }],
    }) }]))).rejects.toThrow(DecisionRejectedError);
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
    expect(decision.docAnswer.citations).toEqual([hpAction.source]);
    expect(decision.warranty).toMatchObject({ status: 'NEEDS_REVIEW', quote: null });
  });

  it('a citation of a document outside the pack blocks the decision', async () => {
    await expect(decideOnSite(hxBase(), deps([{ text: cloudAnswer({
      citations: [{ docId: 'doc_aw9_manual', pdfPage: 14, quote: hpAction.source.quote }],
    }) }]))).rejects.toThrow(/not a verified document of this pack/);
  });

  it('a device that is not in the pack blocks the decision before any model call', async () => {
    const input = hxBase();
    await expect(decideOnSite({ ...input, payload: { ...input.payload, device: { model: 'AW-9', serialNumber: 'AW9-25-1182' } } }, deps([])))
      .rejects.toThrow(/not in pack pack_halvorn_hx/);
  });

  it('an action of a foreign pack blocks the steps', async () => {
    const input = { ...hxBase(), actions: [hxSealAction, hpAction] };
    await expect(decideOnSite(input, deps([{ text: cloudAnswer({ kind: 'fix_on_site', fieldActionId: hpAction.id }) }])))
      .rejects.toThrow(/belongs to pack pack_aurel_aw/);
  });

  it('a withdrawn action blocks the steps, online and offline', async () => {
    const withdrawn = { ...hxSealAction, status: 'withdrawn' as const, withdrawnReason: 'Bulletin 09' };
    const input = { ...hxBase(), actions: [withdrawn] };
    await expect(decideOnSite(input, deps([{ text: cloudAnswer({ kind: 'fix_on_site', fieldActionId: withdrawn.id }) }])))
      .rejects.toThrow(/is withdrawn/);
    await expect(decideOnSite(input, deps('offline', [{ text: { kind: 'fix_on_site', fieldActionId: withdrawn.id, summary: 'Replace.' } }])))
      .rejects.toThrow(/is withdrawn/);
  });

  it('an invented action id and an invented kind are refused', async () => {
    await expect(decideOnSite(hxBase(), deps([{ text: cloudAnswer({ kind: 'fix_on_site', fieldActionId: 'fa_made_up' }) }])))
      .rejects.toThrow(/unknown field action/);
    await expect(decideOnSite(hxBase(), deps([{ text: cloudAnswer({ kind: 'replace_pump' }) }])))
      .rejects.toThrow(/unknown decision kind/);
    await expect(decideOnSite(hxBase(), deps([{ text: 'not json' }]))).rejects.toThrow(/not a JSON object/);
  });

  it('fix_on_site for a technician without the qualification becomes escalate without steps', async () => {
    const input = { ...hxBase(), technician: { ...(case3.Technician[0] as Technician), certifications: [] } };
    const { decision } = await decideOnSite(input, deps([{ text: cloudAnswer({ kind: 'fix_on_site', fieldActionId: hxSealAction.id }) }]));
    expect(decision).toMatchObject({ kind: 'escalate', qualified: false, steps: [], safetyFirst: [] });
    expect(decision.summary).toContain('qualification electrical');
  });
});

describe('decideOnSite warranty clause', () => {
  const position = (status: string, clause: Record<string, unknown> = { docId: null, pdfPage: null, quote: null }) => cloudAnswer({
    kind: 'collect_evidence', summary: 'Retake the nameplate photo.', citations: [], missingEvidence: ['nameplate_photo'],
    warranty: { status, reason: 'Coverage cannot be determined because the serial number is not visible.', ...clause },
  });
  const serialClause = { docId: hxDoc.id, pdfPage: 2, quote: 'A legible serial number is required for any claim.' };

  it('a warranty position with a clause found on the page passes on the first call', async () => {
    const log: unknown[] = [];
    const { decision } = await decideOnSite(hxBase(), deps([{ text: position('INSUFFICIENT_EVIDENCE', serialClause) }], [], log));
    expect(log).toHaveLength(1);
    expect(decision.warranty).toMatchObject({ status: 'INSUFFICIENT_EVIDENCE', pdfPage: 2, quote: serialClause.quote });
  });

  it('a warranty position without a clause is asked once more, and the retried clause is checked', async () => {
    const log: unknown[] = [];
    const { decision } = await decideOnSite(hxBase(), deps([
      { text: position('INSUFFICIENT_EVIDENCE') },
      { text: position('INSUFFICIENT_EVIDENCE', { ...serialClause, pdfPage: 3 }) },
    ], [], log));
    expect(log).toHaveLength(2);
    expect(JSON.stringify(log[1])).toContain('without a clause from the warranty terms');
    expect(decision.warranty).toMatchObject({ status: 'INSUFFICIENT_EVIDENCE', pdfPage: 2, quote: serialClause.quote });
    expect(decision.bytesSent).toBeGreaterThan(bytesOf(log[0]));
  });

  it.each(['INSUFFICIENT_EVIDENCE', 'COVERED', 'NOT_COVERED'])('%s without a clause after the retry becomes NEEDS_REVIEW with no citation', async (status) => {
    const log: unknown[] = [];
    const { decision } = await decideOnSite(hxBase(), deps([{ text: position(status) }, { text: position(status) }], [], log));
    expect(log).toHaveLength(2);
    expect(decision.kind).toBe('collect_evidence');
    expect(decision.warranty).toMatchObject({ status: 'NEEDS_REVIEW', pdfPage: null, quote: null, parts: [] });
    expect(decision.warranty.reason.startsWith(`${NO_CITATION}:`)).toBe(true);
    expect(decision.warranty.reason).toContain(status);
  });

  const expectNoCitation = (decision: { warranty: { status: string; reason: string; quote: string | null } }, status: string) => {
    expect(decision.warranty).toMatchObject({ status: 'NEEDS_REVIEW', quote: null });
    expect(decision.warranty.reason.startsWith(`${NO_CITATION}: the model gave ${status}`)).toBe(true);
  };

  it.each([
    ['empty', { ...serialClause, quote: '' }],
    ['blank', { ...serialClause, quote: '   ' }],
    ['on no page', { ...serialClause, quote: 'Any serial number is accepted for a claim.' }],
    ['a single character', { ...serialClause, quote: 'A' }],
    ['a short fragment', { ...serialClause, quote: 'serial number' }],
    ['in a document outside the pack', { ...serialClause, docId: 'doc_aw9_manual' }],
  ])('a clause %s is asked once more and then left with no citation, never thrown', async (_, clause) => {
    const log: unknown[] = [];
    const { decision } = await decideOnSite(hxBase(), deps([
      { text: position('INSUFFICIENT_EVIDENCE', clause) }, { text: position('INSUFFICIENT_EVIDENCE', clause) },
    ], [], log));
    expect(log).toHaveLength(2);
    expectNoCitation(decision, 'INSUFFICIENT_EVIDENCE');
  });

  it('warranty terms kept as a section of a manual count when the quote is in its page text', async () => {
    const manual = { ...hxDoc, kind: 'manual' } as DocLibraryEntry;
    const input = { ...hxBase(), library: [manual], documents: [{ ...hxBase().documents[0], entry: manual }] };
    const log: unknown[] = [];
    const { decision } = await decideOnSite(input, deps([{ text: position('INSUFFICIENT_EVIDENCE', serialClause) }], [], log));
    expect(log).toHaveLength(1);
    expect(decision.warranty).toMatchObject({ status: 'INSUFFICIENT_EVIDENCE', pdfPage: 2, quote: serialClause.quote });
  });

  it('without page text even a quote the network verified is not a warranty clause', async () => {
    const verifiedQuote = { docId: 'doc_aw9_manual', pdfPage: hpAction.source.pdfPage, quote: hpAction.source.quote };
    const { decision } = await decideOnSite(hpBase(), deps([{ text: position('COVERED', verifiedQuote) }, { text: position('COVERED', verifiedQuote) }]));
    expectNoCitation(decision, 'COVERED');
  });

  it('a retry that drops the position to NEEDS_REVIEW keeps the first status with its own reason', async () => {
    const second = { ...position('NEEDS_REVIEW'), warranty: { status: 'NEEDS_REVIEW', reason: 'Second answer: needs a person.', docId: null, pdfPage: null, quote: null } };
    const { decision } = await decideOnSite(hxBase(), deps([{ text: position('INSUFFICIENT_EVIDENCE') }, { text: second }]));
    expectNoCitation(decision, 'INSUFFICIENT_EVIDENCE');
    expect(decision.warranty.reason).toContain('serial number is not visible');
    expect(decision.warranty.reason).not.toContain('Second answer');
  });

  it('a quote copied from a page that never names warranty or coverage is not a clause', async () => {
    const table = 'Pump curve table for HX-850 at 50 Hz nominal speed.';
    const input = { ...hxBase(), documents: [{ ...hxBase().documents[0], pages: [...pages, table] }] };
    const clause = { docId: hxDoc.id, pdfPage: pages.length + 1, quote: table };
    const { decision } = await decideOnSite(input, deps([{ text: position('COVERED', clause) }, { text: position('COVERED', clause) }]));
    expectNoCitation(decision, 'COVERED');
  });

  it('a claim on a position without a clause becomes escalate, and no text says it is covered', async () => {
    const claim = cloudAnswer({ warranty: { status: 'COVERED', reason: 'Seal leak within 24 months.', docId: null, pdfPage: null, quote: null } });
    const { decision } = await decideOnSite(hxBase(), deps([{ text: claim }, { text: claim }]));
    expect(decision.kind).toBe('escalate');
    expectNoCitation(decision, 'COVERED');
    expect(decision.warranty.parts).toEqual([]);
    expect(decision.summary.startsWith(`${NO_CITATION}:`)).toBe(true);
    expect(decision.docAnswer.answer).toBe(decision.summary);
    expect(decision.summary).not.toMatch(/covered|file a claim/i);
  });

  const invented = { docId: hxDoc.id, pdfPage: 1, quote: 'Every seal is covered for the life of the pump.' };
  const withCitations = (answer: Record<string, unknown>, citations: unknown[]) => ({ ...answer, citations });

  it.each([
    ['withdraws the clause but repeats the first one as a citation', position('NEEDS_REVIEW'), [invented]],
    ['gives another invented clause and an invented citation', position('COVERED', { ...invented, quote: 'Seals are always covered.' }),
      [{ ...invented, quote: 'Seals are always covered.' }, { docId: hxDoc.id, pdfPage: 2, quote: 'Claims need no serial number at all.' }]],
    ['takes no warranty position and cites the first invention', { ...position('NEEDS_REVIEW'), warranty: undefined }, [invented]],
  ])('the retry %s: failing quotes are dropped, the decision is left with no citation', async (_, second, citations) => {
    const { decision } = await decideOnSite(hxBase(), deps([
      { text: withCitations(position('COVERED', invented), [invented]) },
      { text: withCitations(second as Record<string, unknown>, citations as unknown[]) },
    ]));
    expectNoCitation(decision, 'COVERED');
    expect(decision.docAnswer.citations).toEqual([]);
  });

  it('a retry with a checked clause still drops the first invention from its citations', async () => {
    const { decision } = await decideOnSite(hxBase(), deps([
      { text: withCitations(position('INSUFFICIENT_EVIDENCE', invented), [invented]) },
      { text: withCitations(position('INSUFFICIENT_EVIDENCE', serialClause), [invented, serialClause]) },
    ]));
    expect(decision.warranty).toMatchObject({ status: 'INSUFFICIENT_EVIDENCE', pdfPage: 2 });
    expect(decision.docAnswer.citations.map((c) => c.quote)).toEqual([serialClause.quote]);
  });

  it('outside the no-citation path an invented citation still blocks the decision', async () => {
    await expect(decideOnSite(hxBase(), deps([
      { text: withCitations(position('INSUFFICIENT_EVIDENCE', serialClause), [invented]) },
    ]))).rejects.toThrow(DecisionRejectedError);
  });

  it.each([
    ['escalate', {}, ''],
    ['collect_evidence', {}, 'Collect: nameplate photo. '],
  ])('with no citation the %s summary is written by code, never the model', async (kind, over, lead) => {
    const answer = { ...position('COVERED'), kind, summary: 'Covered by warranty: file a claim now.', ...over };
    const { decision } = await decideOnSite(hxBase(), deps([{ text: answer }, { text: answer }]));
    expect(decision.summary).toBe(`${lead}${NO_CITATION}: no warranty clause was confirmed in the pack documentation, so no warranty claim is filed. Ask the network to review the warranty.`);
    expect(decision.docAnswer.answer).toBe(decision.summary);
  });

  it('with no citation a repair keeps the catalogue action title and its steps, and says the warranty is not confirmed', async () => {
    const answer = { ...position('COVERED'), kind: 'fix_on_site', fieldActionId: hxSealAction.id, summary: 'Covered: replace the seal under warranty.' };
    const { decision } = await decideOnSite(hxBase(), deps([{ text: answer }, { text: answer }]));
    expect(decision.kind).toBe('fix_on_site');
    expect(decision.steps).toEqual(hxSealAction.steps);
    expect(decision.summary.startsWith(`${hxSealAction.title}. ${NO_CITATION}:`)).toBe(true);
    expect(decision.summary).not.toContain('under warranty');
  });

  it('a claim the model left at NEEDS_REVIEW without a clause is never filed', async () => {
    const answer = { ...cloudAnswer(), summary: 'Covered: file a claim.', warranty: { status: 'NEEDS_REVIEW', reason: 'Unsure.', docId: null, pdfPage: null, quote: null } };
    const log: unknown[] = [];
    const { decision } = await decideOnSite(hxBase(), deps([{ text: answer }], [], log));
    expect(log).toHaveLength(1);
    expect(decision.kind).toBe('escalate');
    expect(decision.summary.startsWith(`${NO_CITATION}:`)).toBe(true);
    expect(decision.docAnswer.answer).toBe(decision.summary);
    expect(decision.warranty).toMatchObject({ status: 'NEEDS_REVIEW', reason: 'Unsure.' });
  });

  it.each([
    ['"warranted"', 'Further inspection is warranted when the seal weeps after the first hour.'],
    ['"remove the cover"', 'Remove the cover and inspect the seal faces for scoring marks.'],
  ])('a page whose only warranty-like word is %s does not hold a clause', async (_, line) => {
    const input = { ...hxBase(), documents: [{ ...hxBase().documents[0], pages: [...pages, line] }] };
    const clause = { docId: hxDoc.id, pdfPage: pages.length + 1, quote: line };
    const { decision } = await decideOnSite(input, deps([{ text: position('INSUFFICIENT_EVIDENCE', clause) }, { text: position('INSUFFICIENT_EVIDENCE', clause) }]));
    expectNoCitation(decision, 'INSUFFICIENT_EVIDENCE');
  });

  it('an invented clause repeated in the citations ends in no citation, not in an exception', async () => {
    const answer = position('COVERED', invented);
    answer.citations = [invented];
    const log: unknown[] = [];
    const { decision } = await decideOnSite(hxBase(), deps([{ text: answer }, { text: answer }], [], log));
    expect(log).toHaveLength(2);
    expectNoCitation(decision, 'COVERED');
    expect(decision.docAnswer.citations.map((c) => c.quote)).not.toContain(invented.quote);
  });

  it('a retry with no warranty assessment at all keeps the cause too', async () => {
    const { decision } = await decideOnSite(hxBase(), deps([{ text: position('NOT_COVERED') }, { text: { ...position('NOT_COVERED'), warranty: undefined } }]));
    expectNoCitation(decision, 'NOT_COVERED');
  });

  it('NEEDS_REVIEW takes no position and needs no clause and no retry', async () => {
    const log: unknown[] = [];
    const { decision } = await decideOnSite(hxBase(), deps([{ text: position('NEEDS_REVIEW') }], [], log));
    expect(log).toHaveLength(1);
    expect(decision.warranty).toMatchObject({ status: 'NEEDS_REVIEW', quote: null });
    expect(decision.warranty.reason.startsWith(NO_CITATION)).toBe(false);
  });

  it('lost connectivity during the retry keeps the first answer with no citation', async () => {
    let calls = 0;
    const flaky: DecisionDeps = { ...deps([]), cloudModel: async () => ({ generateContent: async () => {
      if (calls++ > 0) throw offlineError();
      return fakeModel([{ text: position('INSUFFICIENT_EVIDENCE') }]).generateContent({ contents: [] });
    } }) };
    const { decision, offline } = await decideOnSite(hxBase(), flaky);
    expect(offline).toBe(false);
    expect(decision.warranty.status).toBe('NEEDS_REVIEW');
    expect(decision.warranty.reason.startsWith(NO_CITATION)).toBe(true);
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
    expect(decision.summary).toBe(`Clean the heat exchanger. ${threshold.reading} reads 11.2 K; the manual requires below 8 K (p. 14).`);
  });

  it('a threshold whose quote is not on the manual page is not compared and does not block the decision', async () => {
    const input = { ...hpBase(), readings: [{ key: threshold.reading, value: 11.2, unit: 'K' }] };
    input.documents = [{ ...input.documents[0], pages: ['Unrelated page text.'] }];
    const { decision } = await decideOnSite(input, fixHx());
    expect(decision.summary).toBe('Clean the heat exchanger.');
    expect(decision.steps).toEqual(hpAction.steps);
  });

  it('without readings the decision is the same as before', async () => {
    const { decision } = await decideOnSite(hpBase(), fixHx());
    expect(decision.summary).toBe('Clean the heat exchanger.');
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
