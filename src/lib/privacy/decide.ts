import type { AiOrigin, AiRun, ApprovedPayload, LocalReview, PhotoCheck, ServiceCard } from '../contracts';
import { reviewLocally } from '../ai/local';
import { recheckInCloudWithConsent } from '../cloud/review';
import { isMaskedExport, maskCount, PAYLOAD_CARD_FIELDS } from './payload';

/** Outcome of re-running the local review on the masked export; failures are values, not exceptions. */
export type Recheck =
  | { ok: true; image: Blob; cardText: string; run: AiRun<LocalReview> }
  | { ok: false; image: Blob; cardText: string; error: unknown };

export type GateReasonCode =
  | 'not_masked' | 'recheck_failed' | 'not_a_model_check' | 'personal_data' | 'no_subject'
  | 'incomplete_card' | 'not_approved' | 'stale_recheck' | 'confirmation_without_mask' | 'not_confirmed'
  | 'no_original_review' | 'retake_photo' | 'cloud_recheck_without_consent' | 'confirmation_after_model_review';

export interface GateReason { code: GateReasonCode; message: string }
export interface GateDecision { allowed: boolean; reasons: GateReason[] }

const MESSAGES: Record<GateReasonCode, string> = {
  not_masked: 'Apply the mask first; only the exported image can be checked and sent.',
  recheck_failed: 'The on-device re-check of the exported image failed. Run it again.',
  not_a_model_check: 'The exported image has not been checked by a model.',
  personal_data: 'The re-check still reports possible personal data. Mask it and check again, or confirm the masks cover it.',
  no_subject: 'No pump or nameplate is visible, so there is nothing to send for warranty review.',
  incomplete_card: 'Add the equipment and the symptom to the card before sending.',
  not_approved: 'Approve the card before sending.',
  stale_recheck: 'The exported image or the card changed after the re-check. Check it again.',
  confirmation_without_mask: 'Draw at least one mask before confirming that personal data is covered.',
  not_confirmed: 'Confirm that the masks cover all personal data before sending.',
  no_original_review: 'Review the original photo first.',
  cloud_recheck_without_consent: 'A cloud re-check is accepted only when the photo was reviewed in the cloud with your consent.',
  retake_photo: 'Retake the photo. It is not sharp enough to check that the masks cover all personal data.',
  confirmation_after_model_review: 'A model reviewed this photo. Run the on-device check of the masked export again.',
};

// Fixture runs are allowed because the fixture gateway never reaches the cloud either.
const MODEL_ORIGINS: ReadonlySet<AiOrigin> = new Set(['on_device', 'in_cloud', 'demo_fixture']);

/** The card as text, to bind a re-check to the card that is later approved. */
export function cardAsText(card: ServiceCard): string {
  return PAYLOAD_CARD_FIELDS.filter((f) => card[f] !== null).map((f) => `${f}: ${card[f]}`).join('\n');
}

/**
 * Re-runs the review on the masked export (not the original photo) with an empty note, in the
 * masked mode where black rectangles are deliberate. The card
 * text is not given to the model: Gemini Nano then reports the nameplate data it repeats as
 * personal data. The card is covered by the first review of the note and by `findContactData`.
 * Never throws: a missing model, timeout or invalid JSON comes back as `ok: false`.
 */
export type Reviewer = (image: Blob, note: string) => Promise<AiRun<LocalReview>>;

/**
 * `cloud: true` (consent path, no local model) re-checks in the cloud under the consent given
 * for the original photo; `review` replaces the model, e.g. with the fixture gateway.
 */
export interface RecheckOptions { cloud?: boolean; review?: Reviewer }

/**
 * Stands in for the model when the device has none. Only code has looked at the photo: its sharpness
 * comes from the pixel measurement of the original, and personal data is assumed present, so the export
 * passes only as `technician_confirmed` with at least one mask (see {@link canEscalate}).
 */
export function reviewWithoutModel(photoCheck: PhotoCheck, card: ServiceCard): Reviewer {
  return async () => ({ origin: 'manual', ms: 0, data: { photoCheck, privacy: 'PERSONAL_DATA', findings: [], card } });
}

