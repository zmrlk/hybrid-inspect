import { describe, expect, it, vi } from 'vitest';
import type { AiOrigin, ApprovedPayload, LocalReview } from '../../../src/lib/contracts';
import { InvalidModelOutputError } from '../../../src/lib/contracts.validate';
import { FIXTURE_REVIEWS } from '../../../src/lib/gateway/fixture';

vi.mock('../../../src/lib/ai/local', () => ({ reviewLocally: vi.fn() }));
vi.mock('../../../src/lib/redaction/mask', () => ({
  applyMasks: vi.fn(async (image: Blob) => new Blob([await image.arrayBuffer()], { type: 'image/jpeg' })),
}));

const { buildApprovedPayload, maskCount, maskForCloud, resizedExport } = await import('../../../src/lib/privacy/payload');
const { canEscalate, cardAsText, recheckMaskedExport, reviewWithoutModel } = await import('../../../src/lib/privacy/decide');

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

// Most cases start from a sharp original photo; the photo-quality cases pass their own review.
const gate = (...[recheck, payload, options]: Parameters<typeof canEscalate>) =>
  canEscalate(recheck, payload, { originalReview: clean, ...options });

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

// The technician confirmation exists only on the code-only path: no model reviewed the original.
const codeOnlyOriginal = { ...clean, privacy: 'PERSONAL_DATA' as const, findings: [], source: 'code_only' as const };

async function confirmedSetup(boxes: { x: number; y: number; width: number; height: number }[]) {
  const image = await maskForCloud(photo, boxes);
  const recheck = await recheckMaskedExport(image, clean.card, reviewWithoutModel('OK', clean.card));
  const payload = await buildApprovedPayload(clean.card, image, new Date(), 'technician_confirmed');
  return { recheck, payload };
}

describe('technician confirmation', () => {
  const box = { x: 10, y: 10, width: 20, height: 20 };
  const confirmGate = (...[recheck, payload, options]: Parameters<typeof canEscalate>) =>
    canEscalate(recheck, payload, { originalReview: codeOnlyOriginal, ...options });

  it('rejects the confirmation without the click', async () => {
    const { recheck, payload } = await confirmedSetup([box]);
    expect(codes(confirmGate(recheck, payload))).toEqual(['not_confirmed']);
  });

  it('rejects the confirmation after a model re-check still reports personal data', async () => {
    const image = await maskForCloud(photo, [box]);
    const recheck = await recheckMaskedExport(image, clean.card, reviewer(FIXTURE_REVIEWS.badge));
    const payload = await buildApprovedPayload(clean.card, image, new Date(), 'technician_confirmed');
    const d = gate(recheck, payload, { technicianConfirmed: true });
    expect(d.allowed).toBe(false);
    expect(codes(d)).toEqual(['confirmation_after_model_review']);
  });

  it('rejects the confirmation for an export without any mask', async () => {
    const { recheck, payload } = await confirmedSetup([]);
    expect(codes(confirmGate(recheck, payload, { technicianConfirmed: true }))).toEqual(['confirmation_without_mask']);
  });

  it('does not count empty boxes as masks', async () => {
    const { recheck, payload } = await confirmedSetup([{ x: 5, y: 5, width: 0, height: 10 }]);
    expect(codes(confirmGate(recheck, payload, { technicianConfirmed: true }))).toEqual(['confirmation_without_mask']);
  });

  it('ignores a confirmation click on a model_clean payload with a doubtful re-check', async () => {
    const { recheck, payload } = await setup(FIXTURE_REVIEWS.badge);
    expect(payload.privacyCheck).toBe('model_clean');
    expect(codes(gate(recheck, payload, { technicianConfirmed: true }))).toEqual(['personal_data']);
  });
});

describe('cloud re-check on the consent path', () => {
  it('accepts a clean cloud re-check when the original was reviewed in the cloud', async () => {
    const { recheck, payload } = await setup(clean, 'in_cloud');
    expect(canEscalate(recheck, payload, { originalReview: clean, originalOrigin: 'in_cloud' })).toEqual({ allowed: true, reasons: [] });
  });

  it('rejects a cloud re-check when the original was reviewed on the device', async () => {
    const { recheck, payload } = await setup(clean, 'in_cloud');
    expect(codes(canEscalate(recheck, payload, { originalReview: clean, originalOrigin: 'on_device' }))).toEqual(['cloud_recheck_without_consent']);
  });

  it('keeps the same privacy rule for a cloud re-check', async () => {
    const { recheck, payload } = await setup(FIXTURE_REVIEWS.badge, 'in_cloud');
    expect(codes(canEscalate(recheck, payload, { originalReview: clean, originalOrigin: 'in_cloud' }))).toEqual(['personal_data']);
  });

  it('turns a refused cloud re-check (no consent) into a closed result', async () => {
    const image = await maskForCloud(photo, [{ x: 1, y: 1, width: 2, height: 2 }]);
    const recheck = await recheckMaskedExport(image, clean.card, { cloud: true });
    expect(recheck).toMatchObject({ ok: false });
  });

  it('still lets the fixture gateway replace the model', async () => {
    const image = await maskForCloud(photo, []);
    const review = reviewer(clean, 'demo_fixture');
    await recheckMaskedExport(image, clean.card, { review });
    expect(review).toHaveBeenCalledWith(image, '');
  });
});

