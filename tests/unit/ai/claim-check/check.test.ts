import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { checkClaim, evidenceNotes, parseAnswer, type ClaimCheckInput } from '../../../../src/ai/claim-check/check';
import { ClaimCheckSpec, parse, type Device, type DevicePack, type WarrantyClaim } from '../../../../src/domain';
import { InvalidModelOutputError } from '../../../../src/lib/contracts.validate';
import { splitPages, type WarrantyDocument } from '../../../../src/lib/cloud/warranty';

const example = JSON.parse(readFileSync('contracts/examples/case-3-industrial-pump-stop.json', 'utf8'));
const pages = splitPages(readFileSync('public/demo/warranty-hx.txt', 'utf8'));
const doc: WarrantyDocument = { pdf: new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), pages };

const SCORCH = 'Scorch marks on an impeller vane are evidence of thermal overload.';
const SEAL = 'A leaking mechanical seal is a covered defect.';

function input(over: { claim?: Partial<WarrantyClaim>; device?: Partial<Device>; pack?: Partial<DevicePack> } = {}): ClaimCheckInput {
  const claim: WarrantyClaim = { ...structuredClone(example.WarrantyClaim[0]), check: null, decision: null, ...over.claim };
  const pack: DevicePack = { ...example.DevicePack[0], ...over.pack };
  return {
    claim,
    device: { ...example.Device[0], ...over.device },
    pack,
    cards: [{ equipment: 'HX-850 pump', serialNumber: 'HX850-26-0186', symptom: 'Loss of flow, burning smell, scorch marks on impeller vane', workDone: 'Removed impeller', nextStep: null, severity: 'HIGH' }],
  };
}

const model = (answer: unknown, inferenceSource = 'in_cloud') => ({
  generateContent: vi.fn(async () => ({ response: { text: () => JSON.stringify(answer), inferenceSource } })),
}) as never;

describe('checkClaim', () => {
  it('marks a complete claim with an exclusion as complete and unjustified with the clause', async () => {
    const m = model({ suggestedStatus: 'unjustified', pdfPage: 3, quote: SCORCH, userActionOrExclusion: 'Thermal overload exclusion' });
    const { check, notes } = await checkClaim(input(), doc, m);
    expect(check).toMatchObject({
      complete: true, missing: [], suggestedStatus: 'unjustified', clause: { pdfPage: 3, quote: SCORCH },
      userActionOrExclusion: 'Thermal overload exclusion', origin: 'in_cloud',
    });
    expect(check.bytesSent).toBeGreaterThan(0);
    expect(notes).toEqual([]);
    expect(() => parse(ClaimCheckSpec, check)).not.toThrow();
  });

  it('turns a positive suggestion into needs_info when evidence is missing, and names the gap', async () => {
    const i = input({ claim: { failedPartKept: null } });
    i.claim.evidence.purchase_proof = { present: false, caseId: null, note: null };
    const { check, notes } = await checkClaim(i, doc, model({ suggestedStatus: 'accepted', pdfPage: 1, quote: SEAL, userActionOrExclusion: null }));
    expect(check.complete).toBe(false);
    expect(check.missing).toEqual(['failed_part_kept', 'purchase_proof']);
    expect(check.suggestedStatus).toBe('needs_info');
    expect(notes.map((n) => n.level)).toEqual(['missing', 'missing']);
  });

  it('flags a report close to the deadline as borderline without making it incomplete', async () => {
    const i = input({ claim: { failureAt: '2026-11-25T08:00:00Z', reportedAt: '2026-11-27T05:00:00Z' } });
    const { check, notes } = await checkClaim(i, doc, model({ suggestedStatus: 'accepted', pdfPage: 1, quote: SEAL, userActionOrExclusion: null }));
    expect(check).toMatchObject({ complete: true, suggestedStatus: 'accepted' });
    expect(notes).toEqual([{ level: 'borderline', evidence: 'reported_within_deadline', text: 'Reported 45.0 h after the failure; the limit is 48 h.' }]);
  });

  it('never suggests a positive outcome without the PDF and does not call the model', async () => {
    const { check, notes } = await checkClaim(input(), null, null);
    expect(check).toMatchObject({ complete: true, suggestedStatus: 'needs_info', clause: null, origin: 'manual', bytesSent: 0 });
    expect(notes.at(-1)?.level).toBe('blocked');
  });

  it('rejects an answer that did not come from the cloud', async () => {
    const m = model({ suggestedStatus: 'unjustified', pdfPage: 3, quote: SCORCH, userActionOrExclusion: 'x' }, 'on_device');
    await expect(checkClaim(input(), doc, m)).rejects.toBeInstanceOf(InvalidModelOutputError);
  });

  it('sends the approved card and the PDF, nothing from the device draft', async () => {
    const m = model({ suggestedStatus: 'needs_info', pdfPage: null, quote: null, userActionOrExclusion: null });
    await checkClaim(input(), doc, m);
    const parts = (m as unknown as { generateContent: ReturnType<typeof vi.fn> }).generateContent.mock.calls[0][0];
    expect(parts.map((p: { type: string }) => p.type)).toEqual(['text', 'text', 'inlineData']);
    expect(parts[2].inlineData.mimeType).toBe('application/pdf');
    expect(parts[1].text).toContain('HX850-26-0186');
    expect(parts[1].text).not.toContain('Industry Road');
  });
});

describe('evidenceNotes', () => {
  it.each([
    ['report after the deadline', { claim: { failureAt: '2026-11-20T08:00:00Z', reportedAt: '2026-11-27T08:00:00Z' } }, 'reported_within_deadline'],
    ['missing report time', { claim: { reportedAt: null } }, 'reported_within_deadline'],
    ['serial differs from the card', { device: { serialOnWarrantyCard: 'HX850-26-0999' } }, 'serial_matches_card'],
    ['serial outside the pack format', { device: { serialNumber: 'XX-1', serialOnWarrantyCard: 'XX-1' } }, 'serial_matches_card'],
    ['no commissioning record', { device: { commissioningRecord: false } }, 'commissioning_record'],
    ['service overdue', { device: { serviceHistory: [{ date: '2025-06-01', kind: 'commissioning' as const, visitId: null }] } }, 'service_in_time'],
  ])('catches %s even when the technician ticked the evidence', (_name, over, kind) => {
    const notes = evidenceNotes(input(over as never));
    expect(notes.filter((n) => n.level === 'missing').map((n) => n.evidence)).toEqual([kind]);
  });
});

describe('parseAnswer', () => {
  it.each([
    [{ suggestedStatus: 'unjustified', pdfPage: 3, quote: null, userActionOrExclusion: null }, 'must cite'],
    [{ suggestedStatus: 'accepted', pdfPage: 9, quote: SEAL, userActionOrExclusion: null }, 'outside'],
    [{ suggestedStatus: 'accepted', pdfPage: 2, quote: SEAL, userActionOrExclusion: null }, 'not on page 2'],
    [{ suggestedStatus: 'approved', pdfPage: 1, quote: SEAL, userActionOrExclusion: null }, 'not allowed'],
  ])('rejects %j', (answer, message) => {
    expect(() => parseAnswer(JSON.stringify(answer), pages)).toThrow(message);
  });

  it('rejects text that is not JSON', () => {
    expect(() => parseAnswer('covered', pages)).toThrow(InvalidModelOutputError);
  });
});
