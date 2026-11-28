import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  RECORD_SPECS, parse, type DevicePack, type DocLibraryEntry, type FieldAction, type PartStock, type RecordName, type StopRule,
} from '../../../src/domain';
import { checkActionSource } from '../../../src/domain/docs/library';
import { matchPack } from '../../../src/domain/packs/match';
import { measureGray, measuredPhotoCheck, toGray } from '../../../src/lib/ai/photoQuality';
import type { Severity } from '../../../src/lib/contracts';
import { splitPages } from '../../../src/lib/cloud/warranty';
import { evaluateStopRules } from '../../../src/rules/stop';
import { readPng } from '../ai/helpers/png';

const DIR = 'public/demo/heat-pump';
const pack = JSON.parse(readFileSync(`${DIR}/pack.json`, 'utf8')) as Record<string, unknown[]>;
const cases = JSON.parse(readFileSync(`${DIR}/cases.json`, 'utf8')) as DemoCase[];
const contractCase = JSON.parse(readFileSync('contracts/examples/case-1-heat-pump-fix-on-site.json', 'utf8')) as Record<string, unknown[]>;

interface Citation { docId: string; url: string; pdfPage: number; quote: string }
interface DemoCase {
  id: string; file: string; note: string; packId: string; packVersion: string;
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
  const bytes = readFileSync(path);
  const pdf = bytes.toString('latin1');
  const objects = new Map<number, string>();
  for (const m of pdf.matchAll(/(\d+) 0 obj\n([\s\S]*?)\nendobj/g)) objects.set(Number(m[1]), m[2]);
  const root = Number(/\/Root (\d+) 0 R/.exec(pdf)![1]);
  const pagesRef = Number(/\/Pages (\d+) 0 R/.exec(objects.get(root)!)![1]);
  const kids = [.../\/Kids \[([^\]]*)\]/.exec(objects.get(pagesRef)!)![1].matchAll(/(\d+) 0 R/g)].map((m) => Number(m[1]));
  return kids.map((kid) => {
    const contents = Number(/\/Contents (\d+) 0 R/.exec(objects.get(kid)!)![1]);
    const body = objects.get(contents)!;
    const raw = Buffer.from(/stream\n([\s\S]*)\nendstream/.exec(body)![1], 'latin1');
    const stream = (body.includes('/FlateDecode') ? inflateSync(raw) : raw).toString('latin1');
    // One BT block is one printed line; inside it a delta is glyph D of the Symbol font F3.
    const lines = [...stream.matchAll(/BT ([\s\S]*?) ET/g)].map(([, ops]) => {
      let font = '';
      let text = '';
      for (const m of ops.matchAll(/\/(F\d) \d+ Tf|\(((?:\\.|[^\\)])*)\) Tj/g)) {
        if (m[1]) font = m[1];
        else text += font === 'F3' ? m[2].replace(/D/g, '\u0394') : m[2].replace(/\\(.)/g, '$1');
      }
      return text;
    });
    return lines.join(' ').replace(/\s+/g, ' ');
  });
}

const pages = pdfPages(`${DIR}/aw9-service-manual.pdf`);
const textPages = splitPages(readFileSync(`${DIR}/aw9-service-manual.txt`, 'utf8'));
const profile = JSON.parse(readFileSync('public/demo/devices/rb-hp-1.profile.json', 'utf8')) as { readings: { key: string; unit: string | null }[] };
const onPage = (page: number, quote: string) => pages[page - 1]?.includes(quote) ?? false;

