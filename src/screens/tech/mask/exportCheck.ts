import type { ActiveCaseDraft } from '../../../domain';
import type { AiRun, LocalReview } from '../../../lib/contracts';
import { canEscalate, recheckMaskedExport } from '../../../lib/privacy/decide';
import { maskForCloud } from '../../../lib/privacy/payload';

/**
 * Masks the raw photo and reviews the result on the device. `blocked` means a privacy rule other
 * than the missing approval stops the export, so the caller must not store `image` as the export.
 */
export async function checkMaskedExport(
  draft: ActiveCaseDraft, review?: (image: Blob, note: string) => Promise<AiRun<LocalReview>>,
) {
  if (!draft.rawPhoto || !draft.review) throw new Error('Check the original photo before masking it.');
  const image = await maskForCloud(draft.rawPhoto, draft.masks);
  const result = await recheckMaskedExport(image, draft.card, review);
  // Approval belongs to the What leaves screen. All other shared privacy rules apply here.
  const blocked = canEscalate(result, null, { originalReview: draft.review }).reasons.some((r) => r.code !== 'not_approved');
  return { image, result, blocked };
}
