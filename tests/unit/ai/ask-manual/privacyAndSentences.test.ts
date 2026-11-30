import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { askManual, NOT_FOUND } from '../../../../src/ai/ask-manual/answer';
import { askExcerpt } from '../../../../src/ai/ask-manual/excerpt';
import { splitPages } from '../../../../src/lib/cloud/warranty';
import type { DocLibraryEntry } from '../../../../src/domain';

const read = (file: string) => readFileSync('public/demo/' + file, 'utf8');
const manual = splitPages(read('heat-pump/aw9-service-manual.txt'));
const entry: DocLibraryEntry = JSON.parse(read('heat-pump/pack.json')).DocLibraryEntry[0];
const target = { networkId: entry.networkId, manufacturer: entry.manufacturer, model: 'AW-9' };
const customer = JSON.parse(read('espresso/cases.json')).find((c: { id: string }) => c.id === 'espresso-05').expected.noteFindings[0].text;

describe.each(['excerpts', 'whole PDF'])('%s', mode => {
  function run(pages: string[], pdfPage: number, quote: string, question: string, customerNames: string[] = []) {
    const input = { entry, target, pages, question, customerNames };
    const load = vi.fn(async () => pages);
    const generateContent = vi.fn(async () => ({ response: {
      inferenceSource: 'in_cloud', text: () => JSON.stringify({ found: true, pdfPage, quote }),
      candidates: [{ urlContextMetadata: { urlMetadata: [{ retrievedUrl: entry.url, urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_SUCCESS' }] } }],
    } }));
    const model = { generateContent } as never;
    return { generateContent, load, result: mode === 'excerpts' ? askExcerpt(input, model) : askManual(input, model, load) };
  }

  it('retains the complete prohibition on page 24 of the AW-9 manual', async () => {
    const ask = (quote: string) => run(manual, 24, quote, 'May I use a pressure washer?').result;
    expect((await ask('use a pressure washer.')).docAnswer).toMatchObject({ answer: NOT_FOUND, citations: [] });
    expect((await ask('Do not use a pressure washer.')).docAnswer).toMatchObject({
      answer: 'Do not use a pressure washer.', citations: [{ pdfPage: 24, quote: 'Do not use a pressure washer.' }],
    });
  });

  it.each([
    ['Never bypass the fan switch.', 'bypass the fan switch.'],
    ['Do not\nuse the fan.', 'use the fan.'],
    ['The fan must not run unattended.', 'run unattended.'],
    ['0.5 bar is required for the fan.', 'bar is required for the fan.'],
    ['If the fan is isolated, open the cover.', 'open the cover.'],
    ['Use the fan only after disconnecting power.', 'Use the fan'],
  ])('rejects a partial quote from "%s" and preserves the whole original', async (sentence, fragment) => {
    const ask = (quote: string) => run([sentence], 1, quote, 'Check the fan').result;
    expect((await ask(fragment)).docAnswer).toMatchObject({ answer: NOT_FOUND, citations: [] });
    expect((await ask(sentence.replace('\n', ' '))).docAnswer.answer).toBe(sentence);
  });

  it.each([
    [customer, []],
    ['łucja  zorza', ['Łucja Zorza']],
    ['Ola Halden', ['Halden Workshop (Ola Halden)']],
  ] as [string, string[]][])('blocks %s before loading or sending the question', async (name, names) => {
    const { load, generateContent, result } = run(manual, 24, '', 'Check fan for ' + name, names);
    await expect(result).rejects.toMatchObject({ reason: 'contact_data' });
    expect(load).not.toHaveBeenCalled();
    expect(generateContent).not.toHaveBeenCalled();
  });
});
