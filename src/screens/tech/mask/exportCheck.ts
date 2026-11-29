import { strings as s } from './strings';
import type { ActiveCaseDraft } from '../../../domain';
import type { AiRun, LocalReview } from '../../../lib/contracts';
import { canEscalate, recheckMaskedExport, reviewWithoutModel } from '../../../lib/privacy/decide';
import { maskForCloud } from '../../../lib/privacy/payload';

/**
 * Masks the raw photo and reviews the result on the device. `blocked` means a privacy rule other
 * than the missing approval stops the export, so the caller must not store `image` as the export.
 */
export async function checkMaskedExport(
  draft: ActiveCaseDraft, review?: (image: Blob, note: string) => Promise<AiRun<LocalReview>>, withoutModel = false,
) {
  if (!draft.rawPhoto || !draft.review) throw new Error(s.checkHint);
  const image = await maskForCloud(draft.rawPhoto, draft.masks);
  const result = await recheckMaskedExport(image, draft.card, withoutModel ? reviewWithoutModel(draft.review.photoCheck, draft.card) : review);
  // Approval belongs to the What leaves screen. All other shared privacy rules apply here. Without a model the
  // technician confirms the masks there, so the model-only rules wait for that confirmation.
  const deferred = new Set(withoutModel ? ['not_approved', 'not_a_model_check', 'personal_data'] : ['not_approved']);
  const blocked = canEscalate(result, null, { originalReview: draft.review }).reasons.some((r) => !deferred.has(r.code));
  return { image, result, blocked };
}
