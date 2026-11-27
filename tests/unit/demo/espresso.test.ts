import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  RECORD_SPECS, parse, type DevicePack, type DocCitation, type DocLibraryEntry, type FieldAction, type PartStock, type RecordName,
} from '../../../src/domain';

const DIR = 'public/demo/espresso';
const pack = JSON.parse(readFileSync(`${DIR}/pack.json`, 'utf8')) as Record<string, unknown[]>;
const cases = JSON.parse(readFileSync(`${DIR}/cases.json`, 'utf8')) as DemoCase[];
const [doc] = pack.DocLibraryEntry as DocLibraryEntry[];
const [devicePack] = pack.DevicePack as DevicePack[];
const [gasketAction] = pack.FieldAction as FieldAction[];
const stock = pack.PartStock as PartStock[];

interface DemoCase {
  id: string;
  platform: 'web' | 'ios';
  images: string[];
  note: string;
  vanQty: number;
  expected: {
    photoCheck: string;
    privacy: string;
    noteFindings?: { kind: string; text: string }[];
    card: { equipment: string | null; serialNumber: string | null };
    decision: string;
    fieldActionId: string | null;
    citation: DocCitation;
    vanQtyAfter: number;
    delivery: { partNumber: string; qty: number; from: string } | null;
    missingEvidence: string[];
  };
}

/** Text of each PDF page, read from the content streams the generator leaves uncompressed. */
function pdfPages(file: string): string[] {
  const pdf = readFileSync(file, 'latin1');
  return [...pdf.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map(([, ops]) =>
    [...ops.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map(([, s]) => s.replace(/\\(.)/g, '$1')).join(' ').replace(/\s+/g, ' '));
}
const pages = pdfPages(`${DIR}/${doc.url.split('/').pop()}`);

function citedOnPage(c: { pdfPage: number | null; quote: string }) {
  expect(c.pdfPage).not.toBeNull();
  expect(pages[c.pdfPage! - 1]).toContain(c.quote);
}

/** The pack rules a recommendation must respect: identity first, then parts on hand. */
function expectedOutcome(c: DemoCase) {
  const { serialNumber, equipment } = c.expected.card;
  if (c.expected.photoCheck === 'NAMEPLATE_UNREADABLE' || serialNumber === null) return { decision: 'collect_evidence', fieldActionId: null };
  const modelCovered = devicePack.models.some((m) => equipment?.includes(`${devicePack.manufacturer} ${m} `));
  if (!new RegExp(devicePack.serialPattern!).test(serialNumber) || !modelCovered) return { decision: 'escalate', fieldActionId: null };
  return { decision: 'fix_on_site', fieldActionId: gasketAction.id };
}

describe('espresso demo pack', () => {
  it('pack records match the domain contract', () => {
    for (const [name, records] of Object.entries(pack)) {
      records.forEach((r, i) => parse(RECORD_SPECS[name as RecordName], r, `pack.json:${name}[${i}]`));
    }
  });

  it('links the pack, manual version and page count to the real PDF', () => {
    expect(devicePack.docIds).toEqual([doc.id]);
    expect(pages).toHaveLength(doc.pages!);
    expect(pages[0]).toContain(`Document version ${doc.version}.`);
    expect(readFileSync(`${DIR}/duo2-service-manual.txt`, 'utf8')).toContain(`=== Page ${doc.pages} ===`);
  });

  it('cites the gasket replacement verbatim from the manual', () => {
    expect(gasketAction.status).toBe('approved');
    expect(gasketAction.source.docId).toBe(doc.id);
    citedOnPage(gasketAction.source);
    for (const { partNumber } of gasketAction.parts) {
      expect(pages.some((p) => p.includes(`${partNumber} `) && p.includes('Spare parts'))).toBe(true);
      expect(stock.some((s) => s.partNumber === partNumber && s.fits.includes(devicePack.models[0]))).toBe(true);
    }
  });

  it.each(cases)('$id: images exist and every citation is on its page', (c) => {
    c.images.forEach((img) => expect(existsSync(`${DIR}/images/${img}`)).toBe(true));
    citedOnPage(c.expected.citation);
  });

  it.each(cases)('$id: recommendation follows identity and stock', (c) => {
    expect({ decision: c.expected.decision, fieldActionId: c.expected.fieldActionId }).toEqual(expectedOutcome(c));
    const need = c.expected.fieldActionId ? gasketAction.parts[0].qty : 0;
    const fromVan = c.vanQty >= need ? need : 0;
    expect(c.expected.vanQtyAfter).toBe(c.vanQty - fromVan);
    expect(c.expected.delivery).toEqual(need > fromVan ? { partNumber: gasketAction.parts[0].partNumber, qty: need, from: 'warehouse' } : null);
  });

  it('two gaskets in the van: the repair uses one and one remains', () => {
    const c = cases.find((x) => x.id === 'espresso-01')!;
    expect(c.vanQty).toBe(2);
    expect(c.expected.vanQtyAfter).toBe(1);
  });

  it('an empty van needs a delivery; unreadable serial and unknown model hold the recommendation', () => {
    expect(cases.find((x) => x.id === 'espresso-02')!.expected.delivery).not.toBeNull();
    for (const id of ['espresso-03', 'espresso-04']) expect(cases.find((x) => x.id === id)!.expected.fieldActionId).toBeNull();
  });

  it('the iPhone case flags the name in the note and keeps it off the card', () => {
    const c = cases.find((x) => x.platform === 'ios')!;
    expect(c.expected.privacy).toBe('PERSONAL_DATA');
    for (const f of c.expected.noteFindings!) {
      expect(c.note).toContain(f.text);
      expect(JSON.stringify(c.expected.card)).not.toContain(f.text);
    }
  });
});
