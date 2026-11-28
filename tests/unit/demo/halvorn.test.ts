import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DeviceSpec, DevicePackSpec, DocLibraryEntrySpec, FieldActionSpec, PartStockSpec, StopRuleSpec, TechnicianSpec,
  arr, checkDecision, parse, type DecisionKind, type FieldAction, type ServiceDecision,
} from '../../../src/domain';
import { checkActionSource, docTarget } from '../../../src/domain/docs/library';
import { matchPack } from '../../../src/domain/packs/match';
import { eligibilityGaps } from '../../../src/domain/permissions';
import { STOP_RULE_PACKS, evaluateStopRules } from '../../../src/rules/stop';
import type { ServiceCard } from '../../../src/lib/contracts';

const dir = 'public/demo/halvorn';
const raw = JSON.parse(readFileSync(`${dir}/pack.json`, 'utf8'));
const pack = {
  docs: parse(arr(DocLibraryEntrySpec), raw.DocLibraryEntry),
  packs: parse(arr(DevicePackSpec), raw.DevicePack),
  actions: parse(arr(FieldActionSpec), raw.FieldAction),
  stopRules: parse(arr(StopRuleSpec), raw.StopRule),
  technicians: parse(arr(TechnicianSpec), raw.Technician),
  devices: parse(arr(DeviceSpec), raw.Device),
  stock: parse(arr(PartStockSpec), raw.PartStock),
};
const halvorn = pack.packs[0];

interface Citation { pdfPage: number | null; quote: string }
interface HalvornCase {
  id: string;
  deviceId: string;
  images: string[];
  van: Record<string, number>;
  expected: {
    card: ServiceCard;
    packId: string;
    packVersion: string;
    stopRuleIds: string[];
    decision: DecisionKind;
    fieldActionId: string | null;
    steps: string[] | null;
    citations: Citation[];
    claim: null | {
      evidence: Record<string, boolean>;
      failedPartKept: { partNumber: string; keptAt: string };
      inspection: string;
      check: { suggestedStatus: string; clause: Citation };
      decision: Citation & { status: string; decidedByRole: string; reason: string };
    };
    shipment: null | { partNumber: string; qty: number; status: string };
    visitOutcome: string;
  };
}
const cases: HalvornCase[] = JSON.parse(readFileSync(`${dir}/cases.json`, 'utf8'));

/** Page texts of the transcript generated next to the PDF, without the per-page footer. */
function pages(file: string): string[] {
  return readFileSync(file, 'utf8').split(/^=== Page \d+ ===\n/m).slice(1)
    .map((p) => p.replace(/Page \d+ of \d+\s*$/, '').replace(/\s+/g, ' ').trim());
}
const text = pages(`${dir}/warranty.txt`);
const onPage = ({ pdfPage, quote }: Citation) => pdfPage !== null && (text[pdfPage - 1]?.includes(quote) ?? false);

const deviceOf = (c: HalvornCase) => pack.devices.find((d) => d.id === c.deviceId)!;
const actionFor = (model: string): FieldAction | undefined => pack.actions.find(
  (a) => a.status === 'approved' && onPage(a.source)
    && a.parts.every((p) => pack.stock.find((s) => s.partNumber === p.partNumber)?.fits.includes(model)),
);

/**
 * The next step the pack data allows: a stop rule wins, then an approved action cited on its page
 * with the part in the van, then a shipment; no cited action means escalation.
 */
function allowedKind(c: HalvornCase, actions = pack.actions): DecisionKind {
  const { card } = c.expected;
  const verdict = evaluateStopRules({
    packId: halvorn.id, packVersion: halvorn.version, symptom: card.symptom, errorCodes: [], severity: card.severity,
  });
  if (verdict.kind) return verdict.kind;
  const model = deviceOf(c).model;
  const action = actions.find((a) => a.id === actionFor(model)?.id && onPage(a.source));
  if (!action) return 'escalate';
  return action.parts.every((p) => (c.van[p.partNumber] ?? 0) >= p.qty) ? 'fix_on_site' : 'file_warranty_claim';
}

describe('Halvorn pack document', () => {
  it('keeps pages 1-4 of the original warranty word for word and adds page 5', () => {
    expect(text).toHaveLength(5);
    expect(text.slice(0, 4)).toEqual(pages('public/demo/warranty-hx.txt'));
    expect(text[4]).toMatch(/^Halvorn Industrial Pumps .* 5\. Approved field actions/);
  });

  it('the PDF has the same five pages and the library entry says so', () => {
    const pdf = readFileSync(`${dir}/warranty.pdf`, 'latin1');
    expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(5);
    expect(pack.docs[0]).toMatchObject({ pages: 5, status: 'verified', source: 'library' });
    expect(pack.docs[0].url).toMatch(/\/demo\/halvorn\/warranty\.pdf$/);
  });

  it('the HX-850 stop rule clause is still on page 3', () => {
    const rule = pack.stopRules.find((r) => r.id === 'stop_dry_run')!;
    expect(rule.source.pdfPage).toBe(3);
    expect(onPage(rule.source)).toBe(true);
  });

  it('every cited page and quote exists in the document', () => {
    const cited: Citation[] = [
      ...pack.actions.map((a) => ({ pdfPage: a.source.pdfPage, quote: a.source.quote })),
      ...pack.stopRules.map((r) => r.source),
      ...cases.flatMap((c) => [
        ...c.expected.citations,
        ...(c.expected.claim ? [c.expected.claim.check.clause, c.expected.claim.decision] : []),
      ]),
    ];
    expect(cited.filter((q) => !onPage(q))).toEqual([]);
  });
});