describe('photo quality of the original', () => {
  const box = { x: 10, y: 10, width: 20, height: 20 };

  it('stays closed without a review of the original photo', async () => {
    const { recheck, payload } = await setup();
    expect(codes(canEscalate(recheck, payload))).toEqual(['no_original_review']);
  });

  it('asks for a retake when the original is blurry, even after a clean re-check', async () => {
    const { recheck, payload } = await setup();
    const d = canEscalate(recheck, payload, { originalReview: FIXTURE_REVIEWS.blurry });
    expect(codes(d)).toEqual(['retake_photo']);
    expect(d.reasons[0].message).toMatch(/^Retake the photo\./);
  });

  it('keeps a blurry photo blocked with a proper mask and the technician confirmation', async () => {
    const { recheck, payload } = await confirmedSetup([box]);
    const d = canEscalate(recheck, payload, { technicianConfirmed: true, originalReview: { ...codeOnlyOriginal, photoCheck: 'BLURRY' } });
    expect(d.allowed).toBe(false);
    expect(codes(d)).toEqual(['retake_photo']);
  });

  it('runs the re-check in masked mode by default', async () => {
    const { reviewLocally } = await import('../../../src/lib/ai/local');
    const spy = vi.mocked(reviewLocally);
    spy.mockResolvedValueOnce({ data: clean, origin: 'on_device', ms: 1 });
    const image = await maskForCloud(photo, [box]);
    await recheckMaskedExport(image, clean.card);
    expect(spy).toHaveBeenCalledWith(image, '', { masked: true });
  });
});

describe('canEscalate', () => {
  it('opens for a clean on-device re-check of the approved export', async () => {
    const { recheck, payload } = await setup();
    expect(gate(recheck, payload)).toEqual({ allowed: true, reasons: [] });
  });

  it('opens without a serial number, which the warranty model reports as missing evidence', async () => {
    const { image, recheck } = await setup();
    const payload = await buildApprovedPayload({ ...clean.card, serialNumber: null }, image);
    const again = await recheckMaskedExport(image, payload.card, reviewer(clean));
    expect(gate(recheck, payload).allowed).toBe(false);
    expect(gate(again, payload).allowed).toBe(true);
  });

  it('stays closed when a second check still finds personal data, and says why', async () => {
    const { recheck, payload } = await setup(FIXTURE_REVIEWS.badge);
    const d = gate(recheck, payload);
    expect(d.allowed).toBe(false);
    expect(codes(d)).toEqual(['personal_data']);
    expect(d.reasons[0].message).toMatch(/personal data/);
  });

  it('stays closed for CLEAN with a personal finding, an inconsistent answer', async () => {
    const { recheck, payload } = await setup({ ...clean, findings: FIXTURE_REVIEWS.badge.findings });
    expect(codes(gate(recheck, payload))).toEqual(['personal_data']);
  });

  it('stays closed for CLEAN with only `other` findings unless the technician confirms', async () => {
    const { recheck, payload } = await setup({ ...clean, findings: [{ kind: 'other', description: 'Nameplate showing Model HX-850', cell: 'center' }] });
    expect(codes(gate(recheck, payload))).toEqual(['personal_data']);
  });

  it('stays closed for PERSONAL_DATA even when every finding is `other`', async () => {
    const { recheck, payload } = await setup({ ...clean, privacy: 'PERSONAL_DATA', findings: [{ kind: 'other', description: 'x', cell: null }] });
    expect(codes(gate(recheck, payload))).toEqual(['personal_data']);
  });

  it.each([
    ['no re-check', null],
    ['a failed re-check', 'failed'],
  ])('stays closed with %s', async (_, kind) => {
    const { image, payload } = await setup();
    const recheck = kind === null ? null : { ok: false as const, image, cardText: cardAsText(payload.card), error: new Error('timeout') };
    expect(codes(gate(recheck, payload))).toEqual(['recheck_failed']);
  });

  it('stays closed for a manual review that no model made', async () => {
    const { recheck, payload } = await setup(clean, 'manual');
    expect(codes(gate(recheck, payload))).toEqual(['not_a_model_check']);
  });

  it('stays closed when no pump is visible', async () => {
    const { recheck, payload } = await setup({ ...clean, photoCheck: 'SUBJECT_NOT_VISIBLE' });
    expect(codes(gate(recheck, payload))).toEqual(['no_subject']);
  });

  it('stays closed without approval', async () => {
    const { recheck } = await setup();
    expect(codes(gate(recheck, null))).toEqual(['not_approved']);
  });

  it('stays closed when the card lacks equipment or symptom', async () => {
    const { image } = await setup();
    const payload = await buildApprovedPayload({ ...clean.card, symptom: ' ' }, image);
    const recheck = await recheckMaskedExport(image, payload.card, reviewer(clean));
    expect(codes(gate(recheck, payload))).toEqual(['incomplete_card']);
  });

  it('stays closed when the approved image is not the one re-checked', async () => {
    const { recheck } = await setup();
    const other = await maskForCloud(photo, []);
    const payload = await buildApprovedPayload(clean.card, other);
    expect(codes(gate(recheck, payload))).toEqual(['stale_recheck']);
  });

  it('stays closed when the approved card is not the one re-checked', async () => {
    const { image, recheck } = await setup();
    const payload = await buildApprovedPayload({ ...clean.card, workDone: 'Customer Synthetic Person signed off' }, image);
    expect(codes(gate(recheck, payload))).toEqual(['stale_recheck']);
  });

  it('stays closed for a re-check of an unmasked image', async () => {
    const { payload } = await setup();
    const forged = { ok: true as const, image: photo, cardText: '', run: { data: clean, origin: 'on_device' as const, ms: 1 } };
    expect(codes(gate(forged, payload as ApprovedPayload))).toContain('not_masked');
  });
});

