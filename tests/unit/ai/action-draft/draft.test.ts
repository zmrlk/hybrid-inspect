import { describe, expect, it, vi } from 'vitest';
import example from '../../../../contracts/examples/case-2-espresso-fix-on-site.json';
import {
  DomainReferenceError, FieldActionSpec, InvalidTransitionError, checkDecision, parse, permissionsFor,
  type DevicePack, type DocLibraryEntry, type FieldAction, type ServiceDecision,
} from '../../../../src/domain';
import { InvalidModelOutputError } from '../../../../src/lib/contracts.validate';
import { splitPages } from '../../../../src/lib/cloud/warranty';
import { approveDraft, draftActions, draftId, type DraftDocument } from '../../../../src/ai/action-draft/draft';

const TEXT = `=== Page 1 ===
1.3 This manual applies to the Duo 2 only.
=== Page 2 ===
2.1 Group gaskets are wear parts and may be replaced by an authorized partner.
2.3 Safety first: Switch off and depressurize the boiler; Let the group cool down.
2.4 Procedure: Remove the shower screen; Pull the old gasket; Fit BRV-GSK-58; Refit the screen and run a test shot.
=== Page 3 ===
BRV-GSK-58   Group gasket 8.5 mm   Duo 2
Fault E-07: grinder blocked. Clear the burr chamber.`;

const entry = example.DocLibraryEntry[0] as DocLibraryEntry;
const pack = example.DevicePack[0] as DevicePack;
const doc: DraftDocument = { entry, pdf: new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), pages: splitPages(TEXT) };
const engineer = permissionsFor(['net_knowledge']);
const AT = '2026-11-27T20:00:00Z';

const proposal = (p: Record<string, unknown> = {}) => ({
  title: 'Replace group gasket', model: 'Duo 2', errorCode: null,
  steps: ['Remove the shower screen', 'Pull the old gasket', 'Fit BRV-GSK-58', 'Refit the screen and run a test shot'],
  safety: ['Switch off and depressurize the boiler'], requiredQualifications: [], minAuthorization: 'service',
  voidsWarranty: false, parts: [{ partNumber: 'BRV-GSK-58', qty: 1 }], pdfPage: 2,
  quote: 'Group gaskets are wear parts and may be replaced by an authorized partner.', ...p,
});

const fixOnSite = (fieldActionId: string) =>
  ({ kind: 'fix_on_site', fieldActionId, stopRuleIds: [], steps: [], docAnswer: { citations: [] } }) as unknown as ServiceDecision;

const fakeModel = (actions: unknown[], inferenceSource = 'in_cloud') => ({
  generateContent: vi.fn(async () => ({ response: { text: () => JSON.stringify({ actions }), inferenceSource } })),
}) as never;

const run = (actions: unknown[], existing: FieldAction[] = []) => draftActions(doc, pack, existing, engineer, fakeModel(actions), AT);

