import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkDecision, DomainValidationError, type ServiceDecision, type StopRule } from '../../../src/domain';
import {
  NO_STOP_RULES, STOP_RULE_PACKS, UnknownPackVersionError, evaluateStopRules, loadStopRulePacks, type StopInput, type StopRulePack,
} from '../../../src/rules/stop';

const halvorn = (over: Partial<StopInput> = {}): StopInput => ({
  packId: 'pack_halvorn_hx', packVersion: '1', symptom: null, errorCodes: [], severity: null, ...over,
});

const repair = { kind: 'fix_on_site' as const, fieldActionId: 'fa_hx_replace_impeller', steps: ['Open the casing', 'Replace the impeller'] };

const rule = (over: Partial<StopRule> & Pick<StopRule, 'id' | 'decision'>): StopRule => ({
  packId: 'pack_test', title: 'Test rule', message: `Message of ${over.id}`,
  when: { symptomKeywords: [], errorCodes: [], severityAtLeast: null },
  source: { pdfPage: 1, quote: 'Test quote.' }, ...over,
});
const testPack = (rules: StopRule[]): StopRulePack[] => [{ packId: 'pack_test', packVersion: '1', rules }];
const testInput = (over: Partial<StopInput> = {}): StopInput => ({
  packId: 'pack_test', packVersion: '1', symptom: null, errorCodes: [], severity: null, ...over,
});

