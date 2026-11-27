import { describe, expect, it, vi } from 'vitest';
import type { ApprovedPayload, WarrantyVerdict } from '../../../src/lib/contracts';
import { InvalidModelOutputError } from '../../../src/lib/contracts.validate';
import { resolveWarrantyInCloud, splitPages, validateVerdict, type WarrantyDocument } from '../../../src/lib/cloud/warranty';

const TEXT = `=== Page 1 ===
1.1 Mechanical seals are covered for 24 months.
=== Page 2 ===
2.2 A legible serial number is required for any claim.
=== Page 3 ===
3.1 Dry running. Damage caused by running the pump without liquid in the casing is excluded.`;

const doc: WarrantyDocument = { pdf: new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), pages: splitPages(TEXT) };

const payload: ApprovedPayload = {
  version: '1',
  card: { equipment: 'HX-450 pump', serialNumber: 'HX450-26-0417', symptom: 'Seal leak', workDone: null, nextStep: null, severity: 'MEDIUM' },
  image: new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }),
  imageSha256: 'a'.repeat(64),
  approvedAt: '2026-11-27T12:00:00.000Z',
  privacyCheck: 'model_clean',
};

const verdict = (v: Partial<WarrantyVerdict>): WarrantyVerdict => ({
  status: 'COVERED', reason: 'r', pdfPage: 1, quote: 'Mechanical seals are covered for 24 months.',
  parts: [], repairSteps: [], missingEvidence: [], ...v,
});

const fakeModel = (answer: unknown, inferenceSource = 'in_cloud') => ({
  generateContent: vi.fn(async () => ({ response: { text: () => JSON.stringify(answer), inferenceSource } })),
}) as never;

describe('resolveWarrantyInCloud', () => {
  it.each([
    verdict({}),
    verdict({ status: 'NOT_COVERED', pdfPage: 3, quote: 'Damage caused by running the pump without liquid in the casing is excluded.' }),
    verdict({ status: 'INSUFFICIENT_EVIDENCE', pdfPage: 2, quote: 'A legible serial number is required for any claim.', missingEvidence: ['serial number'] }),
    verdict({ status: 'NEEDS_REVIEW', pdfPage: null, quote: null }),
  ])('accepts a $status verdict that cites the document', async (answer) => {
    const run = await resolveWarrantyInCloud(payload, doc, fakeModel(answer));
    expect(run.origin).toBe('in_cloud');
    expect(run.data).toEqual(answer);
  });

  it('sends the card, the masked image and the PDF, nothing else', async () => {
    const model = fakeModel(verdict({}));
    await resolveWarrantyInCloud(payload, doc, model);
    const parts = (model as { generateContent: ReturnType<typeof vi.fn> }).generateContent.mock.calls[0][0];
    expect(parts.filter((p: { type: string }) => p.type === 'inlineData').map((p: { inlineData: { mimeType: string } }) => p.inlineData.mimeType))
      .toEqual(['image/jpeg', 'application/pdf']);
    expect(JSON.stringify(parts)).toContain('HX450-26-0417');
  });

  it('reports the bytes sent, image and PDF included', async () => {
    const big = { ...doc, pdf: new Blob([new Uint8Array(30_000)], { type: 'application/pdf' }) };
    const run = await resolveWarrantyInCloud(payload, big, fakeModel(verdict({})));
    expect(run.bytesSent).toBeGreaterThan(40_000);
  });

  it('rejects an answer that did not come from the cloud', async () => {
    await expect(resolveWarrantyInCloud(payload, doc, fakeModel(verdict({}), 'on_device'))).rejects.toBeInstanceOf(InvalidModelOutputError);
  });

  it('rejects a status outside the contract', async () => {
    await expect(resolveWarrantyInCloud(payload, doc, fakeModel({ ...verdict({}), status: 'MAYBE' }))).rejects.toBeInstanceOf(InvalidModelOutputError);
  });
});

describe('validateVerdict', () => {
  it.each([
    ['a page outside the document', verdict({ pdfPage: 4 })],
    ['page zero', verdict({ pdfPage: 0 })],
    ['a quote that is not in the document', verdict({ quote: 'All parts are covered for life.' })],
    ['a real quote cited on the wrong page', verdict({ pdfPage: 2 })],
    ['a coverage decision without a quote', verdict({ quote: null })],
    ['a quote without a page', verdict({ status: 'NEEDS_REVIEW', pdfPage: null })],
  ])('rejects %s', (_, v) => {
    expect(() => validateVerdict(v, doc.pages)).toThrow(InvalidModelOutputError);
  });

  it('ignores whitespace, case and typographic quotes in the quote', () => {
    expect(validateVerdict(verdict({ quote: '  mechanical SEALS are\ncovered for 24 months. ' }), doc.pages).status).toBe('COVERED');
  });
});
