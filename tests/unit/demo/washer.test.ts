import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  RECORD_SPECS, parse, type DevicePack, type DocLibraryEntry, type FieldAction, type PartStock, type RecordName, type StopRule,
} from '../../../src/domain';
import { buildExampleSeed } from '../../../src/data/memory/seed/records';
import { checkActionSource } from '../../../src/domain/docs/library';
import { matchPack } from '../../../src/domain/packs/match';
import { measureGray, measuredPhotoCheck, toGray } from '../../../src/lib/ai/photoQuality';
import type { Severity } from '../../../src/lib/contracts';
import { splitPages } from '../../../src/lib/cloud/warranty';
import { STOP_RULE_PACKS, evaluateStopRules } from '../../../src/rules/stop';
import { readPng } from '../ai/helpers/png';

const DIR = 'public/demo/washer';
const pack = JSON.parse(readFileSync(`${DIR}/pack.json`, 'utf8')) as Record<string, unknown[]>;
const cases = JSON.parse(readFileSync(`${DIR}/cases.json`, 'utf8')) as DemoCase[];

interface Citation { docId: string; url: string; pdfPage: number; quote: string }
interface DemoCase {
  id: string; file: string; note: string; packId: string; packVersion: string; errorCodes: string[];
  expected: { photoCheck: string; privacy: string };
  expectedFindings: { kind: string; cell: string | null }[];
  expectedCard: Record<string, unknown>;
  expectedDecision: { kind: string; fieldActionId: string | null; stopRuleIds: string[]; citation: Citation | null; missingEvidence: string[] };
}

const [devicePack] = pack.DevicePack as DevicePack[];
const [doc] = pack.DocLibraryEntry as DocLibraryEntry[];
const actions = pack.FieldAction as FieldAction[];
const rules = pack.StopRule as StopRule[];
const stock = pack.PartStock as PartStock[];

/** Text of each page, read through the PDF's own page tree rather than trusting the generator. */
function pdfPages(path: string): string[] {
  const pdf = readFileSync(path).toString('latin1');
  const objects = new Map<number, string>();
  for (const m of pdf.matchAll(/(\d+) 0 obj\n([\s\S]*?)\nendobj/g)) objects.set(Number(m[1]), m[2]);
  const root = Number(/\/Root (\d+) 0 R/.exec(pdf)![1]);
  const pagesRef = Number(/\/Pages (\d+) 0 R/.exec(objects.get(root)!)![1]);
  const kids = [.../\/Kids \[([^\]]*)\]/.exec(objects.get(pagesRef)!)![1].matchAll(/(\d+) 0 R/g)].map((m) => Number(m[1]));
  return kids.map((kid) => {
    const body = objects.get(Number(/\/Contents (\d+) 0 R/.exec(objects.get(kid)!)![1]))!;
    const stream = inflateSync(Buffer.from(/stream\n([\s\S]*)\nendstream/.exec(body)![1], 'latin1')).toString('latin1');
    const lines = [...stream.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map(([, t]) => t.replace(/\\(.)/g, '$1'));
    return lines.join(' ').replace(/\s+/g, ' ');
  });
}

const pages = pdfPages(`${DIR}/wv7-service-manual.pdf`);
const textPages = splitPages(readFileSync(`${DIR}/wv7-service-manual.txt`, 'utf8'));
const onPage = (page: number, quote: string) => pages[page - 1]?.includes(quote) ?? false;
const pageOf = (heading: string) => pages.findIndex((p) => p.includes(`(fictional) ${heading} `)) + 1;