describe('draftActions', () => {
  it('turns a cited proposal into a contract-valid draft bound to the document version', async () => {
    const result = await run([proposal()]);
    expect(result.rejected).toEqual([]);
    expect(result.origin).toBe('in_cloud');
    expect(result.bytesSent).toBeGreaterThan(0);
    const [draft] = result.drafts;
    expect(parse(FieldActionSpec, draft.action)).toEqual(draft.action);
    expect(draft.action).toMatchObject({ status: 'ai_draft', approvedBy: null, draftedBy: { origin: 'in_cloud', at: AT } });
    expect(draft.action.source).toMatchObject({ docId: entry.id, url: entry.url, pdfPage: 2 });
    expect(draft.doc).toEqual({ id: entry.id, version: '2026-01', url: entry.url });
  });

  it('sends the prompt and the PDF only', async () => {
    const model = fakeModel([proposal()]);
    await draftActions(doc, pack, [], engineer, model, AT);
    const parts = (model as { generateContent: ReturnType<typeof vi.fn> }).generateContent.mock.calls[0][0];
    expect(parts.map((p: { type: string }) => p.type)).toEqual(['text', 'inlineData']);
    expect(parts[1].inlineData.mimeType).toBe('application/pdf');
  });

  it('keeps a draft out of the field catalogue until approved', async () => {
    const { drafts: [draft] } = await run([proposal()]);
    const decision = fixOnSite(draft.action.id);
    expect(() => checkDecision(decision, [draft.action], [])).toThrow(/not approved/);
  });

  it.each([
    ['a quote that is not in the PDF', { quote: 'Any authorized partner may regrind the burrs.' }, /quote is not on page 2/],
    ['a quote from another page', { pdfPage: 3 }, /quote is not on page 3/],
    ['a page outside the PDF', { pdfPage: 9 }, /outside 1-3/],
    ['a model the pack does not cover', { model: 'Duo 3' }, /model Duo 3/],
    ['a part not printed in the PDF', { parts: [{ partNumber: 'BRV-GSK-60', qty: 1 }] }, /part BRV-GSK-60/],
    ['a fault code not in the PDF', { errorCode: 'E-99' }, /error code E-99/],
    ['no steps', { steps: [] }, /no steps/],
  ])('blocks %s and keeps the rest', async (_, change, reason) => {
    const result = await run([proposal(change), proposal({ title: 'Clear the burr chamber', errorCode: 'E-07', parts: [], pdfPage: 3, quote: 'Fault E-07: grinder blocked.' })]);
    expect(result.rejected).toEqual([{ title: expect.any(String), reason: expect.stringMatching(reason) }]);
    expect(result.drafts.map((d) => d.errorCode)).toEqual(['E-07']);
  });

  it('accepts a quote with different spacing and dashes', async () => {
    const result = await run([proposal({ quote: 'Group  gaskets are wear parts and may be replaced\nby an authorized partner.' })]);
    expect(result.drafts).toHaveLength(1);
  });

  it('needs a new document to bring back a withdrawn action', async () => {
    const withdrawn = { ...example.FieldAction[0], status: 'withdrawn', withdrawnReason: 'Wrong gasket size' } as FieldAction;
    const blocked = await run([proposal({ title: 'replace  Group gasket' })], [withdrawn]);
    expect(blocked.drafts).toEqual([]);
    expect(blocked.rejected[0].reason).toMatch(/withdrawn; it needs a new document/);

    const newDoc: DraftDocument = { ...doc, entry: { ...entry, id: 'doc_bd2_manual_v2', version: '2026-11' } };
    const again = await draftActions(newDoc, pack, [withdrawn], engineer, fakeModel([proposal()]), AT);
    expect(again.drafts[0].doc).toMatchObject({ id: 'doc_bd2_manual_v2', version: '2026-11' });
  });

  it('rejects an answer that did not come from the cloud', async () => {
    await expect(draftActions(doc, pack, [], engineer, fakeModel([proposal()], 'on_device'), AT)).rejects.toBeInstanceOf(InvalidModelOutputError);
  });

  it('rejects an answer without an actions list', async () => {
    const model = { generateContent: vi.fn(async () => ({ response: { text: () => '{"steps":[]}', inferenceSource: 'in_cloud' } })) } as never;
    await expect(draftActions(doc, pack, [], engineer, model, AT)).rejects.toBeInstanceOf(InvalidModelOutputError);
  });

  it.each([
    ['a technician', () => draftActions(doc, pack, [], permissionsFor(['technician']), fakeModel([]), AT), /fieldaction.draft/],
    ['a retired document', () => draftActions({ ...doc, entry: { ...entry, status: 'retired' } }, pack, [], engineer, fakeModel([]), AT), /retired/],
    ['another manufacturer', () => draftActions(doc, { ...pack, manufacturer: 'Halvorn' }, [], engineer, fakeModel([]), AT), /not from Halvorn/],
  ])('refuses to draft for %s without calling the model', async (_, call, reason) => {
    await expect(call()).rejects.toThrow(reason);
  });
});

describe('approveDraft', () => {
  const draft = async () => (await run([proposal()])).drafts[0];

  it('lets the knowledge engineer release a draft backed by a verified library document', async () => {
    const approved = approveDraft(await draft(), [entry], entry.networkId, 'net_eng_01', engineer, AT);
    expect(approved).toMatchObject({ status: 'approved', approvedBy: { engineerId: 'net_eng_01', at: AT } });
    const decision = fixOnSite(approved.id);
    expect(() => checkDecision(decision, [approved], [])).not.toThrow();
  });

  it('refuses anyone without fieldaction.approve', async () => {
    const d = await draft();
    expect(() => approveDraft(d, [entry], entry.networkId, 'x', permissionsFor(['net_warranty']), AT)).toThrow(InvalidTransitionError);
  });

  it('refuses a draft whose document is not verified', async () => {
    const proposed = { ...entry, status: 'proposed', verifiedBy: null } as DocLibraryEntry;
    const d = await draft();
    expect(() => approveDraft(d, [proposed], entry.networkId, 'net_eng_01', engineer, AT)).toThrow(DomainReferenceError);
  });
});

describe('draft id', () => {
  it('keeps the audit event id of the longest document id within the 64-character contract id', () => {
    const longest = 'd'.repeat(63) + 'x';
    const id = draftId(longest, AT, 999);
    expect(`${id}__withdrawn`.length).toBeLessThanOrEqual(64);
    expect(`${id}__withdrawn`).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(draftId('d'.repeat(63) + 'y', AT, 999)).not.toBe(id);
    expect(draftId(longest, AT, 1)).not.toBe(id);
  });
});
