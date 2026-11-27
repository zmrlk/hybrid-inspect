import { describe, expect, it, vi } from 'vitest';
import type { AiOrigin, ApprovedPayload, LocalReview } from '../../../src/lib/contracts';
import { InvalidModelOutputError } from '../../../src/lib/contracts.validate';
import { FIXTURE_REVIEWS } from '../../../src/lib/gateway/fixture';

vi.mock('../../../src/lib/redaction/mask', () => ({
  applyMasks: vi.fn(async (image: Blob) => new Blob([await image.arrayBuffer()], { type: 'image/jpeg' })),
}));

const { buildApprovedPayload, maskForCloud } = await import('../../../src/lib/privacy/payload');
const { canEscalate, cardAsText, recheckMaskedExport } = await import('../../../src/lib/privacy/decide');

const photo = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
const clean = FIXTURE_REVIEWS.clean;
const reviewer = (data: LocalReview, origin: AiOrigin = 'on_device') => vi.fn(async () => ({ data, origin, ms: 12 }));

async function setup(review: LocalReview = clean, origin: AiOrigin = 'on_device') {
  const image = await maskForCloud(photo, [{ x: 0, y: 0, width: 1, height: 1 }]);
  const recheck = await recheckMaskedExport(image, clean.card, reviewer(review, origin));
  const payload = await buildApprovedPayload(clean.card, image);
  return { image, recheck, payload };
}

const codes = (d: { reasons: { code: string }[] }) => d.reasons.map((r) => r.code);

describe('recheckMaskedExport', () => {
  it('reviews only the masked export, without the note or the card text', async () => {
    const image = await maskForCloud(photo, []);
    const review = reviewer(clean);
    const recheck = await recheckMaskedExport(image, clean.card, review);
    expect(review).toHaveBeenCalledWith(image, '');
    expect(recheck.cardText).toContain(`serialNumber: ${clean.card.serialNumber}`);
  });

  it('refuses the original photo without calling the model', async () => {
    const review = reviewer(clean);
    expect(await recheckMaskedExport(photo, clean.card, review)).toMatchObject({ ok: false });
    expect(review).not.toHaveBeenCalled();
  });

  it('turns a model error into a closed result', async () => {
    const image = await maskForCloud(photo, []);
    const failing = vi.fn(async () => { throw new InvalidModelOutputError('bad JSON', '{'); });
    expect(await recheckMaskedExport(image, clean.card, failing)).toMatchObject({ ok: false });
  });
});

describe('canEscalate', () => {
  it('opens for a clean on-device re-check of the approved export', async () => {
    const { recheck, payload } = await setup();
    expect(canEscalate(recheck, payload)).toEqual({ allowed: true, reasons: [] });
  });

  it('opens without a serial number, which the warranty model reports as missing evidence', async () => {
    const { image, recheck } = await setup();
    const payload = await buildApprovedPayload({ ...clean.card, serialNumber: null }, image);
    const again = await recheckMaskedExport(image, payload.card, reviewer(clean));
    expect(canEscalate(recheck, payload).allowed).toBe(false);
    expect(canEscalate(again, payload).allowed).toBe(true);
  });

  it('stays closed when a second check still finds personal data, and says why', async () => {
    const { recheck, payload } = await setup(FIXTURE_REVIEWS.badge);
    const d = canEscalate(recheck, payload);
    expect(d.allowed).toBe(false);
    expect(codes(d)).toEqual(['personal_data']);
    expect(d.reasons[0].message).toMatch(/Personal data/);
  });

  it('stays closed for CLEAN with a personal finding, an inconsistent answer', async () => {
    const { recheck, payload } = await setup({ ...clean, findings: FIXTURE_REVIEWS.badge.findings });
    expect(codes(canEscalate(recheck, payload))).toEqual(['personal_data']);
  });

  it('opens for CLEAN with only `other` findings, as Nano lists nameplate text', async () => {
    const { recheck, payload } = await setup({ ...clean, findings: [{ kind: 'other', description: 'Nameplate showing Model HX-850', cell: 'center' }] });
    expect(canEscalate(recheck, payload).allowed).toBe(true);
  });

  it('stays closed for PERSONAL_DATA even when every finding is `other`', async () => {
    const { recheck, payload } = await setup({ ...clean, privacy: 'PERSONAL_DATA', findings: [{ kind: 'other', description: 'x', cell: null }] });
    expect(codes(canEscalate(recheck, payload))).toEqual(['personal_data']);
  });

  it.each([
    ['no re-check', null],
    ['a failed re-check', 'failed'],
  ])('stays closed with %s', async (_, kind) => {
    const { image, payload } = await setup();
    const recheck = kind === null ? null : { ok: false as const, image, cardText: cardAsText(payload.card), error: new Error('timeout') };
    expect(codes(canEscalate(recheck, payload))).toEqual(['recheck_failed']);
  });

  it('stays closed for a manual review that no model made', async () => {
    const { recheck, payload } = await setup(clean, 'manual');
    expect(codes(canEscalate(recheck, payload))).toEqual(['not_a_model_check']);
  });

  it('stays closed when no pump is visible', async () => {
    const { recheck, payload } = await setup({ ...clean, photoCheck: 'SUBJECT_NOT_VISIBLE' });
    expect(codes(canEscalate(recheck, payload))).toEqual(['no_subject']);
  });

  it('stays closed without approval', async () => {
    const { recheck } = await setup();
    expect(codes(canEscalate(recheck, null))).toEqual(['not_approved']);
  });

  it('stays closed when the card lacks equipment or symptom', async () => {
    const { image } = await setup();
    const payload = await buildApprovedPayload({ ...clean.card, symptom: ' ' }, image);
    const recheck = await recheckMaskedExport(image, payload.card, reviewer(clean));
    expect(codes(canEscalate(recheck, payload))).toEqual(['incomplete_card']);
  });

  it('stays closed when the approved image is not the one re-checked', async () => {
    const { recheck } = await setup();
    const other = await maskForCloud(photo, []);
    const payload = await buildApprovedPayload(clean.card, other);
    expect(codes(canEscalate(recheck, payload))).toEqual(['stale_recheck']);
  });

  it('stays closed when the approved card is not the one re-checked', async () => {
    const { image, recheck } = await setup();
    const payload = await buildApprovedPayload({ ...clean.card, workDone: 'Customer Synthetic Person signed off' }, image);
    expect(codes(canEscalate(recheck, payload))).toEqual(['stale_recheck']);
  });

  it('stays closed for a re-check of an unmasked image', async () => {
    const { payload } = await setup();
    const forged = { ok: true as const, image: photo, cardText: '', run: { data: clean, origin: 'on_device' as const, ms: 1 } };
    expect(codes(canEscalate(forged, payload as ApprovedPayload))).toContain('not_masked');
  });
});