describe('washer pack records', () => {
  it('match their specs', () => {
    for (const [name, records] of Object.entries(pack)) {
      expect(Object.keys(RECORD_SPECS)).toContain(name);
      records.forEach((r, i) => parse(RECORD_SPECS[name as RecordName], r, `pack.json:${name}[${i}]`));
    }
  });

  it('tie the pack, the document and the PDF to one version', () => {
    expect(devicePack.family).toBe('washing_machine');
    expect(devicePack.docIds).toEqual([doc.id]);
    expect(doc.pages).toBe(pages.length);
    expect(pages[0]).toContain(`Document version ${doc.version}. Pack version ${devicePack.version}.`);
  });

  it('cite every field action and stop rule on the stated PDF page', () => {
    for (const a of actions) {
      expect(a.packId).toBe(devicePack.id);
      expect(a.source.docId).toBe(doc.id);
      expect(onPage(a.source.pdfPage!, a.source.quote), `${a.id} p.${a.source.pdfPage}`).toBe(true);
    }
    for (const r of rules) {
      expect(r.packId).toBe(devicePack.id);
      expect(onPage(r.source.pdfPage, r.source.quote), `${r.id} p.${r.source.pdfPage}`).toBe(true);
    }
  });

  it('publish the page text export the library loader reads, page for page', () => {
    expect(textPages).toHaveLength(pages.length);
    textPages.forEach((t, i) => expect(t.replace(/\s+/g, ' '), `page ${i + 1}`).toBe(pages[i]));
  });

  it.each([
    ['E21 machine does not drain'], ['E43 drum does not spin'], ['Leaks'], ['E32 door lock fault'],
  ])('give "%s" its own what-to-check and what-to-do page', (heading) => {
    const page = pages[pageOf(heading) - 1];
    expect(page).toBeDefined();
    expect(page).toMatch(/What to check: 1\. .* What to do: /);
  });

  it('list every case and rule code in the error code table, pointing at its page', () => {
    const table = pages[pageOf('Error codes') - 1];
    const codes = [...cases.flatMap((c) => c.errorCodes), ...rules.flatMap((r) => r.when.errorCodes)];
    for (const c of new Set(codes)) {
      const m = new RegExp(`${c} .*? Page (\\d+)`).exec(table);
      expect(m, c).not.toBeNull();
      expect(pages[Number(m![1]) - 1]).toContain(c);
    }
  });

  it('state the claim deadline and service interval of the pack in the warranty terms', () => {
    const terms = pages[pageOf('Warranty terms') - 1];
    expect(terms).toContain(`within ${devicePack.claimDeadlineHours / 24} days`);
    expect(terms).toContain(`every ${devicePack.serviceIntervalMonths} months`);
  });

  it('makes every washer part available in the demo network warehouse', () => {
    const seed = buildExampleSeed();
    expect(seed.networks?.some((network) => network.id === doc.networkId)).toBe(true);
    const warehouse = seed.partStock?.filter((row) =>
      row.networkId === doc.networkId && row.ownerId === doc.networkId &&
      row.location === 'warehouse' && row.fits.includes('WV-7'));
    expect(stock).toHaveLength(6);
    expect(warehouse).toEqual(stock);
  });

  it('list every action part in stock and in the PDF parts table', () => {
    const parts = pages[pageOf('Spare parts') - 1];
    for (const s of stock) {
      expect(s.fits).toEqual(devicePack.models);
      expect(parts).toContain(`${s.partNumber} ${s.name}`);
    }
    for (const part of actions.flatMap((a) => a.parts)) expect(stock.map((s) => s.partNumber)).toContain(part.partNumber);
  });

  it('are registered with the stop rules the decision runs', () => {
    expect(STOP_RULE_PACKS.find((p) => p.packId === devicePack.id && p.packVersion === devicePack.version)?.rules).toEqual(rules);
  });
});

