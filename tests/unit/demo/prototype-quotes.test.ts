import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { DevicePack, DocLibraryEntry } from '../../../src/domain';
import { sourceRejection } from '../../../src/domain/docs/library';
import { packEvidence } from '../../../src/screens/tech/docs/evidence';
import { splitPages } from '../../../src/lib/cloud/warranty';

// Citations shown by the accepted prototype (design/gemini, MOJE-230) on screens T05, T06, N02 and L03.
const QUOTES = [
  { screens: 'T05 L03', pack: 'heat-pump', page: 14, quote: 'E-HP: check the outdoor heat exchanger for dirt and the fan for free rotation.' },
  { screens: 'N02', pack: 'heat-pump', page: 14, quote: 'Rinse outdoor coil at low pressure and verify ΔT drops below 8.0 K.' },
  { screens: 'L03 N02', pack: 'heat-pump', page: 3, quote: 'Cleaning of the outdoor heat exchanger may be performed by an authorized partner.' },
  { screens: 'T05', pack: 'espresso', page: 2, quote: 'Group gaskets are wear parts and may be replaced by an authorized partner.' },
  { screens: 'T05', pack: 'espresso', page: 2, quote: 'Procedure FA-208' },
  { screens: 'T06', pack: 'halvorn', page: 3, quote: 'Thermal overload damage to the impeller is excluded. Scorch marks on a vane indicate dry running.' },
] as const;

const prototype = readFileSync('design/gemini/index.html', 'utf8');
const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as { DocLibraryEntry: DocLibraryEntry[]; DevicePack: DevicePack[] };

/** Page texts the browser loader would fetch for `entry` (`loadPageTexts`: `x.pdf` next to `x.txt`). */
const pagesOf = (entry: DocLibraryEntry) =>
  splitPages(readFileSync(`public${new URL(entry.url, 'https://app.invalid').pathname.replace(/\.pdf$/i, '.txt')}`, 'utf8'));

describe('prototype citations', () => {
  it.each(QUOTES)('$screens: "$quote" is in the prototype', ({ quote }) => {
    expect(prototype).toContain(quote);
  });

  it.each(QUOTES)('$screens: "$quote" passes the citation gate on page $page of the $pack library document', async ({ pack, page, quote }) => {
    const { DocLibraryEntry: docs, DevicePack: [devicePack] } = readJson(`public/demo/${pack}/pack.json`);
    const target = { networkId: docs[0].networkId, manufacturer: devicePack.manufacturer, model: devicePack.models[0] };
    const entry = docs.find((d) => pagesOf(d)[page - 1]?.includes(quote))!;
    expect(entry, `no library page text holds the quote on page ${page}`).toBeDefined();
    expect(sourceRejection(entry, target)).toBeNull();
    const evidence = await packEvidence([entry], async document => pagesOf(document));
    expect(evidence.citation({ pdfPage: page, quote })).toMatchObject({ docId: entry.id, pdfPage: page, quote });
  });

  it('keeps the Halvorn warranty copy used by the cloud warranty check in step with the pack', () => {
    expect(readFileSync('public/demo/warranty-hx.txt', 'utf8')).toContain(QUOTES[5].quote);
  });
});
