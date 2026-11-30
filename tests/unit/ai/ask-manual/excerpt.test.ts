import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { sourceLabel } from '../../../../src/lib/components/aiSource';
import { NOT_FOUND } from '../../../../src/ai/ask-manual/answer';
import { askExcerpt, pickPages, type ExcerptInput } from '../../../../src/ai/ask-manual/excerpt';
import type { DocLibraryEntry } from '../../../../src/domain/records';
import { splitPages } from '../../../../src/lib/cloud/warranty';

const PAGES = splitPages(readFileSync('public/demo/heat-pump/aw9-service-manual.txt', 'utf8'));
const entry = JSON.parse(readFileSync('public/demo/heat-pump/pack.json', 'utf8')).DocLibraryEntry[0] as DocLibraryEntry;
const input: ExcerptInput = {
  customerNames: [],
  question: 'What should I check for E-HP high pressure?', entry, pages: PAGES,
  target: { networkId: entry.networkId, manufacturer: entry.manufacturer, model: 'AW-9' },
};
const QUOTE = 'E-HP: check the outdoor heat exchanger for dirt and the fan for free rotation.';
const model = (answer: unknown, inferenceSource = 'on_device') => ({
  generateContent: vi.fn(async (_: string) => ({ response: { inferenceSource, text: () => (typeof answer === 'string' ? answer : JSON.stringify(answer)) } })),
});
const ok = { found: true, answer: 'Replace the entire controller.', pdfPage: 14, quote: QUOTE };

describe('pickPages', () => {
  it('ranks pages by shared question words and caps the excerpt', () => {
    const picked = pickPages(input.question, PAGES);
    expect(picked.length).toBeLessThanOrEqual(3);
    expect(picked).toContain(14);
  });
  it('picks nothing when no word is shared', () => {
    expect(pickPages('zzqx wolframite', PAGES)).toEqual([]);
  });
});

describe('askExcerpt', () => {
  it('shows the answer with page and quote and the badge from inferenceSource', async () => {
    const m = model(ok);
    const { docAnswer, rejected } = await askExcerpt(input, m as never);
    expect(sourceLabel(docAnswer.origin)).toBe('On device');
    expect(rejected).toBeNull();
    expect(docAnswer).toMatchObject({ answer: QUOTE, origin: 'on_device', bytesSent: 0,
      citations: [{ docId: entry.id, url: entry.url, source: 'library', pdfPage: 14, quote: QUOTE }] });
    const prompt = m.generateContent.mock.calls[0][0];
    expect(prompt).toContain('=== Page 14 ===');
    expect(prompt).not.toContain('=== Page 30 ===');
  });

  it('counts bytes only when the cloud answered', async () => {
    const { docAnswer } = await askExcerpt(input, model(ok, 'in_cloud') as never);
    expect(sourceLabel(docAnswer.origin)).toBe('In the cloud');
    expect(docAnswer.bytesSent).toBeGreaterThan(0);
  });

  it.each([
    ['a miscounted page', { ...ok, pdfPage: pickPages(input.question, PAGES).find((p) => p !== 14) }],
    ['a page outside the excerpt', { ...ok, pdfPage: 30 }],
    ['a Markdown code fence', '```json\n' + JSON.stringify(ok) + '\n```'],
  ])('shows the quote on the excerpt page that holds it despite %s', async (_, answer) => {
    const { docAnswer, rejected } = await askExcerpt(input, model(answer) as never);
    expect(rejected).toBeNull();
    expect(docAnswer.citations[0]).toMatchObject({ pdfPage: 14, quote: QUOTE });
  });

  it.each([
    ['a quote from a page outside the excerpt', { ...ok, pdfPage: 1, quote: 'Synthetic demo document.' }],
    ['invented quote', { ...ok, quote: 'Reset the controller twice.' }],
    ['no quote', { ...ok, quote: null }],
    ['not found', { found: false, answer: '', pdfPage: null, quote: null }],
    ['not JSON', 'Check the fan.'],
  ])('shows Not found for %s', async (_, answer) => {
    const { docAnswer, rejected } = await askExcerpt(input, model(answer) as never);
    expect(rejected).not.toBeNull();
    expect(docAnswer.answer).toBe(NOT_FOUND);
    expect(docAnswer.citations).toEqual([]);
  });

  it('calls no model when no page shares a word', async () => {
    const m = model(ok);
    const { rejected } = await askExcerpt({ ...input, question: 'zzqx wolframite' }, m as never);
    expect(rejected).toMatch(/no page/);
    expect(m.generateContent).not.toHaveBeenCalled();
  });

  it('blocks a private question before the SDK can choose its cloud fallback', async () => {
    const m = model(ok, 'in_cloud');
    await expect(askExcerpt({ ...input, question: 'Check E-HP for tech@example.invalid' }, m as never)).rejects.toMatchObject({ reason: 'contact_data' });
    expect(m.generateContent).not.toHaveBeenCalled();
  });

  it('refuses a document of another model before any call', async () => {
    const m = model(ok);
    const { rejected } = await askExcerpt({ ...input, target: { ...input.target, model: 'AW-12' } }, m as never);
    expect(rejected).toMatch(/does not cover/);
    expect(m.generateContent).not.toHaveBeenCalled();
  });

  it('rejects an unknown inference source instead of guessing the badge', async () => {
    await expect(askExcerpt(input, model(ok, 'hybrid') as never)).rejects.toThrow(/inference source/);
  });
});