describe('evaluateStopRules', () => {
  it('scorched impeller triggers the Halvorn rule and leaves no repair steps', () => {
    const v = evaluateStopRules(halvorn({ symptom: 'Scorched impeller vane, burning smell', severity: 'HIGH' }));
    expect(v.stopRuleIds).toEqual(['stop_dry_run']);
    expect(v.steps).toEqual([]);
    expect(v.kind).toBe('file_warranty_claim');
    expect(v.nextStep).toMatch(/Do not run or repair the pump/);
    expect(v.hits[0].source).toEqual({ pdfPage: 3, quote: 'Scorch marks on a vane indicate dry running.' });
  });

  it('a matched rule wins over the model proposal', () => {
    const v = evaluateStopRules(halvorn({ symptom: 'pump ran dry-running for an hour', severity: 'CRITICAL' }), repair);
    expect(v).toMatchObject({ kind: 'file_warranty_claim', fieldActionId: null, steps: [], stopRuleIds: ['stop_dry_run'] });
  });

  it('a stop verdict passes the domain decision check', () => {
    const smoke = rule({ id: 'stop_smoke', decision: 'stop', when: { symptomKeywords: ['smoke'], errorCodes: [], severityAtLeast: null } });
    const v = evaluateStopRules(testInput({ symptom: 'smoke from the board' }), repair, testPack([smoke]));
    const base = (JSON.parse(readFileSync('contracts/examples/decisions-other-kinds.json', 'utf8')) as { ServiceDecision: ServiceDecision[] }).ServiceDecision[0];
    const decision: ServiceDecision = { ...base, kind: v.kind!, fieldActionId: v.fieldActionId, stopRuleIds: v.stopRuleIds, steps: v.steps };
    expect(decision.kind).toBe('stop');
    expect(() => checkDecision(decision, [], [smoke])).not.toThrow();
  });

  it('keeps the proposal when nothing matches', () => {
    const v = evaluateStopRules(halvorn({ symptom: 'Noisy bearing', severity: 'HIGH' }), repair);
    expect(v).toMatchObject({ stopRuleIds: [], kind: 'fix_on_site', fieldActionId: repair.fieldActionId, steps: repair.steps, nextStep: null });
  });

  it('does not apply rules of another pack', () => {
    const v = evaluateStopRules({ ...halvorn({ symptom: 'scorch marks on the fan', severity: 'CRITICAL' }), packId: 'pack_aurel_aw' }, repair);
    expect(v.stopRuleIds).toEqual([]);
    expect(v.kind).toBe('fix_on_site');
  });

  it('empty or missing symptom matches nothing', () => {
    expect(evaluateStopRules(halvorn({ symptom: '', severity: 'CRITICAL' })).hits).toEqual([]);
    expect(evaluateStopRules(halvorn({ symptom: '   ', severity: 'CRITICAL' })).hits).toEqual([]);
    expect(evaluateStopRules(halvorn({ severity: 'CRITICAL' })).kind).toBeNull();
  });

  it('respects the severity threshold, but unknown severity does not suppress a match', () => {
    expect(evaluateStopRules(halvorn({ symptom: 'scorch on vane', severity: 'MEDIUM' })).hits).toEqual([]);
    expect(evaluateStopRules(halvorn({ symptom: 'scorch on vane', severity: null })).stopRuleIds).toEqual(['stop_dry_run']);
  });

  it.each(['scorched', 'scorching', 'dry running', 'burning smells'])('matches SR-04 at the start of %s', symptom => {
    expect(evaluateStopRules(halvorn({ symptom, severity: 'HIGH' })).stopRuleIds).toEqual(['stop_dry_run']);
  });

  it.each(['⚠️scorched impeller', 'dry⚠️running', 'dry running⚠️', 'noise️scorched impeller',
    'dry\u{E0100}running', '💧scorched impeller'])('retains STOP at a symbol boundary in %s', symptom => {
    const verdict = evaluateStopRules(halvorn({ symptom, severity: 'HIGH' }), repair);
    expect(verdict).toMatchObject({ stopRuleIds: ['stop_dry_run'], fieldActionId: null, steps: [] });
  });

  it('keeps a combining mark attached to its letter', () => {
    expect(evaluateStopRules(halvorn({ symptom: 'q\u0301scorched impeller', severity: 'HIGH' }), repair).hits).toEqual([]);
  });

  it('ignores a keyword in the middle of unscorched', () => {
    expect(evaluateStopRules(halvorn({ symptom: 'unscorched', severity: 'HIGH' })).hits).toEqual([]);
  });

  it('matches whole word prefixes only', () => {
    expect(evaluateStopRules(halvorn({ symptom: 'unscorchable coating', severity: 'HIGH' })).hits).toEqual([]);
  });

  it('matches error codes case-insensitively', () => {
    const packs = testPack([rule({ id: 'stop_e7', decision: 'escalate', when: { symptomKeywords: [], errorCodes: ['E7'], severityAtLeast: null } })]);
    expect(evaluateStopRules(testInput({ errorCodes: [' e7 '] }), null, packs).stopRuleIds).toEqual(['stop_e7']);
    expect(evaluateStopRules(testInput({ errorCodes: ['E70'] }), null, packs).hits).toEqual([]);
  });

  it('severity-only rule needs a known severity', () => {
    const packs = testPack([rule({ id: 'stop_crit', decision: 'escalate', when: { symptomKeywords: [], errorCodes: [], severityAtLeast: 'CRITICAL' } })]);
    expect(evaluateStopRules(testInput({ severity: 'CRITICAL' }), null, packs).stopRuleIds).toEqual(['stop_crit']);
    expect(evaluateStopRules(testInput({ severity: null }), null, packs).hits).toEqual([]);
  });

  it('the most restrictive matched rule sets the decision and next step', () => {
    const when = { symptomKeywords: ['leak'], errorCodes: [], severityAtLeast: null };
    const packs = testPack([
      rule({ id: 'stop_claim', decision: 'file_warranty_claim', when }),
      rule({ id: 'stop_hard', decision: 'stop', when }),
      rule({ id: 'stop_esc', decision: 'escalate', when }),
    ]);
    const v = evaluateStopRules(testInput({ symptom: 'gas leak' }), repair, packs);
    expect(v.stopRuleIds).toEqual(['stop_claim', 'stop_hard', 'stop_esc']);
    expect(v).toMatchObject({ kind: 'stop', nextStep: 'Message of stop_hard', steps: [] });
  });

  it('throws for an unknown version of a known pack', () => {
    expect(() => evaluateStopRules(halvorn({ packVersion: '2', symptom: 'scorch' }))).toThrow(UnknownPackVersionError);
  });

  it('a sandbox seeded before the brand rename keeps its pack id and its refrigerant stop', () => {
    const v = evaluateStopRules({ packId: 'pack_aurel_aw', packVersion: '1', symptom: 'Oil stain under the connections', errorCodes: [], severity: null }, repair);
    expect(v.stopRuleIds).toContain('stop_aw9_refrigerant_leak');
    expect(v).toMatchObject({ kind: 'escalate', fieldActionId: null, steps: [], unchecked: false });
  });

  it('fails closed for a pack with no entry: escalate, no steps, no rule ids', () => {
    const v = evaluateStopRules(testInput({ packId: 'pack_unknown', symptom: 'oil stain' }), repair);
    expect(v).toEqual({
      hits: [], stopRuleIds: [], kind: 'escalate', fieldActionId: null, steps: [], nextStep: NO_STOP_RULES, unchecked: true,
    });
  });

  it('a pack declared with an empty rule list keeps the proposal', () => {
    const v = evaluateStopRules({ packId: 'pack_brevaro_duo', packVersion: '1', symptom: 'oil stain', errorCodes: [], severity: null }, repair);
    expect(v).toMatchObject({ kind: 'fix_on_site', fieldActionId: repair.fieldActionId, steps: repair.steps, unchecked: false });
  });
});

describe('stop-rules.json', () => {
  it('loads and validates every rule against its pack', () => {
    expect(STOP_RULE_PACKS.map((p) => p.packId)).toContain('pack_halvorn_hx');
  });

  it('rejects a rule filed under another pack', () => {
    const bad = { packs: [{ packId: 'pack_a', packVersion: '1', rules: [rule({ id: 'stop_x', decision: 'stop', packId: 'pack_b' })] }] };
    expect(() => loadStopRulePacks(bad)).toThrow(DomainValidationError);
  });
});
