import { describe, expect, it, vi } from 'vitest';
import { AIError, AIErrorCode, type GroundingMetadata } from 'firebase/ai';
import { findOfficialDocs, parseProposals, SEARCH_UNAVAILABLE, type Proposer } from '../../../../src/ai/find-docs/find';
import { sourceRejection, verifyDoc, type DocTarget } from '../../../../src/domain/docs/library';
import type { DocLibraryEntry } from '../../../../src/domain/records';
import { InvalidModelOutputError } from '../../../../src/lib/contracts.validate';

const target: DocTarget = { networkId: 'net-1', manufacturer: 'Acme Thermal', model: 'AT-200' };
const proposer: Proposer = { role: 'technician', id: 'tech-1' };
const AT = '2026-11-27T18:00:00.000Z';
const SUGGESTIONS = '<div class="container">Acme AT-200 manual</div>';

const meta = (hosts: string[], suggestions: string | null = SUGGESTIONS): GroundingMetadata => ({
  searchEntryPoint: suggestions === null ? undefined : { renderedContent: suggestions },
  groundingChunks: hosts.map((h) => ({ web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/x', title: h } })),
});

const ANSWER = [
  'manual\ten\tAT-200 Installation and Service Manual\thttps://www.acme-thermal.example/docs/at-200-manual.pdf',
  'error_codes\tde\tAT-200 Fehlercodes\thttps://support.acme-thermal.example/at-200/codes',
  'manual\ten\tAT-200 manual mirror\thttps://manualsdump.example/acme/at-200.pdf',
].join('\n');

const fakeModel = (text: string, groundingMetadata?: GroundingMetadata, inferenceSource = 'in_cloud') => ({
  generateContent: vi.fn(async () => ({
    response: { text: () => text, inferenceSource, candidates: [{ groundingMetadata }] },
  })),
});

describe('parseProposals', () => {
  it('keeps only grounded lines as proposed web_search entries', () => {
    const out = parseProposals(ANSWER, meta(['acme-thermal.example']), target, proposer, AT);
    expect(out.map((d) => d.url)).toEqual([
      'https://www.acme-thermal.example/docs/at-200-manual.pdf',
      'https://support.acme-thermal.example/at-200/codes',
    ]);
    for (const d of out) {
      expect(d).toMatchObject({ source: 'web_search', status: 'proposed', verifiedBy: null, models: ['AT-200'], proposedBy: { ...proposer, at: AT } });
      expect(d.id).toMatch(/^web-[0-9a-f]{8}$/);
      expect(sourceRejection(d, target)).toMatch(/web_search/);
    }
    expect(out[1]).toMatchObject({ kind: 'error_codes', language: 'de' });
  });

  it('returns nothing without the search entry point or grounding chunks', () => {
    expect(parseProposals(ANSWER, undefined, target, proposer, AT)).toEqual([]);
    expect(parseProposals(ANSWER, meta(['acme-thermal.example'], null), target, proposer, AT)).toEqual([]);
    expect(parseProposals(ANSWER, meta([]), target, proposer, AT)).toEqual([]);
  });

  it('rejects NONE, unknown kinds, bad languages, non-http URLs and duplicates', () => {
    const text = [
      'NONE',
      'brochure\ten\tFlyer\thttps://acme-thermal.example/flyer.pdf',
      'manual\tenglish\tManual\thttps://acme-thermal.example/a.pdf',
      'manual\ten\tManual\tjavascript:alert(1)',
      'manual\ten\tManual\thttps://acme-thermal.example/a.pdf',
      'manual\ten\tManual again\thttps://acme-thermal.example/a.pdf',
    ].join('\n');
    expect(parseProposals(text, meta(['acme-thermal.example']), target, proposer, AT).map((d) => d.title)).toEqual(['Manual']);
  });

  it('gives the same id to the same find and a verified entry passes the library check', () => {
    const [a] = parseProposals(ANSWER, meta(['acme-thermal.example']), target, proposer, AT);
    const [b] = parseProposals(ANSWER, meta(['acme-thermal.example']), target, proposer, '2026-11-28T08:00:00.000Z');
    expect(a.id).toBe(b.id);
    const verified = verifyDoc(a, 'know-1', ['library.verify'], AT);
    expect(sourceRejection(verified, target)).toBeNull();
  });
});

describe('findOfficialDocs', () => {
  it('sends only manufacturer and model, returns proposals with the suggestions snippet', async () => {
    const model = fakeModel(ANSWER, meta(['acme-thermal.example']));
    const run = await findOfficialDocs(target, [], model as never, proposer, () => AT);
    expect(run.origin).toBe('in_cloud');
    expect(run.data.outsideLibrary).toBe(true);
    expect(run.data.proposals).toHaveLength(2);
    expect(run.data.searchSuggestionsHtml).toBe(SUGGESTIONS);
    expect(run.bytesSent).toBeGreaterThan(0);
    const [request] = model.generateContent.mock.calls[0] as unknown as [string];
    expect(typeof request).toBe('string');
    expect(request).toContain('"Acme Thermal"');
    expect(request).toContain('"AT-200"');
  });

  it('returns an empty result for a fictional brand', async () => {
    const run = await findOfficialDocs({ ...target, manufacturer: 'Halvorn' }, [], fakeModel('NONE', meta([])) as never, proposer, () => AT);
    expect(run.data).toEqual({ outsideLibrary: true, library: [], proposals: [], searchSuggestionsHtml: null, searchNotice: null });
  });

  it('skips the search when the library already covers the model', async () => {
    const entry: DocLibraryEntry = {
      id: 'doc-1', networkId: 'net-1', manufacturer: 'Acme Thermal', models: ['AT-200'], kind: 'manual', title: 'Manual',
      url: 'https://acme-thermal.example/m.pdf', language: 'en', version: '1', source: 'library', status: 'verified',
      proposedBy: { role: 'net_knowledge', id: 'k', at: AT }, verifiedBy: { id: 'k', at: AT }, pages: 10,
    };
    const model = fakeModel(ANSWER, meta(['acme-thermal.example']));
    const run = await findOfficialDocs(target, [entry], model as never, proposer);
    expect(model.generateContent).not.toHaveBeenCalled();
    expect(run.data).toMatchObject({ outsideLibrary: false, library: [entry], proposals: [] });
  });

  it('says the search is unavailable when the project has no grounding quota', async () => {
    const quota = new AIError(AIErrorCode.FETCH_ERROR, 'You exceeded your current quota', { status: 429 });
    const run = await findOfficialDocs(target, [], { generateContent: vi.fn(async () => { throw quota; }) } as never, proposer);
    expect(run.origin).toBe('manual');
    expect(run.data).toEqual({ outsideLibrary: true, library: [], proposals: [], searchSuggestionsHtml: null, searchNotice: SEARCH_UNAVAILABLE });
  });

  it('rethrows other cloud errors', async () => {
    const denied = new AIError(AIErrorCode.FETCH_ERROR, 'App Check token invalid', { status: 403 });
    await expect(findOfficialDocs(target, [], { generateContent: vi.fn(async () => { throw denied; }) } as never, proposer)).rejects.toBe(denied);
  });

  it('rejects an answer that did not come from the cloud', async () => {
    await expect(findOfficialDocs(target, [], fakeModel(ANSWER, meta(['acme-thermal.example']), 'on_device') as never, proposer))
      .rejects.toBeInstanceOf(InvalidModelOutputError);
  });
});
