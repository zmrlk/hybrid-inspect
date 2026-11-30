import { AIError, AIErrorCode } from 'firebase/ai';
import {
  FINDING_KINDS, GRID_CELLS, PHOTO_CHECKS, PRIVACY_STATES, SEVERITIES,
  type AiRun, type FindingKind, type GridCell, type LocalModelStatus, type LocalReview, type PhotoCheck, type PrivacyFinding,
} from '../contracts';
import { InvalidModelOutputError, parseLocalReview } from '../contracts.validate';
import { OnDeviceUnavailableError, blobToPart, generateOnDevice, localModelStatus, onDeviceModel } from './onDevice';
import { PRESENCE_PROMPT, localReviewPrompt, privacyPrompt } from './prompts/local';
import { measurePhoto, measuredPhotoCheck, worstPhotoCheck, type PhotoMeasures } from './photoQuality';
import { redactDescription } from '../privacy/description';

export const IMAGE_MAX_SIDE = 1024;
export const LOCAL_REVIEW_TIMEOUT_MS = 120_000;

const nullable = (schema: object) => ({ anyOf: [schema, { type: 'null' }] });
const text = { type: 'string', maxLength: 200 };

/** JSON Schema of `LocalReview` for `responseConstraint`; built from the contract enums so the two cannot drift. */
export const LOCAL_REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    photoCheck: { enum: [...PHOTO_CHECKS] },
    privacy: { enum: [...PRIVACY_STATES] },
    findings: {
      type: 'array',
      maxItems: 8,
      items: {
        type: 'object',
        properties: {
          kind: { enum: [...FINDING_KINDS] },
          description: text,
          cell: nullable({ enum: [...GRID_CELLS] }),
        },
        required: ['kind', 'description', 'cell'],
      },
    },
    card: {
      type: 'object',
      properties: {
        equipment: nullable(text),
        serialNumber: nullable(text),
        symptom: nullable(text),
        workDone: nullable(text),
        nextStep: nullable(text),
        severity: nullable({ enum: [...SEVERITIES] }),
      },
      required: ['equipment', 'serialNumber', 'symptom', 'workDone', 'nextStep', 'severity'],
    },
  },
  required: ['photoCheck', 'privacy', 'findings', 'card'],
} as const;

export class LocalReviewTimeoutError extends Error {
  constructor(ms: number) {
    super(`On-device review did not finish within ${ms} ms.`);
    this.name = 'LocalReviewTimeoutError';
  }
}

/** Never throws: a broken or missing API is reported as `unavailable`. */
export async function localStatus(): Promise<LocalModelStatus> {
  const status = await localModelStatus().catch(() => 'unavailable' as const);
  return status !== 'available' && new URLSearchParams(globalThis.location?.search).has('jury')
    && ['#/tech/capture', '#/tech/check', '#/tech/mask', '#/tech/approve'].includes(location.hash) ? 'unavailable' : status;
}

/** Must run inside a user gesture; the first call downloads the model. */
export async function prepareLocalModel(onProgress: (fraction: number) => void): Promise<void> {
  await toUnavailable(() => onDeviceModel(LOCAL_REVIEW_SCHEMA).initializeDeviceModel(onProgress));
  await warmUpLocalModel();
}

const WARM_UP_SCHEMA = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] } as const;

/**
 * One tiny on-device call so the first real review does not pay for loading the model
 * (about 20 s after Chrome starts). Safe to call on app start when the model is available;
 * never throws.
 */
export async function warmUpLocalModel(): Promise<void> {
  try {
    await generateOnDevice(onDeviceModel(WARM_UP_SCHEMA), [{ type: 'text', text: 'Reply with {"ok": true}.' }]);
  } catch {
    // A failed warm-up only means the first review is slower.
  }
}

/** Returns the image unchanged when it already fits, otherwise a JPEG whose longer side is `maxSide`. */
export async function downscale(image: Blob, maxSide = IMAGE_MAX_SIDE): Promise<Blob> {
  const bitmap = await createImageBitmap(image);
  const scale = maxSide / Math.max(bitmap.width, bitmap.height);
  if (scale >= 1 && (image.type === 'image/jpeg' || image.type === 'image/png')) {
    bitmap.close();
    return image;
  }
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * Math.min(scale, 1)), Math.round(bitmap.height * Math.min(scale, 1)));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
}

export const PRESENCE_SCHEMA = {
  type: 'object',
  properties: { equipment: { enum: ['EQUIPMENT_VISIBLE', 'NO_EQUIPMENT'] } },
  required: ['equipment'],
} as const;