describe('washer cases', () => {
  it('match the pack from the nameplate and back every action with the verified manual', () => {
    for (const c of cases.filter((x) => x.expectedCard.serialNumber !== null)) {
      expect(c.expectedCard.serialNumber).toMatch(new RegExp(devicePack.serialPattern!));
      const m = matchPack([devicePack], { family: 'washing_machine', model: 'WV-7', serialNumber: c.expectedCard.serialNumber as string });
      expect(m.status, c.id).toBe('matched');
    }
    const target = { networkId: doc.networkId, manufacturer: devicePack.manufacturer, model: devicePack.models[0] };
    for (const a of actions) checkActionSource(a, [doc], target);
  });

  it('lead the main path from the nameplate to an approved action quoted on its page', () => {
    const main = cases.find((c) => c.id === 'wv-01')!;
    const action = actions.find((a) => a.id === main.expectedDecision.fieldActionId)!;
    expect(main.expectedDecision.kind).toBe('fix_on_site');
    expect(action.status).toBe('approved');
    expect(main.expectedDecision.citation).toEqual(action.source);
  });

  it('reference only known actions and stop rules of this pack version', () => {
    for (const c of cases) {
      expect([c.packId, c.packVersion]).toEqual([devicePack.id, devicePack.version]);
      const d = c.expectedDecision;
      if (d.fieldActionId) expect(actions.map((a) => a.id)).toContain(d.fieldActionId);
      for (const id of d.stopRuleIds) expect(rules.map((r) => r.id)).toContain(id);
      if (d.citation) expect(onPage(d.citation.pdfPage, d.citation.quote)).toBe(true);
    }
  });

  it('reach the expected decision once the registered stop rules run', () => {
    for (const c of cases) {
      const d = c.expectedDecision;
      const proposal = d.fieldActionId ? { kind: d.kind as 'fix_on_site', fieldActionId: d.fieldActionId, steps: ['proposed'] } : null;
      const verdict = evaluateStopRules({
        packId: c.packId, packVersion: c.packVersion, symptom: c.expectedCard.symptom as string,
        errorCodes: c.errorCodes, severity: c.expectedCard.severity as Severity,
      }, proposal);
      expect(verdict.stopRuleIds, c.id).toEqual(d.stopRuleIds);
      expect(verdict.unchecked, c.id).toBe(false);
      if (d.stopRuleIds.length > 0) expect([verdict.kind, verdict.steps], c.id).toEqual([d.kind, []]);
      if (proposal) expect(verdict.fieldActionId, c.id).toBe(d.fieldActionId);
    }
  });

  it('let the water stop rule win over the door seal repair', () => {
    const leak = cases.find((c) => c.id === 'wv-03')!;
    const seal = actions.find((a) => a.id === 'fa_wv7_replace_door_seal')!;
    const verdict = evaluateStopRules({
      packId: leak.packId, packVersion: leak.packVersion, symptom: leak.note, errorCodes: leak.errorCodes, severity: null,
    }, { kind: 'fix_on_site', fieldActionId: seal.id, steps: seal.steps });
    expect(verdict).toMatchObject({ kind: 'stop', fieldActionId: null, steps: [], stopRuleIds: ['stop_wv7_water_live'] });
  });

  it.each(cases.map((c) => [c.id, c.expected.photoCheck]))('%s photo measures %s', (id, expected) => {
    const { rgba, width, height } = readPng(`${DIR}/images/${id}.png`);
    expect(measuredPhotoCheck(measureGray(toGray(rgba, width, height)))).toBe(expected);
  });

  it('continue without a serial when the nameplate photo is blurred', () => {
    for (const c of cases.filter((x) => x.expected.photoCheck === 'BLURRY')) {
      expect(c.expectedCard.serialNumber).toBeNull();
      expect(c.expectedDecision).toMatchObject({ kind: 'collect_evidence', missingEvidence: ['nameplate_photo'] });
    }
  });

  it('keep the customer phone in the input photo only', () => {
    const phone = /CUSTOMER_PHONE = '([^']+)'/.exec(readFileSync('scripts/demo/washer/generate.py', 'utf8'))![1];
    const lastDigits = phone.replace(/\D/g, '').slice(-7);
    const community = readFileSync(`${DIR}/community.json`, 'utf8');
    for (const text of [JSON.stringify(pack), JSON.stringify(cases), pages.join(' '), community]) {
      expect(text).not.toContain(phone);
      expect(text.replace(/\D/g, '')).not.toContain(lastDigits);
    }
    expect(cases.find((c) => c.id === 'wv-01')!.expectedFindings).toEqual([{ kind: 'phone_number', cell: 'left' }]);
    for (const c of cases) expect(JSON.stringify(c.expectedCard)).not.toMatch(/phone|customer/i);
  });
});
