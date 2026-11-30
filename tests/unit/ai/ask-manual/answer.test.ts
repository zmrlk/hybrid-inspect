import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { askManual, citationHref, NOT_FOUND, type AskManualInput } from '../../../../src/ai/ask-manual/answer';
import type { DocLibraryEntry } from '../../../../src/domain/records';
import { splitPages } from '../../../../src/lib/cloud/warranty';

const URL_ = 'https://hybrid-inspect-2026.web.app/demo/warranty-hx.pdf';
const PAGES = splitPages(readFileSync('public/demo/warranty-hx.txt', 'utf8'));

const entry: DocLibraryEntry = {
  id: 'doc_halvorn_warranty', networkId: 'net_aurel', manufacturer: 'Halvorn Industrial Pumps',
  models: ['HX-450', 'HX-850', 'HX-1200'], kind: 'warranty_terms', title: 'Limited Warranty, HX Series',
  url: URL_, language: 'en', version: '1', source: 'library', status: 'verified',
  proposedBy: { role: 'net_knowledge', id: 'net_kn_01', at: '2026-11-01T09:00:00Z' },
  verifiedBy: { id: 'net_admin_01', at: '2026-11-02T09:00:00Z' }, pages: 4,
};
const input: AskManualInput = {
  customerNames: [],
  question: 'Is damage from dry running covered?', entry,
  target: { networkId: 'net_aurel', manufacturer: 'Halvorn Industrial Pumps', model: 'HX-450' },
};
const DRY = 'Damage caused by running the pump without liquid in the casing is excluded.';

const read = (url = URL_, status = 'URL_RETRIEVAL_STATUS_SUCCESS') => [{ retrievedUrl: url, urlRetrievalStatus: status }];
const fakeModel = (answer: unknown, { urls = read(), inferenceSource = 'in_cloud' } = {}) => ({
  generateContent: vi.fn(async () => ({
    response: {
      text: () => (typeof answer === 'string' ? answer : JSON.stringify(answer)),
      inferenceSource,
      candidates: [{ urlContextMetadata: { urlMetadata: urls } }],
    },
  })),
});
const pages = async () => PAGES;
const ok = { found: true, answer: 'Replace the entire controller.', pdfPage: 3, quote: DRY };

describe('askManual', () => {
  it('returns the answer with document, page and verbatim quote when they match the PDF text', async () => {
    const model = fakeModel(ok);
    const { docAnswer, rejected } = await askManual(input, model as never, pages);
    expect(rejected).toBeNull();
    expect(docAnswer).toMatchObject({
      question: input.question, answer: DRY, outsideLibrary: false, origin: 'in_cloud',
      citations: [{ docId: entry.id, url: URL_, source: 'library', pdfPage: 3, quote: DRY }],
      urlsRead: [{ url: URL_, status: 'URL_RETRIEVAL_STATUS_SUCCESS' }],
    });
    expect(docAnswer.bytesSent).toBeGreaterThan(0);
    expect(citationHref(docAnswer.citations[0])).toBe(`${URL_}#page=3`);
  });

  it('sends only the question and the document URL as text', async () => {
    const model = fakeModel(ok);
    await askManual(input, model as never, pages);
    const parts = model.generateContent.mock.calls[0] as unknown as [{ type: string; text: string }[]];
    expect(parts[0].map((p) => p.type)).toEqual(['text']);
    expect(parts[0][0].text).toContain(URL_);
    expect(parts[0][0].text).toContain(input.question);
  });

  it.each([
    ['wrong page', fakeModel({ ...ok, pdfPage: 1 }), 'quote is not on page 1'],
    ['page outside the PDF', fakeModel({ ...ok, pdfPage: 9 }), 'pdfPage 9 is outside 1-4'],
    ['invented quote', fakeModel({ ...ok, quote: 'Dry running is covered.' }), 'quote is not on page 3'],
    ['no citation', fakeModel({ ...ok, pdfPage: null, quote: null }), 'answer cites no page or quote'],
    ['unreachable URL', fakeModel(ok, { urls: read(URL_, 'URL_RETRIEVAL_STATUS_ERROR') }), `document ${URL_} was not read`],
    ['URL not fetched at all', fakeModel(ok, { urls: [] }), `document ${URL_} was not read`],
    ['question outside the documentation', fakeModel({ found: false, answer: '', pdfPage: null, quote: null }), 'the document does not answer the question'],
    ['broken JSON', fakeModel('{"found": tru'), 'answer is not JSON'],
  ])('withholds advice on %s', async (_, model, why) => {
    const { docAnswer, rejected } = await askManual(input, model as never, pages);
    expect(rejected).toBe(why);
    expect(docAnswer.answer).toBe(NOT_FOUND);
    expect(docAnswer.citations).toEqual([]);
  });

  it.each([
    ['an unverified document', { ...entry, status: 'proposed' as const }],
    ['a web search find', { ...entry, source: 'web_search' as const }],
    ['another model', { ...entry, models: ['HX-1200'] }],
  ])('refuses %s without calling the model', async (_, e) => {
    const model = fakeModel(ok);
    const { docAnswer, rejected } = await askManual({ ...input, entry: e }, model as never, pages);
    expect(rejected).toMatch(/doc_halvorn_warranty/);
    expect(docAnswer.origin).toBe('manual');
    expect(docAnswer.answer).toBe(NOT_FOUND);
    expect(model.generateContent).not.toHaveBeenCalled();
  });

  it('refuses without calling the model when the page text cannot be loaded', async () => {
    const model = fakeModel(ok);
    const { rejected, docAnswer } = await askManual(input, model as never, async () => { throw new Error('HTTP 404'); });
    expect(docAnswer).toMatchObject({ origin: 'manual', bytesSent: 0 });
    expect(rejected).toBe('no page text: HTTP 404');
    expect(model.generateContent).not.toHaveBeenCalled();
  });

  it('rejects an answer that did not run in the cloud', async () => {
    await expect(askManual(input, fakeModel(ok, { inferenceSource: 'on_device' }) as never, pages)).rejects.toThrow(/in_cloud/);
  });

  it.each(['tech@example.invalid', '+48 111 222 333', '14 Sample Street'])('blocks contact data before the full PDF request (%s)', async contact => {
    const model = fakeModel(ok);
    const load = vi.fn(pages);
    await expect(askManual({ ...input, question: 'Check fan for ' + contact }, model as never, load)).rejects.toMatchObject({ reason: 'contact_data' });
    expect(model.generateContent).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
  });

  it('rejects an empty question', async () => {
    await expect(askManual({ ...input, question: '  ' }, fakeModel(ok) as never, pages)).rejects.toThrow(/empty/);
  });
});
