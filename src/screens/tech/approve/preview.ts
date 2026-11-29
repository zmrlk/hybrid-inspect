import { strings as s, gateMessage } from './strings';
import {
  CASE_IMAGE_MAX_BYTES, CASE_IMAGE_MAX_SIDE, SiteContactSpec, checkCaseImage, parse, toSharedCase,
  type ActiveCaseDraft, type CaseImage, type SharedCase, type SiteContact,
} from '../../../domain';
import { downscale } from '../../../lib/ai/local';
import type { AiRun, LocalReview } from '../../../lib/contracts';
import { materialHash } from '../../../lib/drafts/activeCaseDraft';
import { canEscalate, recheckMaskedExport, reviewWithoutModel } from '../../../lib/privacy/decide';
import { buildApprovedPayload, contactKinds, maskCount, maskForCloud, resizedExport } from '../../../lib/privacy/payload';

async function sha256(bytes: BufferSource): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
}

const textHash = (value: unknown) => sha256(new TextEncoder().encode(JSON.stringify(value)));

/** Private revision, including material that must never be part of the shared version. */
export async function draftRevision(draft: ActiveCaseDraft): Promise<string> {
  return textHash([await materialHash(draft), draft.id, draft.visitId, draft.workOrderId, draft.deviceId, draft.startedAt, draft.updatedAt]);
}

async function finalImage(masked: Blob) {
  const bitmap = await createImageBitmap(masked);
  const longest = Math.max(bitmap.width, bitmap.height);
  bitmap.close();
  let side = Math.min(CASE_IMAGE_MAX_SIDE, longest);
  let image = masked;
  if (side === longest && image.size > CASE_IMAGE_MAX_BYTES) side = Math.max(1, Math.floor(side * 0.75));
  while (side < longest) {
    // Resize only the already masked pixels. The final encoding is checked and previewed as-is.
    image = await resizedExport(masked, await downscale(masked, side));
    if (image.size <= CASE_IMAGE_MAX_BYTES) break;
    side = Math.max(1, Math.floor(side * 0.75));
  }
  const final = await createImageBitmap(image);
  const size = { width: final.width, height: final.height };
  final.close();
  return { image, ...size };
}

export class MaskReviewError extends Error {}
export class PrivateNoteError extends Error {}

/**
 * `confirmedWithoutModel`: the device has no on-device model and the technician confirmed that the masks
 * cover all personal data. Only code then checks the export (re-encoded JPEG without metadata, masks drawn),
 * and the payload is marked `technician_confirmed`.
 */
export async function preparePreview(
  draft: ActiveCaseDraft, deviceModel: string, review?: (image: Blob, note: string) => Promise<AiRun<LocalReview>>,
  confirmedWithoutModel = false, customerNames: readonly string[] = [], decision: SharedCase['decision'] = null,
  deviceId = draft.deviceId,
) {
  if (!draft.rawPhoto || !draft.maskedExport || draft.review?.photoCheck !== 'OK') {
    throw new MaskReviewError(s.checkOriginal);
  }
  // The original note stays local. A name in it may be retained when the exported card is clean.
  if (contactKinds(draft.note).some(kind => kind !== 'name') || draft.review.findings.some(f => f.cell === null)) {
    throw new PrivateNoteError(s.privateNote);
  }
  if (Boolean(draft.workOrderId) !== Boolean(draft.visitId) || !deviceId) {
    throw new Error(s.selectDevice);
  }
  const masked = await maskForCloud(draft.rawPhoto, draft.masks);
  if (await sha256(await masked.arrayBuffer()) !== await sha256(await draft.maskedExport.arrayBuffer())) {
    throw new MaskReviewError(s.maskChanged);
  }
  const { image, width, height } = await finalImage(masked);
  // The no-model path is only for a draft that no model has reviewed: a model's review must be followed by a
  // model re-check, not confirmed away.
  if (confirmedWithoutModel && draft.review.source !== 'code_only') {
    throw new Error(s.repeatModelCheck);
  }
  const names = draft.site?.contactName ? [...customerNames, draft.site.contactName] : customerNames;
  const approved = await buildApprovedPayload(draft.card, image, new Date(), confirmedWithoutModel ? 'technician_confirmed' : 'model_clean', names);
  const recheck = await recheckMaskedExport(image, approved.card,
    confirmedWithoutModel ? reviewWithoutModel(draft.review.photoCheck, approved.card) : review);
  const gate = canEscalate(recheck, approved, { originalReview: draft.review, technicianConfirmed: confirmedWithoutModel });
  if (!gate.allowed || !recheck.ok) {
    const message = gate.reasons.map(r => r.code === 'confirmation_after_model_review' ? s.repeatModelCheck : gateMessage(r.code)).join(' ');
    if (gate.reasons.some(r => ['personal_data', 'not_confirmed', 'retake_photo'].includes(r.code))) throw new MaskReviewError(message);
    throw new Error(message);
  }
  const findingsByKind: SharedCase['privacyStats']['findingsByKind'] = {};
  for (const { kind } of draft.review.findings) findingsByKind[kind] = (findingsByKind[kind] ?? 0) + 1;
  return {
    caseId: draft.id, visitId: draft.visitId, workOrderId: draft.workOrderId, deviceId,
    deviceModel, approved, decision, origin: recheck.run.origin, width, height, masks: maskCount(masked), findingsByKind,
    keptBytes: draft.rawPhoto.size + new TextEncoder().encode(draft.note).length,
    site: draft.visitId && draft.site ? parse(SiteContactSpec, draft.site) : null, revision: await draftRevision(draft),
  };
}

export type Preview = Awaited<ReturnType<typeof preparePreview>>;

export async function previewVersion(preview: Preview, site: SiteContact | null, technicianId: string) {
  return (await textHash([
    preview.caseId, preview.visitId, preview.workOrderId, preview.deviceId, technicianId,
    preview.deviceModel, preview.approved.card, preview.approved.imageSha256, preview.approved.privacyCheck,
    preview.decision, preview.masks, preview.width, preview.height, site, preview.findingsByKind, preview.keptBytes,
  ])).slice(0, 32);
}

/** Builds the shared allowlist from the displayed snapshot. The raw draft never reaches the repository. */
export async function caseForApproval(preview: Preview, site: SiteContact | null, technicianId: string, approvedAt: string) {
  const { approved, caseId: id, deviceId, visitId, workOrderId } = preview;
  const { card, imageSha256, privacyCheck } = approved;
  if (!visitId && site) throw new Error(s.assignmentMismatch);
  const version = await previewVersion(preview, site, technicianId);
  const sharedCase = toSharedCase({
    id, deviceId, visitId, workOrderId, technicianId, createdAt: new Date().toISOString(), decision: preview.decision, claimId: null,
    payload: {
      card, version, imageSha256, privacyCheck, approvedAt, site, imageStored: true,
      maskCount: preview.masks, device: { model: preview.deviceModel, serialNumber: card.serialNumber },
    },
    privacyStats: {
      bytesKeptOnDevice: preview.keptBytes, bytesSent: approved.image.size,
      masksApplied: preview.masks, findingsByKind: preview.findingsByKind,
    },
  });
  const image: CaseImage = {
    jpeg: new Uint8Array(await approved.image.arrayBuffer()), sha256: imageSha256,
    width: preview.width, height: preview.height,
  };
  checkCaseImage(sharedCase, image);
  return { sharedCase, image };
}
