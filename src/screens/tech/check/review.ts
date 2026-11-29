import type { ActiveCaseDraft } from '../../../domain';
import type { PackMatchReason } from '../../../domain/packs/match';
import type { FindingKind, GridCell, LocalReview, PhotoCheck, ServiceCard } from '../../../lib/contracts';
import { reviewLocally } from '../../../lib/ai/local';
import { readNameplate, retakeReasons, type RetakeReason } from '../../../lib/ai/prompts/nameplate';
import { worstPhotoCheck } from '../../../lib/ai/photoQuality';
import { cleanSerial } from '../../../ai/identify/serial';
import { codesIn } from '../../../rules/cardStop';
import { strings as s } from './strings';

export const qualityLabel: Record<PhotoCheck, string> = {
  get OK() { return s.qualityOk; },
  get BLURRY() { return s.qualityBlurry; },
  get SUBJECT_NOT_VISIBLE() { return s.qualityNoSubject; },
  get NAMEPLATE_UNREADABLE() { return s.qualityNameplate; },
};

/** Short overlay label for each finding kind, as the photo shows it. */
export const findingLabel: Record<FindingKind, string> = {
  get face() { return s.findingFace; },
  get name_badge() { return s.findingName; },
  get id_document() { return s.findingId; },
  get phone_number() { return s.findingPhone; },
  get email() { return s.findingEmail; },
  get address() { return s.findingAddress; },
  get other() { return s.findingOther; },
};

export const packHint: Record<PackMatchReason, string> = {
  get unknown_model() { return s.hintUnknownModel; },
  get missing_serial() { return s.hintMissingSerial; },
  get serial_mismatch() { return s.hintSerialMismatch; },
  get ambiguous() { return s.hintAmbiguous; },
};

const reasonLabel: Record<RetakeReason, string> = {
  get no_nameplate() { return s.reasonNoNameplate; },
  get unreadable() { return s.reasonUnreadable; },
  get blurry() { return s.reasonBlurry; },
  get no_model() { return s.reasonNoModel; },
  get no_serial() { return s.reasonNoSerial; },
  get phone_in_frame() { return s.reasonPhone; },
};

/** Keeps technician corrections when reviewing the same material again. */
function mergeCard(previous: ServiceCard, previousRead: LocalReview | null, suggested: ServiceCard): ServiceCard {
  const result = { ...suggested };
  for (const key of ['equipment', 'serialNumber', 'symptom', 'workDone', 'nextStep', 'severity'] as const) {
    if (previous[key] !== (previousRead?.card[key] ?? null)) Object.assign(result, { [key]: previous[key] });
  }
  return result;
}

// The reviewed card carries the display code across screen changes and later re-checks.
function withDisplayCode(card: ServiceCard, code: string | null): ServiceCard {
  if (!code || codesIn(card.symptom ?? '', [code]).length) return card;
  return { ...card, symptom: [card.symptom, code].filter(Boolean).join(' · ') };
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
      card: withDisplayCode({ ...data.card, equipment: read.model, serialNumber: cleanSerial(read.serialNumber) }, read.errorCode),
    };
    plateCell = read.cell ?? null;
    errorCode = read.errorCode;
    nameplateNote = [read.errorCode && s.faultCode(read.errorCode), ...reasons.filter(reason => reason !== 'no_model' && reason !== 'no_serial').map(reason => reasonLabel[reason])].filter(Boolean).join(' · ');
  } catch {
    nameplateNote = s.nameplateFailed;
  }
  const card = withDisplayCode(mergeCard(draft.card, draft.review, review.card), errorCode);
  return { review: { ...review, source: 'on_device' as const }, origin, ms: Math.round(performance.now() - started), bytesSent: bytesSent ?? 0, nameplateNote, plateCell, errorCode, card };
}