export const PRIVACY_SCHEMA = {
  type: 'object',
  properties: {
    personalData: { enum: ['NONE', 'PRESENT'] },
    items: {
      type: 'array',
      maxItems: 6,
      items: {
        type: 'object',
        properties: { kind: { enum: [...FINDING_KINDS] }, cell: { enum: [...GRID_CELLS] } },
        required: ['kind', 'cell'],
      },
    },
  },
  required: ['personalData', 'items'],
} as const;

export interface ReviewOptions {
  /** The image is a masked export: black rectangles are deliberate and are not reported. */
  masked?: boolean;
  timeoutMs?: number;
  /** Longer side of the image the model sees; the pixel measures always use IMAGE_MAX_SIDE. */
  modelImageMaxSide?: number;
  /** Run the model calls at the same time instead of one after another. */
  parallel?: boolean;
  /** `when-unsure` (default) asks the presence question only when the review identified no equipment. */
  presence?: 'always' | 'when-unsure';
  /** Called when each model call starts and ends, so a screen can show which step is running. */
  onCall?: (call: LocalCall, done: boolean) => void;
}

export type LocalCall = 'review' | 'presence' | 'privacy';

/** Where each part of the final result came from, for the evaluation report. */
export interface PhotoCheckSources {
  model: PhotoCheck;
  measured: PhotoCheck;
  equipmentVisible: boolean;
  measures: PhotoMeasures;
  reviewPrivacy: LocalReview['privacy'];
  privacyCheck: 'NONE' | 'PRESENT';
  /** Milliseconds per model call (presence is 0 when skipped) and for the whole review. */
  timings: { review: number; presence: number; privacy: number; total: number };
}

