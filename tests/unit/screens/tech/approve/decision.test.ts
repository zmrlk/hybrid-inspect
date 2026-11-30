import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import { buildExampleSeed } from '../../../../../src/data/memory/seed/records';
import { readStoredView, requestDecision } from '../../../../../src/screens/tech/approve/decision';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (!url.startsWith('/demo/')) throw new Error('External request');
    return new Response(readFileSync('public' + url));
  }));
});
afterEach(() => vi.unstubAllGlobals());

const CASE_ID = 'case_hp_0001';

function setup() {
  const seed = buildExampleSeed();
  // The shared case arrives here as it leaves the What leaves screen: approved, without a decision.
  seed.cases = seed.cases!.map(c => (c.id === CASE_ID ? { ...c, decision: null } : c));
  return createMemoryRepository('approve-decision-test', seed);
}

describe('decision after approval', () => {
  let repo: ReturnType<typeof setup>;
  beforeEach(() => {
    repo = setup();
  });
  afterEach(() => { repo.close(); vi.unstubAllGlobals(); });

  it('stores a labelled fixture decision that passed the catalogue checks', async () => {
    const record = (await repo.get('cases', CASE_ID))!;
    const decision = await requestDecision(repo, record, null, true);
    expect(decision).toMatchObject({ kind: 'fix_on_site', fieldActionId: 'fa_aw9_clean_hx', origin: 'demo_fixture', ms: 0, bytesSent: 0 });
    expect(decision.docAnswer.origin).toBe('demo_fixture');
    expect(decision.docAnswer.citations[0]?.docId).toBe('doc_aw9_manual');
    expect((await repo.get('cases', CASE_ID))?.decision).toEqual(decision);
    expect(fetch).toHaveBeenCalled();
  });

  it('stops a WV-7 on E51 alone on approval and when reopening an older repair', async () => {
    const record = (await repo.get('cases', CASE_ID))!;
    const technician = (await repo.get('technicians', record.technicianId))!;
    technician.authorizations.push({ ...technician.authorizations[0], family: 'washing_machine', manufacturer: 'Velqorvex' });
    await repo.put('technicians', technician);
    const device = (await repo.get('devices', record.deviceId))!;
    Object.assign(device, { family: 'washing_machine', model: 'WV-7', packId: 'pack_velq_wv', serialNumber: 'WV7-23-01862' });
    await repo.put('devices', device);
    Object.assign(record.payload.card, { equipment: device.model, symptom: 'E51', serialNumber: device.serialNumber, workDone: null, nextStep: null });
    Object.assign(record.payload.device, { model: device.model, serialNumber: device.serialNumber });
    await repo.put('cases', record);
    const decision = await requestDecision(repo, record, null, true);
    expect(decision).toMatchObject({ kind: 'stop', fieldActionId: null, steps: [] });
    const legacy = { ...decision, kind: 'fix_on_site' as const, stopRuleIds: [], steps: ['Old repair'] };
    const view = await readStoredView(repo, record, legacy);
    expect(view.decision).toMatchObject({ kind: 'stop', steps: [], stopRuleIds: decision.stopRuleIds });
    await view.citations;
  });

  it('returns the stored decision for the same version without asking again', async () => {
    const record = (await repo.get('cases', CASE_ID))!;
    const first = await requestDecision(repo, record, null, true);
    expect(await requestDecision(repo, record, null, true)).toEqual(first);
  });

  const rule = 'stop_aw9_high_pressure_returns';
  const kinds = ['fix_on_site', 'collect_evidence', 'file_warranty_claim', 'escalate', 'stop'] as const;
  const storedCases = kinds.flatMap(kind => [[], [rule], ['foreign'], ['foreign', rule]].map(ids => ({ kind, ids })));
  it.each(storedCases)('reopens $kind with rule IDs $ids', async ({ kind, ids }) => {
    const record = (await repo.get('cases', CASE_ID))!;
    const first = await requestDecision(repo, record, null, true);
    const decision = { ...first, kind, stopRuleIds: ids };
    await repo.put('cases', { ...record, decision });
    const saved = (await repo.get('cases', CASE_ID))!;
    const view = await readStoredView(repo, saved, saved.decision!);
    if (ids.includes(rule)) {
      expect(view.decision).toMatchObject({ kind: 'escalate', stopRuleIds: [rule], steps: [], fieldActionId: null });
      expect(view.decision.summary).toContain('Do not reset again.');
      await view.citations;
    } else if (kind !== 'fix_on_site') {
      expect(view.decision).toMatchObject({ kind: 'escalate', stopRuleIds: [], steps: [] });
    } else {
      expect(view.decision).toEqual({ ...decision, stopRuleIds: [] });
    }
  });

  it('removes legacy STOP citations when reopening a stored case', async () => {
    const record = (await repo.get('cases', CASE_ID))!;
    const first = await requestDecision(repo, record, null, true);
    const legacy = { ...first, kind: 'stop' as const, stopRuleIds: ['missing_rule'], warranty: { ...first.warranty, quote: 'Old clause', pdfPage: 1 } };
    await repo.put('cases', { ...record, decision: legacy });
    const reopened = await requestDecision(repo, record, null, true);
    expect(first.docAnswer.citations).not.toHaveLength(0);
    expect(reopened.docAnswer.citations).toEqual([]);
    expect(reopened.warranty).toMatchObject({ quote: null, pdfPage: null });
  });

  it('does not attach a decision to a different shared version', async () => {
    const record = (await repo.get('cases', CASE_ID))!;
    const stale = { ...record, payload: { ...record.payload, version: 'older-version' } };
    await expect(requestDecision(repo, stale, null, true)).rejects.toThrow(/different version/);
    expect((await repo.get('cases', CASE_ID))?.decision).toBeNull();
  });
});

