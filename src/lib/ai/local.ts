import { AIError, AIErrorCode } from 'firebase/ai';
import {
  FINDING_KINDS, GRID_CELLS, PHOTO_CHECKS, PRIVACY_STATES, SEVERITIES,
  type AiRun, type LocalModelStatus, type LocalReview,
} from '../contracts';
import { parseLocalReview } from '../contracts.validate';
import { OnDeviceUnavailableError, blobToPart, generateOnDevice, localModelStatus, onDeviceModel } from './onDevice';
import { localReviewPrompt } from './prompts/local';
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
  return localModelStatus().catch(() => 'unavailable' as const);
}

/** Must run inside a user gesture; the first call downloads the model. */
export async function prepareLocalModel(onProgress: (fraction: number) => void): Promise<void> {
  await toUnavailable(() => onDeviceModel(LOCAL_REVIEW_SCHEMA).initializeDeviceModel(onProgress));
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

/**
 * ONLY_ON_DEVICE review. Errors: `OnDeviceUnavailableError` (no local model),
 * `LocalReviewTimeoutError`, `InvalidModelOutputError` (keeps the raw model text).
 * Never returns a partial review.
 */
export async function reviewLocally(image: Blob, note: string, timeoutMs = LOCAL_REVIEW_TIMEOUT_MS): Promise<AiRun<LocalReview>> {
  const model = onDeviceModel(LOCAL_REVIEW_SCHEMA);
  const parts = [await blobToPart(await downscale(image)), { type: 'text' as const, text: localReviewPrompt(note) }];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new LocalReviewTimeoutError(timeoutMs)), timeoutMs);
  });
  try {
    const { text: raw, ms } = await Promise.race([toUnavailable(() => generateOnDevice(model, parts)), timeout]);
    return { data: normalize(parseLocalReview(raw)), origin: 'on_device', ms };
  } finally {
    clearTimeout(timer);
  }
}

const EMPTY = new Set(['', 'null', 'n/a', 'unknown', 'none']);

// Gemini Nano sometimes writes the string "null" instead of JSON null under the schema constraint.
function normalize(review: LocalReview): LocalReview {
  const card = { ...review.card };
  for (const key of ['equipment', 'serialNumber', 'symptom', 'workDone', 'nextStep'] as const) {
    if (card[key] !== null && EMPTY.has(card[key]!.trim().toLowerCase())) card[key] = null;
  }
  // Fail closed: any finding means personal data, whatever the model put in `privacy`.
  const privacy = review.findings.length > 0 ? 'PERSONAL_DATA' : review.privacy;
  const findings = review.findings.map((f) => ({ ...f, description: redactDescription(f.description) }));
  return { ...review, privacy, findings, card };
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