/** `reviewLocally` plus the sources of the photo check. */
export async function reviewLocallyDetailed(
  image: Blob,
  note: string,
  {
    masked = false,
    timeoutMs = LOCAL_REVIEW_TIMEOUT_MS,
    modelImageMaxSide = IMAGE_MAX_SIDE,
    parallel = false,
    presence: presenceMode = 'when-unsure',
    onCall,
  }: ReviewOptions = {},
): Promise<{ run: AiRun<LocalReview>; sources: PhotoCheckSources }> {
  const started = performance.now();
  const reviewModel = onDeviceModel(LOCAL_REVIEW_SCHEMA);
  const presenceModel = onDeviceModel(PRESENCE_SCHEMA);
  const privacyModel = onDeviceModel(PRIVACY_SCHEMA);
  const small = await downscale(image);
  const imagePart = await blobToPart(modelImageMaxSide < IMAGE_MAX_SIDE ? await downscale(image, modelImageMaxSide) : small);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new LocalReviewTimeoutError(timeoutMs)), timeoutMs);
  });
  const ask = async (call: LocalCall, model: typeof reviewModel, text: string) => {
    onCall?.(call, false);
    const result = await toUnavailable(() => generateOnDevice(model, [imagePart, { type: 'text', text }]));
    onCall?.(call, true);
    return result;
  };
  const SKIPPED = { text: JSON.stringify({ equipment: 'EQUIPMENT_VISIBLE' }), ms: 0 };
  const askPresence = (reviewText: string | null) => {
    if (presenceMode === 'always' || reviewText === null) return ask('presence', presenceModel, PRESENCE_PROMPT);
    const card = normalize(parseLocalReview(reviewText)).card;
    return card.equipment === null && card.serialNumber === null ? ask('presence', presenceModel, PRESENCE_PROMPT) : Promise.resolve(SKIPPED);
  };
  const work = async () => {
    const measures = await measurePhoto(small);
    if (parallel && presenceMode === 'always') {
      const [review, presence, privacy] = await Promise.all([
        ask('review', reviewModel, localReviewPrompt(note, masked)),
        ask('presence', presenceModel, PRESENCE_PROMPT),
        ask('privacy', privacyModel, privacyPrompt(masked)),
      ]);
      return { measures, review, presence, privacy };
    }
    if (parallel) {
      const [review, privacy] = await Promise.all([ask('review', reviewModel, localReviewPrompt(note, masked)), ask('privacy', privacyModel, privacyPrompt(masked))]);
      return { measures, review, presence: await askPresence(review.text), privacy };
    }
    const review = await ask('review', reviewModel, localReviewPrompt(note, masked));
    const presence = await askPresence(review.text);
    const privacy = await ask('privacy', privacyModel, privacyPrompt(masked));
    return { measures, review, presence, privacy };
  };
  try {
    const { measures, review, presence, privacy } = await Promise.race([work(), timeout]);
    const data = normalize(parseLocalReview(review.text));
    const equipmentVisible = parsePresence(presence.text);
    const privacyItems = parsePrivacy(privacy.text);
    const measured = measuredPhotoCheck(measures);
    const photoCheck = worstPhotoCheck(data.photoCheck, measured, equipmentVisible ? 'OK' : 'SUBJECT_NOT_VISIBLE');
    // A serial read from a blurred or glared nameplate is a guess, so it is dropped.
    const card = measured === 'OK' ? data.card : { ...data.card, serialNumber: null };
    // Either check finding personal data blocks the cloud; the narrow one adds findings the review missed.
    const extra: PrivacyFinding[] = privacyItems
      .filter((item) => !data.findings.some((f) => f.kind === item.kind && f.cell === item.cell))
      .map((item) => ({ kind: item.kind, description: 'found by the privacy check', cell: item.cell }));
    // A blurred photo cannot be cleared of personal data, so it never counts as CLEAN.
    const blurred: PrivacyFinding[] = measured === 'BLURRY' ? [{ kind: 'other', description: 'photo too blurry to rule out personal data', cell: null }] : [];
    // Gemini Nano lists nameplate text as `other` findings, so `other` alone blocks only when the
    // narrow privacy question also finds something; concrete kinds always block.
    const reviewFindings = privacyItems.length ? data.findings : data.findings.filter((f) => f.kind !== 'other');
    const findings = [...reviewFindings, ...extra, ...blurred];
    const sources: PhotoCheckSources = {
      model: data.photoCheck, measured, equipmentVisible, measures,
      reviewPrivacy: data.privacy, privacyCheck: privacyItems.length ? 'PRESENT' : 'NONE',
      timings: { review: review.ms, presence: presence.ms, privacy: privacy.ms, total: Math.round(performance.now() - started) },
    };
    return {
      run: {
        data: { photoCheck, privacy: findings.length ? 'PERSONAL_DATA' : 'CLEAN', findings, card },
        origin: review.origin,
        ms: Math.round(performance.now() - started),
      },
      sources,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * ONLY_ON_DEVICE review. `photoCheck` is the worst of the model's rating, the measured sharpness
 * and glare, and a separate equipment-presence question; `privacy` is PERSONAL_DATA when the
 * review reports a concrete kind of personal data, a separate privacy question finds any, or the
 * photo is blurred. The model's own `privacy` value is not used. With `masked`, black rectangles
 * are treated as deliberate masks. Errors: `OnDeviceUnavailableError` (no local model),
 * `LocalReviewTimeoutError`, `InvalidModelOutputError` (keeps the raw model text).
 * Never returns a partial review.
 */
export async function reviewLocally(image: Blob, note: string, options: ReviewOptions = {}): Promise<AiRun<LocalReview>> {
  return (await reviewLocallyDetailed(image, note, options)).run;
}

// A PRESENT answer without items still counts: the item list is only a hint for the mask.
function parsePrivacy(raw: string): { kind: FindingKind; cell: GridCell }[] {
  let value: { personalData?: unknown; items?: unknown };
  try {
    value = JSON.parse(raw);
  } catch {
    throw new InvalidModelOutputError('$.personalData: expected JSON', raw);
  }
  if (value.personalData !== 'NONE' && value.personalData !== 'PRESENT') throw new InvalidModelOutputError('$.personalData: expected NONE | PRESENT', raw);
  const items = Array.isArray(value.items)
    ? value.items.filter((i): i is { kind: FindingKind; cell: GridCell } =>
        FINDING_KINDS.includes(i?.kind) && GRID_CELLS.includes(i?.cell))
    : [];
  if (value.personalData === 'NONE') return [];
  return items.length ? items : [{ kind: 'other', cell: 'center' }];
}

function parsePresence(raw: string): boolean {
  let value: unknown;
  try {
    value = (JSON.parse(raw) as { equipment?: unknown }).equipment;
  } catch {
    throw new InvalidModelOutputError('$.equipment: expected JSON', raw);
  }
  if (value !== 'EQUIPMENT_VISIBLE' && value !== 'NO_EQUIPMENT') throw new InvalidModelOutputError('$.equipment: expected EQUIPMENT_VISIBLE | NO_EQUIPMENT', raw);
  return value === 'EQUIPMENT_VISIBLE';
}

const EMPTY = new Set(['', 'null', 'n/a', 'unknown', 'none']);

// Gemini Nano sometimes writes the string "null" instead of JSON null under the schema constraint.
function normalize(review: LocalReview): LocalReview {
  const card = { ...review.card };
  for (const key of ['equipment', 'serialNumber', 'symptom', 'workDone', 'nextStep'] as const) {
    if (card[key] !== null && EMPTY.has(card[key]!.trim().toLowerCase())) card[key] = null;
  }
  const findings = review.findings.map((f) => ({ ...f, description: redactDescription(f.description) }));
  return { ...review, findings, card };
}

async function toUnavailable<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof AIError && (e.code === AIErrorCode.API_NOT_ENABLED || e.code === AIErrorCode.UNSUPPORTED)) {
      throw new OnDeviceUnavailableError(e.message);
    }
    throw e;
  }
}