describe('no on-device model', () => {
  async function withoutModel(boxes: { x: number; y: number; width: number; height: number }[], privacyCheck: 'model_clean' | 'technician_confirmed') {
    const image = await maskForCloud(photo, boxes);
    const recheck = await recheckMaskedExport(image, clean.card, reviewWithoutModel('OK', clean.card));
    const payload = await buildApprovedPayload(clean.card, image, new Date(), privacyCheck);
    return { recheck, payload };
  }
  const mask = [{ x: 0, y: 0, width: 1, height: 1 }];
  const codeOnly = { ...clean, privacy: 'PERSONAL_DATA' as const, findings: [], source: 'code_only' as const };
  const noModelGate = (...[recheck, payload, options]: Parameters<typeof canEscalate>) =>
    canEscalate(recheck, payload, { originalReview: codeOnly, ...options });

  it('assumes personal data, so a code-only check never passes as model_clean', async () => {
    const { recheck, payload } = await withoutModel(mask, 'model_clean');
    expect(recheck).toMatchObject({ ok: true, run: { origin: 'manual', data: { privacy: 'PERSONAL_DATA' } } });
    expect(codes(noModelGate(recheck, payload))).toEqual(['not_a_model_check', 'personal_data']);
  });

  it('passes for a code-only original with the technician confirmation and at least one mask', async () => {
    const confirmed = await withoutModel(mask, 'technician_confirmed');
    expect(noModelGate(confirmed.recheck, confirmed.payload, { technicianConfirmed: true }).allowed).toBe(true);
    expect(codes(noModelGate(confirmed.recheck, confirmed.payload))).toEqual(['not_confirmed']);
    const unmasked = await withoutModel([], 'technician_confirmed');
    expect(codes(noModelGate(unmasked.recheck, unmasked.payload, { technicianConfirmed: true }))).toEqual(['confirmation_without_mask']);
  });

  it('refuses a code-only re-check when a model reviewed the original, with or without findings', async () => {
    const { recheck, payload } = await withoutModel(mask, 'technician_confirmed');
    const modelClean = { ...clean, source: 'on_device' as const };
    const modelFindings = { ...FIXTURE_REVIEWS.badge, source: 'on_device' as const };
    const savedBeforeSource = { ...FIXTURE_REVIEWS.badge };
    for (const originalReview of [modelClean, modelFindings, savedBeforeSource]) {
      expect(codes(canEscalate(recheck, payload, { originalReview, technicianConfirmed: true }))).toContain('not_a_model_check');
    }
  });

  it('keeps the blurry-original rule: the pixel check result still blocks', async () => {
    const { recheck, payload } = await withoutModel(mask, 'technician_confirmed');
    const blurry = { ...codeOnly, photoCheck: 'BLURRY' as const };
    expect(codes(canEscalate(recheck, payload, { originalReview: blurry, technicianConfirmed: true }))).toEqual(['retake_photo']);
  });

  it('a resized export keeps the mask count of the export it came from', async () => {
    const image = await maskForCloud(photo, [...mask, ...mask]);
    expect(maskCount(await resizedExport(image, photo))).toBe(2);
  });
});
