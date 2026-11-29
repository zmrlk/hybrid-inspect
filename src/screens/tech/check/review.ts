import type { ActiveCaseDraft } from '../../../domain';
import type { PackMatchReason } from '../../../domain/packs/match';
import type { FindingKind, GridCell, LocalReview, PhotoCheck, ServiceCard } from '../../../lib/contracts';
import { reviewLocally } from '../../../lib/ai/local';
import { readNameplate, retakeReasons, type RetakeReason } from '../../../lib/ai/prompts/nameplate';
import { worstPhotoCheck } from '../../../lib/ai/photoQuality';
import { cleanSerial } from '../../../ai/identify/serial';

export const qualityLabel: Record<PhotoCheck, string> = {
  OK: 'Photo is in focus',
  BLURRY: 'Photo is blurry',
  SUBJECT_NOT_VISIBLE: 'Equipment is outside the frame',
  NAMEPLATE_UNREADABLE: 'Nameplate is unreadable',
};

/** Short overlay label for each finding kind, as the photo shows it. */
export const findingLabel: Record<FindingKind, string> = {
  face: 'Face', name_badge: 'Name', id_document: 'ID', phone_number: 'Phone', email: 'Email', address: 'Address', other: 'Personal data',
};

export const packHint: Record<PackMatchReason, string> = {
  unknown_model: 'Check the model against the nameplate.',
  missing_serial: 'Add the serial number to identify the pack.',
  serial_mismatch: 'This serial number does not fit the model.',
  ambiguous: 'More than one service pack fits this device.',
};

const reasonLabel: Record<RetakeReason, string> = {
  no_nameplate: 'Nameplate not visible', unreadable: 'Nameplate unreadable', blurry: 'Photo blurry',
  no_model: 'Model missing', no_serial: 'Serial number missing', phone_in_frame: 'Phone in the frame',
};

/** Keeps technician corrections when reviewing the same material again. */
function mergeCard(previous: ServiceCard, previousRead: LocalReview | null, suggested: ServiceCard): ServiceCard {
  const result = { ...suggested };
  for (const key of ['equipment', 'serialNumber', 'symptom', 'workDone', 'nextStep', 'severity'] as const) {
    if (previous[key] !== (previousRead?.card[key] ?? null)) Object.assign(result, { [key]: previous[key] });
  }
  return result;
}

export type CheckStep = 'review' | 'privacy' | 'nameplate';

/**
 * A failed second read must not discard the quality or privacy findings of the first. `ms` covers every
 * model call of the check, the nameplate read included.
 */
export async function checkOriginal(draft: ActiveCaseDraft, image: Blob, onStep?: (step: CheckStep, done: boolean) => void) {
  const started = performance.now();
  const { data, origin, bytesSent } = await reviewLocally(image, draft.note, {
    onCall: (call, done) => { if (call !== 'presence') onStep?.(call, done); },
  });
  let nameplateNote: string;
  let plateCell: GridCell | null = null;
  let errorCode: string | null = null;
  let review = data;
  try {
    onStep?.('nameplate', false);
    const plate = await readNameplate(image);
    onStep?.('nameplate', true);
    const read = plate.data;
    const reasons = retakeReasons(read, plate.measured);
    const photoCheck = worstPhotoCheck(data.photoCheck, plate.measured);
    review = {
      ...data, photoCheck,
      privacy: read.phoneInFrame ? 'PERSONAL_DATA' : data.privacy,
      card: { ...data.card, equipment: read.model, serialNumber: cleanSerial(read.serialNumber) },
    };
    plateCell = read.cell ?? null;
    errorCode = read.errorCode;
    nameplateNote = [read.errorCode && `Fault ${read.errorCode}`, ...reasons.filter(reason => reason !== 'no_model' && reason !== 'no_serial').map(reason => reasonLabel[reason])].filter(Boolean).join(' · ');
  } catch {
    nameplateNote = 'Nameplate read failed. Verify the model and serial number by hand.';
  }
  return { review: { ...review, source: 'on_device' as const }, origin, ms: Math.round(performance.now() - started), bytesSent: bytesSent ?? 0, nameplateNote, plateCell, errorCode, card: mergeCard(draft.card, draft.review, review.card) };
}