describe('stored decision properties', () => {
  it('rebuilds display fields across corrupt records and rule ID shapes', async () => {
    const repo = setup();
    try {
      const record = (await repo.get('cases', CASE_ID))!;
      const original = await requestDecision(repo, record, null, true);
      const marker = 'UNTRUSTED STORED ACTION';
      const rule = 'stop_aw9_high_pressure_returns';
      const prefix = original.docAnswer.citations[0].quote.slice(0, 12);
      const variants = [
        { summary: marker }, { steps: [marker] }, { safetyFirst: [marker] },
        { docAnswer: null }, { warranty: null }, { kind: 'stop' },
        { warranty: { ...original.warranty, status: 'COVERED', quote: marker, pdfPage: 1 } },
        { kind: 'collect_evidence', fieldActionId: original.fieldActionId,
          docAnswer: { ...original.docAnswer, citations: [{ ...original.docAnswer.citations[0], quote: prefix }] },
          warranty: { ...original.warranty, quote: prefix, pdfPage: 1 } },
      ];
      for (const ids of [undefined, null, {}, [], ['old'], [rule], [42, rule, 'foreign', rule]]) {
        const malformed = ids !== undefined && (!Array.isArray(ids) || ids.some(id => typeof id !== 'string'));
        for (const change of variants) {
          const stored = { ...original, ...change, stopRuleIds: ids } as typeof original;
          const newHit = { ...record, payload: { ...record.payload, card: { ...record.payload.card, symptom: 'Safety switch bridged.' } } };
          const stopped = await readStoredView(repo, newHit, stored);
          const expectedIds = ['stop_aw9_safety_bypass'];
          if (!malformed && Array.isArray(ids) && ids.includes(rule)) expectedIds.push(rule);
          expect(stopped.decision).toMatchObject({ kind: 'stop', fieldActionId: null, steps: [],
            stopRuleIds: expectedIds, docAnswer: { citations: [] }, warranty: { quote: null, pdfPage: null } });
          expect(stopped.decision.summary).not.toContain('Manual not attached');
          expect(await stopped.citations).not.toContainEqual(original.docAnswer.citations[0]);
          const view = await readStoredView(repo, record, stored);
          expect(JSON.stringify(view.decision)).not.toContain(marker);
          if (!malformed && Array.isArray(ids) && ids.includes(rule)) {
            expect(view.decision).toMatchObject({ stopRuleIds: [rule], fieldActionId: null, steps: [],
              docAnswer: { citations: [] }, warranty: { pdfPage: null, quote: null } });
            expect(view.decision.summary).toContain('Do not reset again.');
            expect(await view.citations).not.toContainEqual(original.docAnswer.citations[0]);
          } else if (malformed) {
            expect(view.decision).toMatchObject({ kind: 'escalate', fieldActionId: null, stopRuleIds: [], steps: [],
              docAnswer: { citations: [] }, warranty: { status: 'NEEDS_REVIEW' } });
          } else {
            expect(view.decision.stopRuleIds).toEqual([]);
            expect(view.decision.steps).toEqual(view.decision.kind === 'fix_on_site' ? original.steps : []);
          }
        }
      }
    } finally {
      repo.close();
    }
  });
});