describe('Halvorn pack data', () => {
  it('stop rules are the ones the rule engine runs for this pack version', () => {
    const engine = STOP_RULE_PACKS.find((p) => p.packId === halvorn.id && p.packVersion === halvorn.version)!;
    expect(pack.stopRules).toEqual(engine.rules);
  });

  it('warehouse stock mirrors parts.json and every action part fits a pack model', () => {
    const parts = JSON.parse(readFileSync('public/demo/parts.json', 'utf8')) as { partNumber: string; inStock: number; fits: string[] }[];
    expect(pack.stock.map((s) => [s.partNumber, s.qty, s.fits])).toEqual(parts.map((p) => [p.partNumber, p.inStock, p.fits]));
    for (const a of pack.actions) {
      for (const p of a.parts) expect(pack.stock.find((s) => s.partNumber === p.partNumber)?.fits.some((m) => halvorn.models.includes(m))).toBe(true);
    }
  });

  it('every approved action cites a verified library document of the model and the technician may perform it', () => {
    for (const a of pack.actions) {
      const model = pack.stock.find((s) => s.partNumber === a.parts[0].partNumber)!.fits[0];
      const device = pack.devices.find((d) => d.model === model)!;
      expect(() => checkActionSource(a, pack.docs, docTarget(device, halvorn))).not.toThrow();
      expect(eligibilityGaps(pack.technicians[0], a, '2026-11-28')).toEqual([]);
    }
  });
});

describe.each(cases)('$id', (c) => {
  const device = deviceOf(c);

  it('nameplate on the card matches exactly this pack', () => {
    const m = matchPack(pack.packs, { model: device.model, serialNumber: c.expected.card.serialNumber });
    expect(m.status).toBe('matched');
    expect(m.status === 'matched' && [m.pack.id, m.pack.version]).toEqual([c.expected.packId, c.expected.packVersion]);
    expect(c.expected.card.serialNumber).toBe(device.serialNumber);
    for (const image of c.images) expect(readFileSync(`public${image}`).subarray(1, 4).toString()).toBe('PNG');
  });

  it('stop rules, approved actions and the van decide the expected next step', () => {
    const { card } = c.expected;
    const verdict = evaluateStopRules({
      packId: c.expected.packId, packVersion: c.expected.packVersion, symptom: card.symptom, errorCodes: [], severity: card.severity,
    });
    expect(verdict.stopRuleIds).toEqual(c.expected.stopRuleIds);
    expect(allowedKind(c)).toBe(c.expected.decision);
    expect(c.expected.fieldActionId).toBe(c.expected.decision === 'fix_on_site' ? actionFor(device.model)!.id : null);
    if (c.expected.decision !== 'fix_on_site') expect(c.expected.steps).toEqual([]);
  });

  it('the decision passes the domain check', () => {
    const action = pack.actions.find((a) => a.id === c.expected.fieldActionId);
    const base = (JSON.parse(readFileSync('contracts/examples/decisions-other-kinds.json', 'utf8')) as { ServiceDecision: ServiceDecision[] }).ServiceDecision[0];
    const decision: ServiceDecision = {
      ...base, kind: c.expected.decision, fieldActionId: c.expected.fieldActionId, stopRuleIds: c.expected.stopRuleIds,
      steps: c.expected.steps ?? action!.steps,
    };
    expect(() => checkDecision(decision, pack.actions, pack.stopRules)).not.toThrow();
  });

  it('a shipment carries a warehouse part that fits the device', () => {
    const s = c.expected.shipment;
    expect(s !== null).toBe(c.expected.visitOutcome === 'parts_needed');
    if (s) expect(pack.stock.find((x) => x.location === 'warehouse' && x.partNumber === s.partNumber)?.fits).toContain(device.model);
  });
});

describe('scorched impeller', () => {
  const scorched = cases.filter((c) => c.expected.stopRuleIds.includes('stop_dry_run'));

  it('clears on-site steps and sends a complete claim with the impeller kept', () => {
    expect(scorched.map((c) => c.id)).toEqual(['halvorn-01', 'halvorn-02']);
    for (const c of scorched) {
      expect(c.expected).toMatchObject({ decision: 'file_warranty_claim', fieldActionId: null, steps: [] });
      expect(Object.values(c.expected.claim!.evidence).every(Boolean)).toBe(true);
      expect(c.expected.claim!.failedPartKept).toEqual({ partNumber: 'HX-IMP-850', keptAt: 'returned' });
    }
  });

  it('does not settle the cause: the same evidence and suggestion end in different human decisions', () => {
    const [a, b] = scorched.map((c) => c.expected.claim!);
    expect(a.check).toEqual(b.check);
    expect([a.decision.status, b.decision.status]).toEqual(['unjustified', 'accepted']);
    for (const claim of [a, b]) expect(claim.decision.decidedByRole).toBe('net_warranty');
    expect(onPage({ pdfPage: 5, quote: 'Scorch marks alone do not settle the cause of failure.' })).toBe(true);
  });
});

describe('missing citation or part stops the recommendation', () => {
  const seal = cases.find((c) => c.id === 'halvorn-03')!;

  it('a quote missing from its page drops the action', () => {
    const broken = pack.actions.map((a) => ({ ...a, source: { ...a.source, quote: `${a.source.quote} (edited)` } }));
    expect(allowedKind(seal)).toBe('fix_on_site');
    expect(allowedKind(seal, broken)).toBe('escalate');
  });

  it('an empty van turns the repair into a shipment', () => {
    expect(allowedKind({ ...seal, van: { 'HX-SEAL-1200': 0 } })).toBe('file_warranty_claim');
  });

  it('a model without an approved action escalates even with the part in the van', () => {
    expect(allowedKind(cases.find((c) => c.id === 'halvorn-05')!)).toBe('escalate');
  });
});