export async function recheckMaskedExport(
  maskedImage: Blob,
  card: ServiceCard,
  options: RecheckOptions | Reviewer = {},
): Promise<Recheck> {
  const { cloud = false, review } = typeof options === 'function' ? { review: options } : options;
  const run: Reviewer = review ?? (cloud ? (i) => recheckInCloudWithConsent(i) : (i, n) => reviewLocally(i, n, { masked: true }));
  const cardText = cardAsText(card);
  if (!isMaskedExport(maskedImage)) return { ok: false, image: maskedImage, cardText, error: new Error('not a masked export') };
  try {
    return { ok: true, image: maskedImage, cardText, run: await run(maskedImage, '') };
  } catch (error) {
    return { ok: false, image: maskedImage, cardText, error };
  }
}

/**
 * Fail-closed rule for opening the cloud. Needs the review of the original photo with
 * photoCheck OK: on a blurred photo a bad mask passed the masked re-check, and the mask edge
 * makes the export look sharper, so sharpness is judged on the original only; no technician
 * confirmation can override it. Also needs a successful model re-check of the very image
 * and card text in the approved payload that shows the equipment, and a card naming equipment
 * and symptom. The re-check must be clean (CLEAN, no findings at all) for `model_clean`; with
 * `technician_confirmed` a doubtful re-check is accepted only when no model reviewed the original
 * (`source: 'code_only'`), for an export with at least one mask and `technicianConfirmed: true`, set only
 * by the technician's confirmation click: a model's findings cannot be confirmed away. A missing serial
 * number does not block, because the warranty model answers that with INSUFFICIENT_EVIDENCE.
 */
export function canEscalate(
  recheck: Recheck | null | undefined,
  payload: ApprovedPayload | null | undefined,
  { technicianConfirmed = false, originalReview = null, originalOrigin }: {
    technicianConfirmed?: boolean;
    /** `source: 'code_only'` marks an original reviewed without a model; only then is a code-only re-check accepted. */
    originalReview?: (LocalReview & { source?: 'on_device' | 'code_only' }) | null;
    /** `origin` of the original photo's review; a cloud re-check needs a cloud review under consent. */
    originalOrigin?: AiOrigin;
  } = {},
): GateDecision {
  const codes: GateReasonCode[] = [];
  if (!originalReview) codes.push('no_original_review');
  else if (originalReview.photoCheck !== 'OK') codes.push('retake_photo');
  if (!recheck) codes.push('recheck_failed');
  else if (!isMaskedExport(recheck.image)) codes.push('not_masked');
  else if (!recheck.ok) codes.push('recheck_failed');
  else {
    const { origin, data } = recheck.run;
    // A code-only check (no model on the device) counts only when the technician confirms the masks.
    if (!MODEL_ORIGINS.has(origin) && !(origin === 'manual' && payload?.privacyCheck === 'technician_confirmed'
      && originalReview?.source === 'code_only')) {
      codes.push('not_a_model_check');
    }
    if (origin === 'in_cloud' && originalOrigin !== 'in_cloud') codes.push('cloud_recheck_without_consent');
    const modelClean = data.privacy === 'CLEAN' && data.findings.length === 0;
    if (payload?.privacyCheck === 'technician_confirmed') {
      if (originalReview && originalReview.source !== 'code_only') codes.push('confirmation_after_model_review');
      if (maskCount(recheck.image) === 0) codes.push('confirmation_without_mask');
      if (technicianConfirmed !== true) codes.push('not_confirmed');
    } else if (!modelClean) {
      codes.push('personal_data');
    }
    if (data.photoCheck === 'SUBJECT_NOT_VISIBLE') codes.push('no_subject');
  }
  if (!payload) codes.push('not_approved');
  else {
    if (!payload.card.equipment?.trim() || !payload.card.symptom?.trim()) codes.push('incomplete_card');
    if (recheck && (payload.image !== recheck.image || recheck.cardText !== cardAsText(payload.card))) codes.push('stale_recheck');
  }
  return { allowed: codes.length === 0, reasons: codes.map((code) => ({ code, message: MESSAGES[code] })) };
}
