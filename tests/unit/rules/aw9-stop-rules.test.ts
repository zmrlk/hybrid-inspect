import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Severity } from '../../../src/lib/contracts';
import { STOP_RULE_PACKS, evaluateStopRules, type Proposal, type StopInput } from '../../../src/rules/stop';
import { pdfPages } from './helpers/pdf';

const DIR = 'public/demo/heat-pump';
const pages = pdfPages(`${DIR}/aw9-service-manual.pdf`);
const aw9 = STOP_RULE_PACKS.find((p) => p.packId === 'pack_tavmelby_aw' && p.packVersion === '1')!;
const cases = JSON.parse(readFileSync(`${DIR}/cases.json`, 'utf8')) as {
  id: string; expectedCard: { symptom: string; severity: Severity }; expectedDecision: { stopRuleIds: string[] };
}[];

const input = (over: Partial<StopInput>): StopInput => ({
  packId: 'pack_tavmelby_aw', packVersion: '1', symptom: null, errorCodes: [], severity: null, ...over,
});
const cleaning: Proposal = { kind: 'fix_on_site', fieldActionId: 'fa_aw9_clean_hx', steps: ['Remove the side panel'] };

describe('AW-9 stop rules', () => {
  it('cite every rule on the stated page of the AW-9 manual', () => {
    expect(aw9.rules.length).toBeGreaterThan(0);
    for (const r of aw9.rules) expect(pages[r.source.pdfPage - 1], `${r.id} p.${r.source.pdfPage}`).toContain(r.source.quote);
  });

  it('keep the pack stop rules from the demo pack unchanged', () => {
    const pack = JSON.parse(readFileSync(`${DIR}/pack.json`, 'utf8')) as { StopRule: unknown[] };
    for (const r of pack.StopRule) expect(aw9.rules).toContainEqual(r);
  });

  it.each([
    ['stop_aw9_refrigerant_leak', input({ symptom: 'Oil stain under the service valve', severity: 'MEDIUM' }), 'escalate'],
    ['stop_aw9_refrigerant_leak', input({ errorCodes: ['E-LP'] }), 'escalate'],
    ['stop_aw9_compressor', input({ errorCodes: ['e-cm'], severity: 'HIGH' }), 'file_warranty_claim'],
    ['stop_aw9_refrigerant_work', input({ symptom: 'Customer asks to recharge the unit with R32' }), 'stop'],
    ['stop_aw9_safety_bypass', input({ symptom: 'High pressure switch bridged with a jumper wire' }), 'stop'],
    ['stop_aw9_high_pressure_returns', input({ symptom: 'E-HP returns after cleaning, fan turns freely', severity: 'MEDIUM' }), 'escalate'],
  ] as const)('%s wins over the cleaning action the model proposed', (ruleId, given, kind) => {
    const v = evaluateStopRules(given, cleaning);
    expect(v.stopRuleIds).toEqual([ruleId]);
    expect(v).toMatchObject({ kind, fieldActionId: null, steps: [] });
  });

  it('let the cleaning action through for a plain E-HP with dusty fins', () => {
    const v = evaluateStopRules(input({ symptom: 'E-HP after 20 minutes, fins look dusty', errorCodes: ['E-HP'], severity: 'MEDIUM' }), cleaning);
    expect(v).toMatchObject({ stopRuleIds: [], kind: 'fix_on_site', fieldActionId: 'fa_aw9_clean_hx' });
  });

  it('reach the stop rules each demo case expects', () => {
    for (const c of cases) {
      const v = evaluateStopRules(input({ symptom: c.expectedCard.symptom, severity: c.expectedCard.severity }));
      expect(v.stopRuleIds, c.id).toEqual(c.expectedDecision.stopRuleIds);
    }
  });
});