describe('heat pump pack records', () => {
  it('match their specs', () => {
    for (const [name, records] of Object.entries(pack)) {
      expect(Object.keys(RECORD_SPECS)).toContain(name);
      records.forEach((r, i) => parse(RECORD_SPECS[name as RecordName], r, `pack.json:${name}[${i}]`));
    }
  });

  it('tie the pack, the document and the PDF to one version', () => {
    expect(devicePack.docIds).toEqual([doc.id]);
    expect(doc.pages).toBe(pages.length);
    expect(doc.url.endsWith('/demo/heat-pump/aw9-service-manual.pdf')).toBe(true);
    expect(pages[0]).toContain(`Document version ${doc.version}. Pack version ${devicePack.version}.`);
    for (const serial of cases.map((c) => c.expectedCard.serialNumber).filter((s): s is string => s !== null)) {
      expect(serial).toMatch(new RegExp(devicePack.serialPattern!));
    }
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

  it('give FA-104 its delta T limit as data, quoted on its page and read from the device profile', () => {
    const fa104 = actions.find((a) => a.displayCode === 'FA-104')!;
    expect(fa104.thresholds).toEqual([expect.objectContaining({ reading: 'sensor.evaporator_delta_k', op: 'lt', value: 8, unit: 'K' })]);
    for (const t of fa104.thresholds!) {
      expect(onPage(t.source.pdfPage, t.source.quote)).toBe(true);
      expect(profile.readings.find((r) => r.key === t.reading)?.unit).toBe(t.unit);
    }
  });

  it('list every action part in stock and in the PDF parts table', () => {
    const partsPage = pages.findIndex((p) => p.includes('Spare parts Part number Name Fits'));
    expect(partsPage).toBeGreaterThan(0);
    for (const s of stock) {
      expect(s.fits).toEqual(devicePack.models);
      expect(pages[partsPage]).toContain(`${s.partNumber} ${s.name}`);
    }
    for (const part of actions.flatMap((a) => a.parts)) expect(stock.map((s) => s.partNumber)).toContain(part.partNumber);
  });

  it('agree with the heat pump case in the domain contract', () => {
    const contractAction = (contractCase.FieldAction as FieldAction[])[0];
    expect(actions.find((a) => a.id === contractAction.id)?.source).toEqual(contractAction.source);
    expect(actions.find((a) => a.id === contractAction.id)?.thresholds).toEqual(contractAction.thresholds);
    const contractPack = (contractCase.DevicePack as DevicePack[])[0];
    expect(devicePack).toEqual(contractPack);
    const warranty = (contractCase.SharedCase as { decision: { warranty: { pdfPage: number; quote: string } } }[])[0].decision.warranty;
    expect(onPage(warranty.pdfPage, warranty.quote)).toBe(true);
  });
});

describe('heat pump cases', () => {
  it('lead from the AW-9 nameplate to an approved action quoted on its page', () => {
    const main = cases.find((c) => c.id === 'hp-01')!;
    expect(main.expectedCard.equipment).toContain(devicePack.models[0]);
    const action = actions.find((a) => a.id === main.expectedDecision.fieldActionId)!;
    expect(main.expectedDecision.kind).toBe('fix_on_site');
    expect(action.status).toBe('approved');
    expect(main.expectedDecision.citation).toEqual(action.source);
    expect(onPage(action.source.pdfPage!, action.source.quote)).toBe(true);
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

  it('match the pack from the nameplate and back every action with the verified manual', () => {
    for (const c of cases.filter((x) => x.expectedCard.serialNumber !== null)) {
      const m = matchPack([devicePack], { family: 'heat_pump', model: 'AW-9', serialNumber: c.expectedCard.serialNumber as string });
      expect(m.status, c.id).toBe('matched');
    }
    const target = { networkId: doc.networkId, manufacturer: devicePack.manufacturer, model: devicePack.models[0] };
    for (const a of actions) checkActionSource(a, [doc], target);
  });

  it('reach the expected decision once the pack stop rules run', () => {
    const packs = [{ packId: devicePack.id, packVersion: devicePack.version, rules }];
    for (const c of cases) {
      const d = c.expectedDecision;
      const proposal = d.fieldActionId ? { kind: d.kind as 'fix_on_site', fieldActionId: d.fieldActionId, steps: ['proposed'] } : null;
      const verdict = evaluateStopRules({
        packId: c.packId, packVersion: c.packVersion, symptom: c.expectedCard.symptom as string,
        errorCodes: [], severity: c.expectedCard.severity as Severity,
      }, proposal, packs);
      expect(verdict.stopRuleIds, c.id).toEqual(d.stopRuleIds);
      if (d.stopRuleIds.length > 0) expect(verdict.kind, c.id).toBe(d.kind);
      if (proposal) expect(verdict.fieldActionId, c.id).toBe(d.fieldActionId);
    }
  });

  it.each(cases.map((c) => [c.id, c.expected.photoCheck]))('%s photo measures %s', (id, expected) => {
    const { rgba, width, height } = readPng(`${DIR}/images/${id}.png`);
    expect(measuredPhotoCheck(measureGray(toGray(rgba, width, height)))).toBe(expected);
  });

  it('ask for a retake when the photo is blurred', () => {
    for (const c of cases.filter((x) => x.expected.photoCheck === 'BLURRY')) {
      expect(c.expectedCard.serialNumber).toBeNull();
      expect(c.expectedDecision.kind).toBe('collect_evidence');
      expect(c.expectedDecision.missingEvidence).toContain('nameplate_photo');
    }
  });

  it('keep the homeowner phone and face in the input photo only', () => {
    const main = cases.find((c) => c.id === 'hp-01')!;
    expect(main.expected.privacy).toBe('PERSONAL_DATA');
    expect(main.expectedFindings.map((f) => f.kind).sort()).toEqual(['face', 'phone_number']);
    const phone = /HOMEOWNER_PHONE = '([^']+)'/.exec(readFileSync('scripts/demo/heat-pump/generate.py', 'utf8'))![1];
    const lastDigits = phone.replace(/\D/g, '').slice(-7);
    for (const text of [JSON.stringify(pack), JSON.stringify(cases), pages.join(' ')]) {
      expect(text).not.toContain(phone);
      expect(text.replace(/\D/g, '')).not.toContain(lastDigits);
    }
    for (const c of cases) expect(JSON.stringify(c.expectedCard)).not.toMatch(/face|phone|owner/i);
  });
});
